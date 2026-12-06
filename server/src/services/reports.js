const M = require('../models');
const { dataset, kpis, departmentTable, companyTable, charts, median, round2, uniq, S } = require('./stats');

const c = (key, title) => ({ key, title });

// Shared flat placement rows used by many reports
async function placementRows(ds, all = false) {
  const sMap = Object.fromEntries(ds.students.map((s) => [S(s), s]));
  return (all ? ds.allPlacements : ds.placements).map((p) => ({
    placementId: p.placementId, roll: sMap[S(p.student)]?.rollNumber, student: sMap[S(p.student)]?.name,
    department: sMap[S(p.student)]?.department?.code, company: p.company?.name, role: p.jobRole, ctc: p.annualCtc,
    type: p.placementType, category: p.category, offerStatus: p.offerStatus, joining: p.joiningStatus, date: p.acceptedDate || p.offerDate,
  }));
}
const pCols = [c('roll', 'Roll No.'), c('student', 'Student'), c('department', 'Dept'), c('company', 'Company'), c('role', 'Role'), c('ctc', 'CTC (LPA)'), c('type', 'Type'), c('category', 'Category'), c('joining', 'Joining')];

const REPORTS = {
  'placement-summary': { title: 'Placement Summary', run: async (ds) => {
    const k = kpis(ds);
    const labels = { totalStudents: 'Total students', eligibleStudents: 'Eligible students', registeredStudents: 'Students registered', appeared: 'Students appeared', shortlisted: 'Students shortlisted', finalSelected: 'Final selections', uniquePlaced: 'Unique students placed', totalOffers: 'Total offers', companies: 'Companies', drives: 'Drives', highestPackage: 'Highest package (LPA)', averagePackage: 'Average package (LPA)', medianPackage: 'Median package (LPA)', lowestPackage: 'Lowest package (LPA)', placementPercentage: 'Placement %', unplaced: 'Unplaced students' };
    return { columns: [c('metric', 'Metric'), c('value', 'Value')], rows: Object.entries(labels).map(([key, metric]) => ({ metric, value: k[key] })) };
  } },
  'year-wise': { title: 'Year-wise Placement Report', run: async (ds) => ({ columns: [c('year', 'Graduation Year'), c('students', 'Students'), c('placed', 'Placed'), c('percentage', 'Placement %')], rows: charts(ds, kpis(ds)).yearWise }) },
  'department-wise': { title: 'Department-wise Placement Report', run: async (ds) => ({
    columns: [c('department', 'Department'), c('totalStudents', 'Students'), c('eligible', 'Eligible'), c('registered', 'Registered'), c('appeared', 'Appeared'), c('shortlisted', 'Shortlisted'), c('finalSelected', 'Selected'), c('uniquePlaced', 'Placed'), c('unplaced', 'Unplaced'), c('placementPercentage', 'Placement %'), c('highestPackage', 'Highest'), c('averagePackage', 'Average'), c('totalOffers', 'Offers')],
    rows: departmentTable(ds),
  }) },
  'department-percentage': { title: 'Department Placement Percentage', run: async (ds) => ({ columns: [c('department', 'Department'), c('eligible', 'Eligible'), c('uniquePlaced', 'Placed'), c('placementPercentage', 'Placement %')], rows: departmentTable(ds) }) },
  'company-wise': { title: 'Company-wise Recruitment Report', run: async (ds) => ({
    columns: [c('company', 'Company'), c('industry', 'Industry'), c('totalDrives', 'Drives'), c('totalEligible', 'Eligible'), c('registered', 'Registered'), c('appeared', 'Appeared'), c('roundWiseQualified', 'Round-wise qualified'), c('finalSelected', 'Selected'), c('totalOffers', 'Offers'), c('acceptedOffers', 'Accepted'), c('joined', 'Joined'), c('highestPackage', 'Highest'), c('averagePackage', 'Average')],
    rows: companyTable(ds),
  }) },
  'drive-wise': { title: 'Drive-wise Report', run: async (ds) => ({
    columns: [c('code', 'Drive'), c('company', 'Company'), c('role', 'Role'), c('date', 'Date'), c('ctc', 'CTC'), c('eligible', 'Eligible'), c('registered', 'Registered'), c('appeared', 'Appeared'), c('selected', 'Selected'), c('offers', 'Offers'), c('status', 'Status')],
    rows: ds.drives.map((d) => {
      const has = (x) => S(x.drive) === S(d);
      return { code: d.code, company: d.company?.name, role: d.jobRole, date: d.schedule?.driveDate, ctc: d.package?.annualCtc, eligible: ds.eligible.filter(has).length, registered: ds.regs.filter(has).length, appeared: uniq(ds.att.filter(has).map((a) => a.student)).length, selected: ds.selections.filter((s) => has(s) && s.status === 'Selected').length, offers: ds.offers.filter(has).length, status: d.status };
    }),
  }) },
  'round-conversion': { title: 'Round Conversion Report', run: async (ds) => ({
    columns: [c('company', 'Company'), c('round', 'Round'), c('type', 'Type'), c('candidates', 'Candidates'), c('qualified', 'Qualified'), c('rate', 'Conversion %')],
    rows: ds.rounds.sort((a, b) => a.number - b.number).map((r) => {
      const res = ds.results.filter((x) => S(x.round) === S(r));
      const q = res.filter((x) => x.result === 'Qualified').length;
      return { company: ds.drives.find((d) => S(d) === S(r.drive))?.company?.name, round: `${r.number}. ${r.name}`, type: r.type, candidates: res.length, qualified: q, rate: res.length ? round2(q / res.length * 100) : 0 };
    }),
  }) },
  'student-wise': { title: 'Student-wise Placement Report', run: async (ds) => {
    const by = {};
    for (const p of ds.allPlacements) (by[S(p.student)] = by[S(p.student)] || []).push(p);
    const regs = {}; for (const r of ds.regs) regs[S(r.student)] = (regs[S(r.student)] || 0) + 1;
    return {
      columns: [c('roll', 'Roll No.'), c('name', 'Student'), c('department', 'Dept'), c('cgpa', 'CGPA'), c('registered', 'Drives registered'), c('offers', 'Offers'), c('highest', 'Highest CTC'), c('companies', 'Companies'), c('status', 'Status')],
      rows: ds.students.map((s) => { const ps = by[S(s)] || []; return { roll: s.rollNumber, name: s.name, department: s.department?.code, cgpa: s.cgpa, registered: regs[S(s)] || 0, offers: ds.offers.filter((o) => S(o.student) === S(s) && o.status !== 'Revoked').length, highest: ps.length ? Math.max(...ps.map((p) => p.annualCtc || 0)) : '', companies: ps.map((p) => p.company?.name).join(', '), status: s.placementStatus }; }),
    };
  } },
  'highest-package': { title: 'Highest Package Report', run: async (ds) => ({ columns: pCols, rows: (await placementRows(ds)).sort((a, b) => b.ctc - a.ctc).slice(0, 50) }) },
  'lowest-package': { title: 'Lowest Package Report', run: async (ds) => ({ columns: pCols, rows: (await placementRows(ds)).sort((a, b) => a.ctc - b.ctc).slice(0, 50) }) },
  'average-package': { title: 'Average Package Report', run: async (ds) => ({ columns: [c('department', 'Department'), c('uniquePlaced', 'Placed'), c('averagePackage', 'Average (LPA)'), c('highestPackage', 'Highest (LPA)')], rows: [...departmentTable(ds), { department: 'All departments', uniquePlaced: kpis(ds).uniquePlaced, averagePackage: kpis(ds).averagePackage, highestPackage: kpis(ds).highestPackage }] }) },
  'median-package': { title: 'Median Package Report', run: async (ds) => {
    const byD = {}; const sMap = Object.fromEntries(ds.students.map((s) => [S(s), s]));
    for (const p of ds.placements) { const d = sMap[S(p.student)]?.department?.code || '—'; (byD[d] = byD[d] || []).push(p.annualCtc || 0); }
    return { columns: [c('department', 'Department'), c('count', 'Placements'), c('median', 'Median (LPA)')], rows: [...Object.entries(byD).map(([department, a]) => ({ department, count: a.length, median: median(a) })), { department: 'All', count: ds.placements.length, median: median(ds.placements.map((p) => p.annualCtc || 0)) }] };
  } },
  'offers-vs-unique': { title: 'Offers vs Unique Students', run: async (ds) => {
    const t = departmentTable(ds);
    return { columns: [c('department', 'Department'), c('totalOffers', 'Total offers'), c('uniquePlaced', 'Unique students'), c('ratio', 'Offers per student')], rows: t.map((d) => ({ ...d, ratio: d.uniquePlaced ? round2(d.totalOffers / d.uniquePlaced) : 0 })) };
  } },
  'accepted-vs-declined': { title: 'Accepted vs Declined Offers', run: async (ds) => {
    const sMap = Object.fromEntries(ds.students.map((s) => [S(s), s]));
    return { columns: [c('offerId', 'Offer'), c('student', 'Student'), c('department', 'Dept'), c('company', 'Company'), c('ctc', 'CTC'), c('status', 'Status'), c('reason', 'Decline reason')], rows: ds.offers.filter((o) => ['Accepted', 'Declined', 'Joined', 'Not Joined'].includes(o.status)).map((o) => ({ offerId: o.offerId, student: sMap[S(o.student)]?.name, department: sMap[S(o.student)]?.department?.code, company: o.company?.name, ctc: o.salary?.annualCtc, status: o.status === 'Declined' ? 'Declined' : 'Accepted', reason: o.declineReason })) };
  } },
  'joined-vs-not': { title: 'Joined vs Not Joined', run: async (ds) => ({ columns: [...pCols, c('offerStatus', 'Offer status')], rows: (await placementRows(ds, true)).filter((p) => p.joining !== 'Pending') }) },
  'campus-type': { title: 'On-campus vs Off-campus', run: async (ds) => ({ columns: pCols, rows: (await placementRows(ds)).sort((a, b) => String(a.type).localeCompare(String(b.type))) }) },
  'internship-vs-fulltime': { title: 'Internship vs Full-time', run: async (ds) => ({ columns: pCols, rows: (await placementRows(ds)).sort((a, b) => String(a.category).localeCompare(String(b.category))) }) },
  unplaced: { title: 'Unplaced Students Report', run: async (ds) => {
    const placed = new Set(ds.placements.map((p) => S(p.student)));
    const regs = {}; for (const r of ds.regs) regs[S(r.student)] = (regs[S(r.student)] || 0) + 1;
    return { columns: [c('rollNumber', 'Roll No.'), c('name', 'Student'), c('department.code', 'Dept'), c('cgpa', 'CGPA'), c('registered', 'Drives registered'), c('placementStatus', 'Status')], rows: ds.students.filter((s) => s.placementEligible !== false && !placed.has(S(s))).map((s) => ({ ...s, registered: regs[S(s)] || 0 })) };
  } },
  attendance: { title: 'Attendance Report', run: async (ds) => {
    const all = await M.Attendance.find({ drive: { $in: ds.drives.map((d) => d._id) } }).lean();
    return { columns: [c('company', 'Company'), c('scope', 'Drive / Round'), c('present', 'Present'), c('late', 'Late'), c('absent', 'Absent'), c('excused', 'Excused'), c('rate', 'Attendance %')], rows: ds.drives.map((d) => {
      const a = all.filter((x) => S(x.drive) === S(d) && !x.round);
      const n = (s) => a.filter((x) => x.status === s).length;
      return { company: d.company?.name, scope: d.code, present: n('Present'), late: n('Late'), absent: n('Absent'), excused: n('Excused'), rate: a.length ? round2((n('Present') + n('Late')) / a.length * 100) : 0 };
    }) };
  } },
  eligibility: { title: 'Eligibility Report', run: async (ds) => ({ columns: [c('code', 'Drive'), c('company', 'Company'), c('eligible', 'Eligible students'), c('generated', 'List generated')], rows: ds.drives.map((d) => ({ code: d.code, company: d.company?.name, eligible: ds.eligible.filter((e) => S(e.drive) === S(d)).length, generated: d.eligibilityGeneratedAt })) }) },
  registration: { title: 'Registration Report', run: async (ds) => {
    const sMap = Object.fromEntries(ds.students.map((s) => [S(s), s]));
    return { columns: [c('regId', 'Registration'), c('roll', 'Roll No.'), c('student', 'Student'), c('department', 'Dept'), c('company', 'Company'), c('status', 'Status'), c('date', 'Registered on')], rows: ds.regs.map((r) => ({ regId: r.regId, roll: sMap[S(r.student)]?.rollNumber, student: sMap[S(r.student)]?.name, department: sMap[S(r.student)]?.department?.code, company: ds.drives.find((d) => S(d) === S(r.drive))?.company?.name, status: r.status, date: r.createdAt })) };
  } },
  'package-distribution': { title: 'Package Distribution', run: async (ds) => ({ columns: [c('range', 'Package range'), c('count', 'Students')], rows: charts(ds, kpis(ds)).packageDistribution }) },
  'monthly-trend': { title: 'Monthly Recruitment Trend', run: async (ds) => ({ columns: [c('month', 'Month'), c('offers', 'Offers')], rows: charts(ds, kpis(ds)).monthly }) },
  'multiple-offers': { title: 'Multiple Offers Report', run: async (ds) => {
    const by = {}; for (const o of ds.offers.filter((x) => x.status !== 'Revoked')) (by[S(o.student)] = by[S(o.student)] || []).push(o);
    const sMap = Object.fromEntries(ds.students.map((s) => [S(s), s]));
    return { columns: [c('roll', 'Roll No.'), c('student', 'Student'), c('department', 'Dept'), c('count', 'Offers'), c('companies', 'Companies'), c('highest', 'Highest CTC')], rows: Object.entries(by).filter(([, a]) => a.length > 1).map(([id, a]) => ({ roll: sMap[id]?.rollNumber, student: sMap[id]?.name, department: sMap[id]?.department?.code, count: a.length, companies: a.map((o) => o.company?.name).join(', '), highest: Math.max(...a.map((o) => o.salary?.annualCtc || 0)) })) };
  } },
  'offer-status': { title: 'Offer Status Report', run: async (ds) => {
    const sMap = Object.fromEntries(ds.students.map((s) => [S(s), s]));
    return { columns: [c('offerId', 'Offer'), c('student', 'Student'), c('department', 'Dept'), c('company', 'Company'), c('role', 'Role'), c('ctc', 'CTC'), c('date', 'Offer date'), c('status', 'Status'), c('joining', 'Joining')], rows: ds.offers.map((o) => ({ offerId: o.offerId, student: sMap[S(o.student)]?.name, department: sMap[S(o.student)]?.department?.code, company: o.company?.name, role: o.jobRole, ctc: o.salary?.annualCtc, date: o.offerDate, status: o.status, joining: o.joiningStatus })) };
  } },
  'year-comparison': { title: 'Year Comparison', run: async (ds) => ({ columns: [c('year', 'Graduation Year'), c('students', 'Students'), c('placed', 'Placed'), c('percentage', 'Placement %')], rows: charts(ds, kpis(ds)).yearWise }) },
};

async function runReport(key, filters, scope) {
  const def = REPORTS[key];
  if (!def) return null;
  const ds = await dataset(filters, scope);
  if (filters.drive) {
    const keep = (x) => S(x.drive) === String(filters.drive);
    ds.drives = ds.drives.filter((d) => S(d) === String(filters.drive));
    ['eligible', 'regs', 'att', 'results', 'selections', 'offers'].forEach((k) => { ds[k] = ds[k].filter(keep); });
    ds.placements = ds.placements.filter(keep); ds.allPlacements = ds.allPlacements.filter(keep);
  }
  if (filters.minCtc || filters.maxCtc) {
    const inR = (v) => (!filters.minCtc || v >= Number(filters.minCtc)) && (!filters.maxCtc || v <= Number(filters.maxCtc));
    ds.placements = ds.placements.filter((p) => inR(p.annualCtc)); ds.offers = ds.offers.filter((o) => inR(o.salary?.annualCtc));
  }
  if (filters.jobRole) { const rx = new RegExp(filters.jobRole, 'i'); ds.placements = ds.placements.filter((p) => rx.test(p.jobRole)); }
  if (filters.offerStatus) ds.offers = ds.offers.filter((o) => o.status === filters.offerStatus);
  if (filters.joiningStatus) ds.allPlacements = ds.allPlacements.filter((p) => p.joiningStatus === filters.joiningStatus);
  const out = await def.run(ds);
  return { key, title: def.title, ...out };
}

const list = () => Object.entries(REPORTS).map(([key, v]) => ({ key, title: v.title }));

module.exports = { runReport, list, REPORTS };
