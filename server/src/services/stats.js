const M = require('../models');
const { getSettings } = require('./core');

const S = (x) => String(x?._id || x);
const uniq = (arr) => [...new Set(arr.map(S))];
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : +((s[m - 1] + s[m]) / 2).toFixed(2); };
const round2 = (n) => +(Number(n) || 0).toFixed(2);

/**
 * Loads every collection needed for analytics, already filtered.
 * filters: academicYear, graduationYear, department, program, batch, company, driveType, placementType, driveStatus, placementStatus
 * scope: department lock for HOD accounts.
 */
async function dataset(filters = {}, scope = {}) {
  const f = { ...filters, ...scope };
  const sq = { status: 'Active' };
  if (f.department) sq.department = f.department;
  if (f.program) sq.program = f.program;
  if (f.batch) sq.batch = f.batch;
  if (f.graduationYear) sq.graduationYear = Number(f.graduationYear);
  if (f.placementStatus) sq.placementStatus = f.placementStatus;
  if (f.academicYear) {
    const ay = await M.AcademicYear.findById(f.academicYear).lean();
    if (ay && !f.graduationYear) sq.graduationYear = ay.graduationYear;
  }
  const students = await M.Student.find(sq).select('firstName lastName rollNumber department program batch graduationYear placementStatus placementEligible cgpa').populate('department', 'name code').lean({ virtuals: true });
  const sid = new Set(students.map(S));

  const dq = {};
  if (f.academicYear) dq.academicYear = f.academicYear;
  if (f.company) dq.company = f.company;
  if (f.driveType) dq.driveType = f.driveType;
  if (f.driveStatus) dq.status = f.driveStatus;
  const drives = await M.Drive.find(dq).populate('company', 'name logo industry').lean();
  const did = new Set(drives.map(S));
  const inScope = (x) => sid.has(S(x.student)) && (!x.drive || did.has(S(x.drive)) || (!f.academicYear && !f.company && !f.driveType && !f.driveStatus));

  const [eligibleRows, regs, att, results, selections, offers, placements, rounds] = await Promise.all([
    M.EligibleStudent.find({ drive: { $in: [...did] }, eligible: true }).lean(),
    M.Registration.find({ drive: { $in: [...did] }, status: { $ne: 'Withdrawn' } }).lean(),
    M.Attendance.find({ drive: { $in: [...did] }, round: null, status: { $in: ['Present', 'Late'] } }).lean(),
    M.RoundResult.find({ drive: { $in: [...did] }, published: true }).lean(),
    M.Selection.find({ drive: { $in: [...did] } }).lean(),
    M.Offer.find({ status: { $ne: 'Draft' }, ...(f.company ? { company: f.company } : {}) }).populate('company', 'name').lean(),
    M.Placement.find(f.company ? { company: f.company } : {}).populate('company', 'name').lean(),
    M.Round.find({ drive: { $in: [...did] } }).lean(),
  ]);
  const settings = await getSettings();
  const countOn = settings.offerRules?.countPlacementOn || 'Offer Accepted';
  const counted = placements.filter((p) => sid.has(S(p.student)) && (!f.placementType || p.placementType === f.placementType) && (countOn === 'Joined' ? p.joiningStatus === 'Joined' : p.joiningStatus !== 'Not Joined'));
  return {
    students, drives, rounds, settings,
    eligible: eligibleRows.filter(inScope), regs: regs.filter(inScope), att: att.filter(inScope), results: results.filter(inScope),
    selections: selections.filter(inScope), offers: offers.filter((o) => sid.has(S(o.student))), placements: counted, allPlacements: placements.filter((p) => sid.has(S(p.student))),
  };
}

function kpis(ds) {
  const eligibleStudents = ds.eligible.length ? uniq(ds.eligible.map((e) => e.student)).length : ds.students.filter((s) => s.placementEligible !== false).length;
  const uniquePlaced = uniq(ds.placements.map((p) => p.student)).length;
  const ctcs = ds.placements.map((p) => p.annualCtc).filter((x) => x > 0);
  return {
    totalStudents: ds.students.length,
    eligibleStudents,
    registered: ds.regs.length,
    registeredStudents: uniq(ds.regs.map((r) => r.student)).length,
    appeared: uniq(ds.att.map((a) => a.student)).length,
    shortlisted: uniq(ds.results.filter((r) => r.result === 'Qualified').map((r) => r.student)).length,
    finalSelected: ds.selections.filter((s) => s.status === 'Selected').length,
    uniquePlaced,
    totalOffers: ds.offers.filter((o) => o.status !== 'Revoked').length,
    companies: uniq(ds.drives.map((d) => d.company)).length,
    drives: ds.drives.length,
    highestPackage: ctcs.length ? Math.max(...ctcs) : 0,
    lowestPackage: ctcs.length ? Math.min(...ctcs) : 0,
    averagePackage: ctcs.length ? round2(ctcs.reduce((a, b) => a + b, 0) / ctcs.length) : 0,
    medianPackage: median(ctcs),
    placementPercentage: eligibleStudents ? round2(uniquePlaced / eligibleStudents * 100) : 0,
    unplaced: Math.max(0, eligibleStudents - uniquePlaced),
  };
}

function departmentTable(ds) {
  const by = {};
  for (const s of ds.students) {
    const k = S(s.department);
    by[k] = by[k] || { department: s.department?.name || '—', code: s.department?.code, id: k, total: 0, eligible: 0, registered: new Set(), appeared: new Set(), shortlisted: new Set(), selected: 0, placed: new Set(), ctcs: [], offers: 0 };
    by[k].total += 1;
  }
  const deptOf = Object.fromEntries(ds.students.map((s) => [S(s), S(s.department)]));
  const elig = ds.eligible.length ? ds.eligible : ds.students.filter((s) => s.placementEligible !== false).map((s) => ({ student: s._id }));
  for (const e of uniq(elig.map((x) => x.student))) { const d = by[deptOf[e]]; if (d) d.eligible += 1; }
  for (const r of ds.regs) by[deptOf[S(r.student)]]?.registered.add(S(r.student));
  for (const a of ds.att) by[deptOf[S(a.student)]]?.appeared.add(S(a.student));
  for (const r of ds.results.filter((x) => x.result === 'Qualified')) by[deptOf[S(r.student)]]?.shortlisted.add(S(r.student));
  for (const s of ds.selections.filter((x) => x.status === 'Selected')) { const d = by[deptOf[S(s.student)]]; if (d) d.selected += 1; }
  for (const p of ds.placements) { const d = by[deptOf[S(p.student)]]; if (d) { d.placed.add(S(p.student)); if (p.annualCtc) d.ctcs.push(p.annualCtc); } }
  for (const o of ds.offers.filter((x) => x.status !== 'Revoked')) { const d = by[deptOf[S(o.student)]]; if (d) d.offers += 1; }
  return Object.values(by).map((d) => ({
    department: d.department, code: d.code, id: d.id, totalStudents: d.total, eligible: d.eligible,
    registered: d.registered.size, appeared: d.appeared.size, shortlisted: d.shortlisted.size, finalSelected: d.selected,
    uniquePlaced: d.placed.size, unplaced: Math.max(0, d.eligible - d.placed.size),
    placementPercentage: d.eligible ? round2(d.placed.size / d.eligible * 100) : 0,
    highestPackage: d.ctcs.length ? Math.max(...d.ctcs) : 0,
    averagePackage: d.ctcs.length ? round2(d.ctcs.reduce((a, b) => a + b, 0) / d.ctcs.length) : 0,
    totalOffers: d.offers,
  })).sort((a, b) => b.placementPercentage - a.placementPercentage);
}

function companyTable(ds) {
  const by = {};
  for (const d of ds.drives) {
    const k = S(d.company);
    by[k] = by[k] || { company: d.company?.name, industry: d.company?.industry, id: k, drives: 0, driveIds: new Set() };
    by[k].drives += 1; by[k].driveIds.add(S(d));
  }
  return Object.values(by).map((c) => {
    const inC = (x) => c.driveIds.has(S(x.drive));
    const offers = ds.offers.filter((o) => S(o.company) === c.id && o.status !== 'Revoked');
    const ctcs = offers.map((o) => o.salary?.annualCtc).filter(Boolean);
    const roundQ = {};
    for (const r of ds.results.filter(inC)) if (r.result === 'Qualified') { const rd = ds.rounds.find((x) => S(x) === S(r.round)); const key = `R${rd?.number || '?'}`; roundQ[key] = (roundQ[key] || 0) + 1; }
    return {
      company: c.company, industry: c.industry, id: c.id, totalDrives: c.drives,
      totalEligible: uniq(ds.eligible.filter(inC).map((e) => e.student)).length,
      registered: ds.regs.filter(inC).length, appeared: uniq(ds.att.filter(inC).map((a) => a.student)).length,
      roundWiseQualified: Object.entries(roundQ).map(([k, v]) => `${k}: ${v}`).join(', '),
      finalSelected: ds.selections.filter((s) => inC(s) && s.status === 'Selected').length,
      totalOffers: offers.length, acceptedOffers: offers.filter((o) => ['Accepted', 'Joined'].includes(o.status)).length,
      joined: offers.filter((o) => o.status === 'Joined').length,
      highestPackage: ctcs.length ? Math.max(...ctcs) : 0,
      averagePackage: ctcs.length ? round2(ctcs.reduce((a, b) => a + b, 0) / ctcs.length) : 0,
    };
  }).sort((a, b) => b.finalSelected - a.finalSelected);
}

function charts(ds, k) {
  const buckets = [['< 3', 0, 3], ['3–5', 3, 5], ['5–8', 5, 8], ['8–12', 8, 12], ['12–20', 12, 20], ['20+', 20, 1e9]];
  const ctcs = ds.placements.map((p) => p.annualCtc || 0);
  const byYear = {};
  const gy = Object.fromEntries(ds.students.map((s) => [S(s), s.graduationYear]));
  const yearElig = {};
  for (const s of ds.students) yearElig[s.graduationYear] = (yearElig[s.graduationYear] || 0) + 1;
  for (const p of uniq(ds.placements.map((x) => x.student))) { const y = gy[p]; byYear[y] = (byYear[y] || 0) + 1; }
  const months = {};
  for (const o of ds.offers) { if (!o.offerDate) continue; const m = new Date(o.offerDate).toISOString().slice(0, 7); months[m] = (months[m] || 0) + 1; }
  const roundConv = {};
  for (const r of ds.rounds) {
    const res = ds.results.filter((x) => S(x.round) === S(r));
    const key = `Round ${r.number}`;
    roundConv[key] = roundConv[key] || { round: key, candidates: 0, qualified: 0 };
    roundConv[key].candidates += res.length; roundConv[key].qualified += res.filter((x) => x.result === 'Qualified').length;
  }
  const companySel = {};
  for (const s of ds.selections.filter((x) => x.status === 'Selected')) { const d = ds.drives.find((x) => S(x) === S(s.drive)); const n = d?.company?.name || '—'; companySel[n] = (companySel[n] || 0) + 1; }
  const st = (arr, key) => arr.filter((o) => o.status === key).length;
  return {
    yearWise: Object.keys(yearElig).sort().map((y) => ({ year: y, placed: byYear[y] || 0, students: yearElig[y], percentage: round2((byYear[y] || 0) / yearElig[y] * 100) })),
    departmentWise: departmentTable(ds).map((d) => ({ department: d.code || d.department, percentage: d.placementPercentage, placed: d.uniquePlaced, eligible: d.eligible })),
    companyWise: Object.entries(companySel).map(([company, count]) => ({ company, count })).sort((a, b) => b.count - a.count).slice(0, 12),
    packageDistribution: buckets.map(([label, lo, hi]) => ({ range: `${label} LPA`, count: ctcs.filter((c) => c >= lo && c < hi).length })),
    funnel: [
      { stage: 'Eligible', count: k.eligibleStudents }, { stage: 'Registered', count: k.registeredStudents },
      { stage: 'Appeared', count: k.appeared }, { stage: 'Shortlisted', count: k.shortlisted },
      { stage: 'Selected', count: k.finalSelected }, { stage: 'Placed', count: k.uniquePlaced },
    ],
    roundWise: Object.values(roundConv).sort((a, b) => a.round.localeCompare(b.round)).map((r) => ({ ...r, rate: r.candidates ? round2(r.qualified / r.candidates * 100) : 0 })),
    monthly: Object.keys(months).sort().map((m) => ({ month: m, offers: months[m] })),
    offersStatus: [
      { status: 'Accepted', count: st(ds.offers, 'Accepted') + st(ds.offers, 'Joined') + st(ds.offers, 'Not Joined') },
      { status: 'Declined', count: st(ds.offers, 'Declined') }, { status: 'Pending', count: st(ds.offers, 'Pending Response') + st(ds.offers, 'Released') },
      { status: 'Revoked', count: st(ds.offers, 'Revoked') },
    ],
    campus: [
      { type: 'On-campus', count: ds.placements.filter((p) => p.placementType !== 'Off-campus').length },
      { type: 'Off-campus', count: ds.placements.filter((p) => p.placementType === 'Off-campus').length },
    ],
    placedVsUnplaced: [{ label: 'Placed', count: k.uniquePlaced }, { label: 'Unplaced', count: k.unplaced }],
  };
}

async function tables(ds, scope = {}) {
  const now = new Date();
  const today0 = new Date(now); today0.setHours(0, 0, 0, 0);
  const today1 = new Date(today0.getTime() + 864e5);
  const upcoming = ds.drives.filter((d) => d.schedule?.driveDate && new Date(d.schedule.driveDate) >= today0 && !['Cancelled', 'Completed', 'Draft'].includes(d.status))
    .sort((a, b) => new Date(a.schedule.driveDate) - new Date(b.schedule.driveDate)).slice(0, 8)
    .map((d) => ({ _id: d._id, code: d.code, company: d.company?.name, role: d.jobRole, date: d.schedule.driveDate, deadline: d.schedule.registrationEnd, ctc: d.package?.annualCtc, status: d.status }));
  const todayRounds = await M.Round.find({ date: { $gte: today0, $lt: today1 } }).populate({ path: 'drive', populate: 'company' }).lean();
  const pendingRounds = await M.Round.find({ date: { $lt: now }, resultsPublished: false, status: { $ne: 'Cancelled' } }).populate({ path: 'drive', populate: 'company' }).lean();
  const sMap = Object.fromEntries(ds.students.map((s) => [S(s), s]));
  const recentSel = ds.selections.filter((s) => s.status === 'Selected').sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8)
    .map((s) => ({ _id: s._id, student: sMap[S(s.student)]?.name, roll: sMap[S(s.student)]?.rollNumber, company: ds.drives.find((d) => S(d) === S(s.drive))?.company?.name, role: s.jobRole, ctc: s.ctc }));
  const latestOffers = ds.offers.sort((a, b) => new Date(b.offerDate || b.createdAt) - new Date(a.offerDate || a.createdAt)).slice(0, 8)
    .map((o) => ({ _id: o._id, student: sMap[S(o.student)]?.name, company: o.company?.name, ctc: o.salary?.annualCtc, status: o.status, date: o.offerDate }));
  const offered = new Set(ds.offers.map((o) => S(o.selection)));
  const awaiting = ds.selections.filter((s) => s.status === 'Selected' && !offered.has(S(s))).slice(0, 8)
    .map((s) => ({ _id: s._id, drive: s.drive, student: sMap[S(s.student)]?.name, company: ds.drives.find((d) => S(d) === S(s.drive))?.company?.name, role: s.jobRole }));
  const notes = await M.Notification.find().sort('-createdAt').limit(6).select('title category recipientCount createdAt status').lean();
  const deptPerf = departmentTable(ds).slice(0, 10);
  const placedList = ds.placements.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8)
    .map((p) => ({ _id: p._id, student: sMap[S(p.student)]?.name, company: p.company?.name, role: p.jobRole, ctc: p.annualCtc }));
  const recentVisits = ds.drives.filter((d) => d.schedule?.driveDate && new Date(d.schedule.driveDate) < now).sort((a, b) => new Date(b.schedule.driveDate) - new Date(a.schedule.driveDate)).slice(0, 8)
    .map((d) => ({ _id: d._id, company: d.company?.name, role: d.jobRole, date: d.schedule.driveDate, status: d.status }));
  return {
    upcomingDrives: upcoming,
    todaysSchedule: todayRounds.map((r) => ({ _id: r._id, drive: r.drive?._id, company: r.drive?.company?.name, round: r.name, time: [r.startTime, r.endTime].filter(Boolean).join('–'), venue: r.venue, candidates: r.candidates?.length || 0 })),
    recentSelections: recentSel, latestOffers, studentsAwaitingOffer: awaiting, studentsPlaced: placedList, recentCompanyVisits: recentVisits,
    pendingResults: pendingRounds.map((r) => ({ _id: r._id, drive: r.drive?._id, company: r.drive?.company?.name, round: r.name, date: r.date, candidates: r.candidates?.length || 0 })),
    recentNotifications: scope.department ? [] : notes,
    departmentPerformance: deptPerf,
    attention: [
      pendingRounds.length && { type: 'warning', text: `${pendingRounds.length} round(s) awaiting results`, link: '/tpo/rounds' },
      awaiting.length && { type: 'info', text: `${awaiting.length} selected student(s) waiting for an offer`, link: '/tpo/offers' },
      ds.drives.filter((d) => d.status === 'Registration Open' && d.schedule?.registrationEnd && new Date(d.schedule.registrationEnd) < today1).length && { type: 'info', text: 'Registration closes today for some drives', link: '/tpo/drives' },
      (await M.AttendanceCorrection.countDocuments({ status: 'Pending' })) && { type: 'info', text: 'Attendance correction requests are waiting', link: '/tpo/attendance' },
    ].filter(Boolean),
  };
}

async function dashboard(filters, scope) {
  const ds = await dataset(filters, scope);
  const k = kpis(ds);
  return { kpis: k, charts: charts(ds, k), tables: await tables(ds, scope) };
}

module.exports = { dataset, kpis, departmentTable, companyTable, charts, dashboard, median, round2, uniq, S };
