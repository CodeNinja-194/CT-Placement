// Student portal API — every query is locked to the signed-in student's own records.
const express = require('express');
const M = require('../models');
const { ah, HttpError } = require('../utils/http');
const W = require('../services/workflow');
const E = require('../services/eligibility');
const { qrToken } = require('../services/operations');
const { audit, getSettings } = require('../services/core');

const r = express.Router();

r.use(ah(async (req, res, next) => {
  if (!req.user.student) throw new HttpError(403, 'No student profile is linked to this account.');
  req.student = await M.Student.findById(req.user.student).populate('department program batch');
  if (!req.student) throw new HttpError(404, 'Student profile not found.');
  next();
}));

const sid = (req) => req.student._id;

function completion(s, resumes) {
  const checks = [
    ['Profile photo', !!s.photo], ['Mobile number', !!s.mobile], ['Email', !!(s.collegeEmail || s.personalEmail)], ['Address', !!s.city],
    ['10th marks', s.tenth?.percentage != null], ['12th / Diploma marks', s.twelfth?.percentage != null || s.diploma?.percentage != null],
    ['Skills', Object.values(s.skills || {}).flat().length > 0], ['At least one project', (s.projects || []).length > 0], ['Resume', resumes > 0],
  ];
  const done = checks.filter((c) => c[1]).length;
  return { percent: Math.round(done / checks.length * 100), missing: checks.filter((c) => !c[1]).map((c) => c[0]) };
}

// ---- Dashboard ----
r.get('/dashboard', ah(async (req, res) => {
  const s = req.student;
  const [eligible, regs, att, results, offers, notes, resumes] = await Promise.all([
    M.EligibleStudent.find({ student: s._id, eligible: true }).populate({ path: 'drive', populate: 'company' }).lean(),
    M.Registration.find({ student: s._id, status: { $ne: 'Withdrawn' } }).populate({ path: 'drive', populate: 'company' }).lean(),
    M.Attendance.find({ student: s._id, round: null, status: { $in: ['Present', 'Late'] } }).lean(),
    M.RoundResult.find({ student: s._id, published: true }).populate('round').populate({ path: 'drive', populate: 'company' }).sort('-publishedAt').lean(),
    M.Offer.find({ student: s._id, status: { $ne: 'Draft' } }).populate('company').lean(),
    M.NotificationDelivery.find({ student: s._id, channel: 'portal' }).sort('-createdAt').limit(6).lean(),
    M.Resume.countDocuments({ student: s._id, status: 'Active' }),
  ]);
  const now = new Date();
  const openDrives = eligible.filter((e) => e.drive && ['Registration Open', 'Published'].includes(e.drive.status));
  const regMap = Object.fromEntries(regs.map((x) => [String(x.drive?._id), x]));
  const upcoming = regs.filter((x) => x.drive?.schedule?.driveDate && new Date(x.drive.schedule.driveDate) >= new Date(now.toDateString()) && !['Cancelled', 'Completed'].includes(x.drive.status));
  // Current selection process per active drive
  const process = [];
  for (const reg of regs.filter((x) => ['Registration Closed', 'Scheduled', 'Ongoing'].includes(x.drive?.status))) {
    const rounds = await M.Round.find({ drive: reg.drive._id }).sort('number').lean();
    const mine = results.filter((x) => String(x.drive?._id) === String(reg.drive._id));
    const last = mine.sort((a, b) => b.round.number - a.round.number)[0];
    const current = rounds.find((rd) => rd.candidates.map(String).includes(String(s._id)) && !rd.resultsPublished);
    process.push({ drive: reg.drive._id, company: reg.drive.company?.name, role: reg.drive.jobRole, currentRound: current?.name || (last ? last.round.name : rounds[0]?.name), result: last ? last.result : 'Awaiting', next: current ? `${current.name} · ${W.fmtDate(current.date)}${current.startTime ? ' ' + current.startTime : ''}` : (last?.result === 'Qualified' ? 'Awaiting schedule' : '—') });
  }
  const ctcs = offers.filter((o) => o.status !== 'Revoked').map((o) => o.salary?.annualCtc || 0);
  const stage = (k) => ({
    Eligible: eligible.length > 0, Registered: regs.length > 0, Appeared: att.length > 0, Shortlisted: results.some((x) => x.result === 'Qualified'),
    Selected: (results.some((x) => x.result === 'Qualified' && x.round?.isFinal)), Offered: offers.length > 0,
    Accepted: offers.some((o) => ['Accepted', 'Joined'].includes(o.status)), Joined: offers.some((o) => o.status === 'Joined'),
  }[k]);
  res.json({
    student: { name: s.name, rollNumber: s.rollNumber, department: s.department?.name, photo: s.photo, placementStatus: s.placementStatus },
    kpis: {
      eligibleDrives: eligible.length, registeredDrives: regs.length, upcomingDrives: upcoming.length, attendedDrives: att.length,
      currentRound: process[0]?.currentRound || '—', qualifiedRounds: results.filter((x) => x.result === 'Qualified').length,
      offersReceived: offers.filter((o) => o.status !== 'Revoked').length, highestOffer: ctcs.length ? Math.max(...ctcs) : 0,
    },
    openDrives: openDrives.slice(0, 6).map((e) => ({ _id: e.drive._id, company: e.drive.company?.name, logo: e.drive.company?.logo, role: e.drive.jobRole, ctc: e.drive.package?.annualCtc, date: e.drive.schedule?.driveDate, deadline: e.drive.schedule?.registrationEnd, status: e.drive.status, registration: regMap[String(e.drive._id)]?.status || 'Not Registered' })),
    process, notifications: notes,
    stages: ['Eligible', 'Registered', 'Appeared', 'Shortlisted', 'Selected', 'Offered', 'Accepted', 'Joined'].map((k) => ({ stage: k, done: !!stage(k) })),
    profile: completion(s, resumes),
  });
}));

// ---- Profile ----
const EDITABLE = ['gender', 'personalEmail', 'mobile', 'alternateMobile', 'address', 'city', 'state', 'pinCode', 'photo', 'skills', 'projects', 'certifications', 'internships', 'achievements', 'documents', 'whatsappConsent'];
r.get('/profile', ah(async (req, res) => {
  const resumes = await M.Resume.countDocuments({ student: sid(req), status: 'Active' });
  res.json({ student: req.student.toObject({ virtuals: true }), completion: completion(req.student, resumes), editable: EDITABLE });
}));
r.put('/profile', ah(async (req, res) => {
  const before = req.student.toObject();
  for (const k of EDITABLE) if (k in req.body) req.student[k] = req.body[k];
  if (req.body.mobile && !/^\d{10}$/.test(req.body.mobile)) throw new HttpError(400, 'Mobile number must be 10 digits.');
  if (req.body.pinCode && !/^\d{6}$/.test(req.body.pinCode)) throw new HttpError(400, 'PIN code must be 6 digits.');
  await req.student.save();
  await audit(req, { action: 'Student profile update', module: 'students', entity: 'students', entityId: sid(req), previous: before, updated: req.student });
  res.json(req.student);
}));

// ---- Resumes ----
r.get('/resumes', ah(async (req, res) => res.json(await M.Resume.find({ student: sid(req), status: 'Active' }).sort('-createdAt').lean())));
r.post('/resumes', ah(async (req, res) => {
  const settings = await getSettings();
  const { name, file, fileName, fileSize, fileType } = req.body;
  if (!file) throw new HttpError(400, 'Upload a file first.');
  const types = settings.uploads?.resumeTypes || ['pdf'];
  if (fileType && !types.includes(String(fileType).toLowerCase())) throw new HttpError(400, `Resume must be ${types.join(' / ').toUpperCase()}.`);
  if (fileSize && fileSize > (settings.uploads?.maxResumeMb || 2) * 1024 * 1024) throw new HttpError(400, `Resume must be under ${settings.uploads?.maxResumeMb || 2} MB.`);
  const count = await M.Resume.countDocuments({ student: sid(req) });
  const isFirst = (await M.Resume.countDocuments({ student: sid(req), status: 'Active' })) === 0;
  const doc = await M.Resume.create({ student: sid(req), name: name || fileName || 'Resume', version: count + 1, file, fileName, fileSize, fileType, isDefault: isFirst });
  res.json(doc);
}));
r.put('/resumes/:id', ah(async (req, res) => {
  const doc = await M.Resume.findOne({ _id: req.params.id, student: sid(req) });
  if (!doc) throw new HttpError(404, 'Resume not found.');
  if (req.body.name) doc.name = req.body.name;
  if (req.body.isDefault) { await M.Resume.updateMany({ student: sid(req) }, { isDefault: false }); doc.isDefault = true; }
  await doc.save();
  res.json(doc);
}));
r.delete('/resumes/:id', ah(async (req, res) => {
  const doc = await M.Resume.findOne({ _id: req.params.id, student: sid(req) });
  if (!doc) throw new HttpError(404, 'Resume not found.');
  // Registrations keep their own snapshot, so deleting is safe; we archive to keep history.
  doc.status = 'Archived'; doc.isDefault = false; await doc.save();
  const next = await M.Resume.findOne({ student: sid(req), status: 'Active' }).sort('-createdAt');
  if (next && !(await M.Resume.findOne({ student: sid(req), isDefault: true, status: 'Active' }))) { next.isDefault = true; await next.save(); }
  res.json({ ok: true });
}));

// ---- Drives ----
const visibleStatuses = ['Published', 'Registration Open', 'Registration Closed', 'Scheduled', 'Ongoing', 'Completed', 'Postponed'];
r.get('/drives', ah(async (req, res) => {
  const drives = await M.Drive.find({ status: { $in: visibleStatuses } }).populate('company', 'name logo industry').sort('-schedule.driveDate').lean();
  const regs = Object.fromEntries((await M.Registration.find({ student: sid(req) }).lean()).map((x) => [String(x.drive), x]));
  const snap = Object.fromEntries((await M.EligibleStudent.find({ student: sid(req) }).lean()).map((x) => [String(x.drive), x]));
  const out = [];
  for (const d of drives) {
    const reg = regs[String(d._id)];
    let elig;
    if (snap[String(d._id)]) elig = { eligible: snap[String(d._id)].eligible, reasons: snap[String(d._id)].reasons || [] };
    else elig = await E.checkStudentForDrive(req.student, d);
    out.push({
      _id: d._id, code: d.code, name: d.name, company: d.company, jobRole: d.jobRole, jobLocation: d.jobLocation, workMode: d.workMode,
      ctc: d.package?.annualCtc, ctcType: d.package?.ctcType, minCtc: d.package?.minCtc, maxCtc: d.package?.maxCtc, stipend: d.package?.stipend,
      recruitmentType: d.recruitmentType, driveType: d.driveType, driveDate: d.schedule?.driveDate, deadline: d.schedule?.registrationEnd, status: d.status,
      eligible: elig.eligible, reasons: elig.reasons, registration: reg?.status || 'Not Registered', registrationId: reg?._id,
    });
  }
  res.json(out);
}));
r.get('/drives/:id', ah(async (req, res) => {
  const d = await M.Drive.findOne({ _id: req.params.id, status: { $in: visibleStatuses } }).populate('company', '-internal').lean();
  if (!d) throw new HttpError(404, 'Drive not found.');
  const [rounds, reg, jd] = await Promise.all([
    M.Round.find({ drive: d._id }).sort('number').select('number name type date startTime endTime mode').lean(),
    M.Registration.findOne({ drive: d._id, student: sid(req) }).lean(),
    M.JobDescription.findOne({ drive: d._id, status: 'Published' }).sort('-version').lean(),
  ]);
  const elig = await E.checkStudentForDrive(req.student, d);
  // Per-rule tick list for the student
  const c = d.eligibility || {}; const s = req.student;
  const rules = [];
  if (c.departments?.length) rules.push({ rule: 'Department', ok: c.departments.map(String).includes(String(s.department._id)) });
  if (c.minCgpa) rules.push({ rule: `CGPA ≥ ${c.minCgpa}`, mine: s.cgpa, ok: (s.cgpa || 0) >= c.minCgpa });
  if (c.min10) rules.push({ rule: `10th ≥ ${c.min10}%`, mine: s.tenth?.percentage, ok: (s.tenth?.percentage || 0) >= c.min10 });
  if (c.min12) rules.push({ rule: `12th / Diploma ≥ ${c.min12}%`, mine: s.twelfth?.percentage ?? s.diploma?.percentage, ok: (s.twelfth?.percentage ?? s.diploma?.percentage ?? 0) >= c.min12 });
  if (c.allowActiveBacklogs === false) rules.push({ rule: 'No active backlogs', mine: s.activeBacklogs, ok: !s.activeBacklogs });
  if (c.maxActiveBacklogs != null) rules.push({ rule: `Active backlogs ≤ ${c.maxActiveBacklogs}`, mine: s.activeBacklogs, ok: (s.activeBacklogs || 0) <= c.maxActiveBacklogs });
  const { internal, ...company } = d.company || {};
  res.json({ drive: { ...d, company, eligibilityRule: undefined, createdBy: undefined }, rounds, registration: reg, jd, eligibility: { ...elig, rules } });
}));
r.post('/drives/:id/register', ah(async (req, res) => {
  const reg = await W.registerStudent(req, { drive: req.params.id, student: req.student, resumeId: req.body.resume, consent: req.body.consent, declaration: req.body.declaration, source: 'Student' });
  res.json(reg);
}));
r.post('/registrations/:id/withdraw', ah(async (req, res) => {
  const reg = await M.Registration.findOne({ _id: req.params.id, student: sid(req) });
  if (!reg) throw new HttpError(404, 'Registration not found.');
  res.json(await W.withdraw(req, reg._id, { byStudent: true, reason: req.body.reason }));
}));
r.get('/registrations', ah(async (req, res) => {
  const regs = await M.Registration.find({ student: sid(req) }).populate({ path: 'drive', populate: 'company' }).sort('-createdAt').lean();
  const [att, results, offers] = await Promise.all([
    M.Attendance.find({ student: sid(req), round: null }).lean(),
    M.RoundResult.find({ student: sid(req), published: true }).populate('round').lean(),
    M.Offer.find({ student: sid(req), status: { $ne: 'Draft' } }).lean(),
  ]);
  res.json(regs.map((x) => {
    const mine = results.filter((y) => String(y.drive) === String(x.drive?._id)).sort((a, b) => b.round.number - a.round.number);
    return { ...x, attendance: att.find((a) => String(a.drive) === String(x.drive?._id))?.status || '—', currentRound: mine[0]?.round?.name || '—', latestResult: mine[0]?.result || '—', offerStatus: offers.find((o) => String(o.drive) === String(x.drive?._id))?.status || '—' };
  }));
}));
r.get('/upcoming', ah(async (req, res) => {
  const regs = await M.Registration.find({ student: sid(req), status: { $in: ['Registered', 'Approved'] } }).populate({ path: 'drive', populate: 'company' }).lean();
  const today = new Date(new Date().toDateString());
  const out = [];
  for (const x of regs) {
    const d = x.drive;
    if (!d || ['Cancelled', 'Completed'].includes(d.status)) continue;
    const rounds = await M.Round.find({ drive: d._id, candidates: sid(req), resultsPublished: false }).sort('number').lean();
    const allocs = await M.RoomAllocation.find({ drive: d._id, published: true, 'seats.student': sid(req) }).populate('room').lean();
    const seatFor = (roundId) => { const a = allocs.find((al) => String(al.round || '') === String(roundId || '')); const st = a?.seats.find((y) => String(y.student) === String(sid(req))); return a ? { room: `${a.room.roomNumber} · ${a.room.building}${a.room.floor ? ', floor ' + a.room.floor : ''}`, seat: st?.seatNumber } : {}; };
    const events = [];
    if (d.schedule?.driveDate && new Date(d.schedule.driveDate) >= today) events.push({ kind: 'Drive day', date: d.schedule.driveDate, time: d.schedule.reportingTime, venue: d.schedule.mode === 'Online' ? d.schedule.meetingLink : d.schedule.venue, ...seatFor(null) });
    for (const rd of rounds) if (!rd.date || new Date(rd.date) >= today) events.push({ kind: rd.name, date: rd.date, time: rd.startTime, venue: rd.mode === 'Online' ? rd.meetingLink : rd.venue, ...seatFor(rd._id) });
    for (const ev of events) out.push({ drive: d._id, company: d.company?.name, logo: d.company?.logo, role: d.jobRole, ctc: d.package?.annualCtc, ...ev, documents: d.instructions?.documentsToCarry, dressCode: d.instructions?.dressCode, instructions: d.instructions?.student || d.instructions?.reporting, contactPerson: d.schedule?.contactPerson, contactNumber: d.schedule?.contactNumber });
  }
  res.json({ events: out.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0)), qr: qrToken(sid(req)) });
}));

// ---- Attendance ----
r.get('/attendance', ah(async (req, res) => {
  const att = await M.Attendance.find({ student: sid(req) }).populate({ path: 'drive', populate: 'company' }).populate('round').populate('markedBy', 'fullName').sort('-createdAt').lean();
  const allocs = await M.RoomAllocation.find({ 'seats.student': sid(req) }).populate('room').lean();
  const corrections = await M.AttendanceCorrection.find({ student: sid(req) }).sort('-createdAt').lean();
  res.json(att.map((a) => {
    const al = allocs.find((x) => String(x.drive) === String(a.drive?._id) && String(x.round || '') === String(a.round?._id || ''));
    return { ...a, room: al?.room?.roomNumber, seat: al?.seats.find((y) => String(y.student) === String(sid(req)))?.seatNumber, venue: a.round?.venue || a.drive?.schedule?.venue, correction: corrections.find((c) => String(c.attendance) === String(a._id)) };
  }));
}));
r.post('/attendance/:id/correction', ah(async (req, res) => {
  const a = await M.Attendance.findOne({ _id: req.params.id, student: sid(req) });
  if (!a) throw new HttpError(404, 'Attendance record not found.');
  if (!req.body.requestedStatus || !req.body.reason) throw new HttpError(400, 'Choose the correct status and give a reason.');
  if (await M.AttendanceCorrection.findOne({ attendance: a._id, status: 'Pending' })) throw new HttpError(409, 'You already have a pending request for this.');
  const c = await M.AttendanceCorrection.create({ student: sid(req), department: req.student.department._id, attendance: a._id, drive: a.drive, round: a.round, currentStatus: a.status, requestedStatus: req.body.requestedStatus, reason: req.body.reason, document: req.body.document });
  res.json(c);
}));

// ---- Rounds & results (published only) ----
r.get('/rounds', ah(async (req, res) => {
  const regs = await M.Registration.find({ student: sid(req), status: { $ne: 'Withdrawn' } }).populate({ path: 'drive', populate: 'company' }).lean();
  const out = [];
  for (const reg of regs) {
    if (!reg.drive) continue;
    const rounds = await M.Round.find({ drive: reg.drive._id }).sort('number').lean();
    const results = await M.RoundResult.find({ student: sid(req), drive: reg.drive._id, published: true }).lean();
    const att = await M.Attendance.find({ student: sid(req), drive: reg.drive._id }).lean();
    let stopped = false;
    const timeline = rounds.map((rd) => {
      const res2 = results.find((x) => String(x.round) === String(rd._id));
      const a = att.find((x) => String(x.round || '') === String(rd._id));
      const isCandidate = rd.candidates.map(String).includes(String(sid(req)));
      let status;
      if (stopped) status = 'Not Reached';
      else if (res2) status = res2.result === 'Qualified' ? 'Qualified' : (res2.result === 'On Hold' ? 'On Hold' : 'Not Qualified');
      else if (a && ['Present', 'Late'].includes(a.status)) status = 'Pending Result';
      else if (isCandidate) status = rd.date ? 'Scheduled' : 'Upcoming';
      else status = 'Upcoming';
      if (res2 && res2.result !== 'Qualified') stopped = true;
      return { _id: rd._id, number: rd.number, name: rd.name, type: rd.type, date: rd.date, time: rd.startTime, venue: rd.mode === 'Online' ? 'Online' : rd.venue, attendance: a?.status, score: res2?.score, maxScore: res2?.maxScore, result: res2?.result, remarks: res2?.remarks, status, instructions: rd.instructions, isFinal: rd.isFinal };
    });
    out.push({ drive: reg.drive._id, company: reg.drive.company?.name, logo: reg.drive.company?.logo, role: reg.drive.jobRole, status: reg.drive.status, timeline });
  }
  res.json(out);
}));
r.get('/results', ah(async (req, res) => res.json(await M.RoundResult.find({ student: sid(req), published: true }).populate('round').populate({ path: 'drive', populate: 'company' }).sort('-publishedAt').lean())));

// ---- Offers ----
r.get('/offers', ah(async (req, res) => res.json(await M.Offer.find({ student: sid(req), status: { $ne: 'Draft' } }).populate('company', 'name logo industry').sort('-offerDate').lean())));
r.post('/offers/:id/respond', ah(async (req, res) => {
  if (!req.body.confirmation) throw new HttpError(400, 'Please confirm your response.');
  res.json(await W.respondOffer(req, req.params.id, { ...req.body, studentId: sid(req) }));
}));

// ---- Notifications ----
r.get('/notifications', ah(async (req, res) => {
  const items = await M.NotificationDelivery.find({ student: sid(req), channel: 'portal' }).populate({ path: 'notification', select: 'category company drive round notificationId', populate: [{ path: 'company', select: 'name' }, { path: 'drive', select: 'code jobRole' }, { path: 'round', select: 'name' }] }).sort('-createdAt').limit(200).lean();
  res.json({ items, unread: items.filter((i) => !i.readAt).length });
}));
r.post('/notifications/read', ah(async (req, res) => {
  const q = { student: sid(req), channel: 'portal', readAt: null };
  if (req.body.id) q._id = req.body.id;
  await M.NotificationDelivery.updateMany(q, { readAt: new Date(), status: 'Read' });
  res.json({ ok: true });
}));

module.exports = r;
