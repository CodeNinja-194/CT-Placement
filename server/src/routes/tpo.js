// TPO-only operational endpoints (workflow actions). Mounted behind requirePortal('tpo').
const express = require('express');
const path = require('path');
const fs = require('fs');
const M = require('../models');
const { ah, HttpError } = require('../utils/http');
const { requirePermission: P } = require('../middleware/auth');
const { audit, nextCode, getSettings } = require('../services/core');
const W = require('../services/workflow');
const O = require('../services/operations');
const E = require('../services/eligibility');
const notify = require('../services/notify');
const { readSheet, templateSheet } = require('../utils/table');
const { upload } = require('./files');
const { ensureStudentLogin, resetPassword } = require('../services/accounts');

const r = express.Router();

// ---------- Drives ----------
r.post('/drives/:id/status', P('drives', 'publish'), ah(async (req, res) => res.json(await W.setDriveStatus(req, req.params.id, req.body.action, req.body.reason))));

r.post('/drives/:id/duplicate', P('drives', 'create'), ah(async (req, res) => {
  const d = await M.Drive.findById(req.params.id).lean();
  if (!d) throw new HttpError(404, 'Drive not found.');
  const { _id, code, createdAt, updatedAt, eligibilityGeneratedAt, ...rest } = d;
  rest.schedule = { ...rest.schedule, driveDate: undefined, reportingDate: undefined, registrationStart: undefined, registrationEnd: undefined };
  const copy = await M.Drive.create({ ...rest, name: `${d.name} (copy)`, code: await nextCode('DRV'), status: 'Draft', eligibilityPublished: false, createdBy: req.user._id });
  const rounds = await M.Round.find({ drive: d._id }).lean();
  for (const rd of rounds) {
    const { _id: rid, candidates, resultsPublished, resultsLocked, shortlistPublished, createdAt: c1, updatedAt: u1, ...rr } = rd;
    await M.Round.create({ ...rr, drive: copy._id, status: 'Scheduled', date: undefined });
  }
  await audit(req, { action: 'Duplicate drive', module: 'drives', entity: 'drives', entityId: copy._id, reason: `from ${d.code}` });
  res.json(copy);
}));

r.get('/drives/:id/summary', P('drives'), ah(async (req, res) => {
  const id = req.params.id;
  const [eligible, registered, appeared, rounds, selections, offers] = await Promise.all([
    M.EligibleStudent.countDocuments({ drive: id, eligible: true }),
    M.Registration.countDocuments({ drive: id, status: { $in: ['Registered', 'Approved', 'Pending Approval'] } }),
    M.Attendance.countDocuments({ drive: id, round: null, status: { $in: ['Present', 'Late'] } }),
    M.Round.find({ drive: id }).sort('number').lean(),
    M.Selection.countDocuments({ drive: id, status: 'Selected' }),
    M.Offer.countDocuments({ drive: id, status: { $ne: 'Draft' } }),
  ]);
  const shortlisted = (await M.RoundResult.distinct('student', { drive: id, result: 'Qualified', published: true })).length;
  const allocs = await M.RoomAllocation.countDocuments({ drive: id, round: null });
  const drive = await M.Drive.findById(id).lean();
  // Step tracker
  const steps = [
    { key: 'eligibility', label: 'Eligibility', done: !!drive?.eligibilityGeneratedAt },
    { key: 'publish', label: 'Published', done: !['Draft', 'Pending Approval'].includes(drive?.status) },
    { key: 'registration', label: 'Registration closed', done: ['Registration Closed', 'Scheduled', 'Ongoing', 'Completed'].includes(drive?.status) },
    { key: 'rooms', label: 'Rooms allocated', done: allocs > 0 },
    { key: 'attendance', label: 'Attendance', done: appeared > 0 },
    ...rounds.map((rd) => ({ key: `round-${rd._id}`, label: rd.name, done: rd.resultsPublished })),
    { key: 'selection', label: 'Final selection', done: selections > 0 },
    { key: 'offers', label: 'Offers', done: offers > 0 },
  ];
  res.json({ eligible, registered, appeared, shortlisted, finalSelected: selections, offers, rounds, steps });
}));

// ---------- Eligibility ----------
r.post('/eligibility/preview', P('eligibility'), ah(async (req, res) => {
  const out = await E.preview(req.body.criteria || {}, { driveCtc: req.body.driveCtc });
  res.json({ ...out, eligible: undefined, sample: out.eligible.slice(0, 20).map((s) => ({ _id: s._id, name: s.name, rollNumber: s.rollNumber, cgpa: s.cgpa })) });
}));
r.post('/drives/:id/eligibility/generate', P('eligibility', 'create'), ah(async (req, res) => {
  const out = await E.generateForDrive(req.params.id);
  await audit(req, { action: 'Generate eligible list', module: 'eligibility', entity: 'drives', entityId: req.params.id, reason: `${out.eligibleCount} eligible` });
  res.json(out);
}));
r.post('/drives/:id/eligibility/override', P('eligibility', 'edit'), ah(async (req, res) => {
  const { student, eligible, reason, remarks } = req.body;
  if (!reason) throw new HttpError(400, 'A reason is required for an eligibility override.');
  const s = await M.Student.findById(student).lean();
  if (!s) throw new HttpError(404, 'Student not found.');
  const prev = await M.EligibleStudent.findOne({ drive: req.params.id, student }).lean();
  const doc = await M.EligibleStudent.findOneAndUpdate(
    { drive: req.params.id, student },
    { department: s.department, eligible: !!eligible, overridden: true, override: { originalEligible: prev ? prev.eligible : false, reason, remarks, approvedBy: req.user._id, date: new Date() } },
    { upsert: true, returnDocument: 'after' },
  );
  await audit(req, { action: 'Eligibility override', module: 'eligibility', entity: 'eligible-students', entityId: doc._id, previous: prev, updated: doc, reason });
  res.json(doc);
}));
r.get('/drives/:id/eligibility/check/:student', P('eligibility'), ah(async (req, res) => {
  const [d, s] = await Promise.all([M.Drive.findById(req.params.id), M.Student.findById(req.params.student)]);
  res.json(await E.checkStudentForDrive(s, d));
}));

// ---------- Registrations ----------
r.post('/drives/:id/registrations', P('registration', 'create'), ah(async (req, res) => {
  const ids = req.body.students || [req.body.student];
  const out = { ok: 0, failed: [] };
  const drive = await M.Drive.findById(req.params.id).populate('company');
  for (const sid of ids) {
    try { await W.registerStudent(req, { drive, student: sid, resumeId: req.body.resume, consent: req.body.consent ?? true, source: 'TPO', force: !!req.body.force }); out.ok += 1; } catch (e) { out.failed.push({ student: sid, reason: e.message }); }
  }
  res.json(out);
}));
r.post('/registrations/:id/decision', P('registration', 'edit'), ah(async (req, res) => {
  const { decision, remarks } = req.body;
  if (decision === 'Withdraw') return res.json(await W.withdraw(req, req.params.id, { reason: remarks }));
  const reg = await M.Registration.findById(req.params.id);
  reg.status = decision === 'Approve' ? 'Approved' : 'Rejected';
  reg.approvalStatus = decision === 'Approve' ? 'Approved' : 'Rejected';
  reg.remarks = remarks;
  await reg.save();
  await audit(req, { action: `Registration ${reg.status}`, module: 'registration', entity: 'registrations', entityId: reg._id, reason: remarks });
  res.json(reg);
}));

// ---------- Rooms ----------
r.get('/rooms/availability', P('rooms'), ah(async (req, res) => {
  const { date, startTime, endTime } = req.query;
  const rooms = await M.Room.find({ status: 'Available' }).lean();
  const out = [];
  for (const room of rooms) out.push({ ...room, conflicts: (await O.roomConflicts({ roomId: room._id, date, startTime, endTime })).map((c) => c.drive?.company?.name || c.drive?.code) });
  res.json(out);
}));
r.get('/drives/:id/allocations', P('rooms'), ah(async (req, res) => {
  const round = req.query.round || null;
  const allocs = await M.RoomAllocation.find({ drive: req.params.id, round }).populate('room').populate({ path: 'seats.student', select: 'firstName lastName rollNumber department batch', populate: 'department batch' }).lean({ virtuals: true });
  const pool = await O.seatingPool(req.params.id, round);
  const seated = new Set(allocs.flatMap((a) => a.seats.map((s) => String(s.student?._id))));
  res.json({ allocations: allocs, unseated: pool.filter((p) => !seated.has(String(p._id))), poolSize: pool.length });
}));
r.post('/drives/:id/allocations/auto', P('rooms', 'create'), ah(async (req, res) => res.json(await O.autoAllocate(req, { ...req.body, drive: req.params.id }))));
r.post('/allocations/:id/move', P('rooms', 'edit'), ah(async (req, res) => res.json(await O.moveStudent(req, { allocationId: req.params.id, ...req.body }))));
r.post('/drives/:id/allocations/state', P('rooms', 'publish'), ah(async (req, res) => res.json({ count: await O.setAllocationState(req, req.params.id, req.body.round, req.body) })));

// ---------- Attendance ----------
r.get('/drives/:id/attendance', P('attendance'), ah(async (req, res) => res.json(await O.attendanceGrid(req.params.id, req.query.round || null))));
r.post('/drives/:id/attendance', P('attendance', 'edit'), ah(async (req, res) => res.json({ saved: await O.markAttendance(req, { drive: req.params.id, round: req.body.round || null, rows: req.body.rows, method: req.body.method || 'Manual' }) })));
r.post('/drives/:id/attendance/qr', P('attendance', 'edit'), ah(async (req, res) => res.json(await O.qrCheckIn(req, { drive: req.params.id, round: req.body.round || null, code: req.body.code }))));
r.post('/drives/:id/attendance/lock', P('attendance', 'publish'), ah(async (req, res) => { await O.lockAttendance(req, { drive: req.params.id, round: req.body.round || null, locked: req.body.locked !== false }); res.json({ ok: true }); }));
r.post('/drives/:id/attendance/import', P('attendance', 'edit'), upload.single('file'), ah(async (req, res) => {
  const rows = await readSheet(req.file.path);
  const students = await M.Student.find({ rollNumber: { $in: rows.map((x) => String(x['Roll Number'] || '').trim()) } }).lean();
  const byRoll = Object.fromEntries(students.map((s) => [s.rollNumber, s._id]));
  const valid = rows.filter((x) => byRoll[String(x['Roll Number']).trim()]).map((x) => ({ student: byRoll[String(x['Roll Number']).trim()], status: x.Status || 'Present', remarks: x.Remarks }));
  await O.markAttendance(req, { drive: req.params.id, round: req.body.round || null, rows: valid, method: 'Import' });
  fs.unlink(req.file.path, () => {});
  res.json({ imported: valid.length, skipped: rows.length - valid.length });
}));
r.post('/corrections/:id/review', P('attendance', 'edit'), ah(async (req, res) => res.json(await O.reviewCorrection(req, req.params.id, req.body))));

// ---------- Rounds & results ----------
r.post('/drives/:id/rounds/bulk', P('rounds', 'create'), ah(async (req, res) => {
  // Saves the Rounds step of the drive wizard (create / update / reorder)
  const incoming = req.body.rounds || [];
  const existing = await M.Round.find({ drive: req.params.id });
  const keep = new Set(incoming.filter((x) => x._id).map((x) => String(x._id)));
  for (const e of existing) if (!keep.has(String(e._id))) {
    if (e.resultsPublished) throw new HttpError(409, `Round "${e.name}" already has published results and cannot be removed.`);
    await e.deleteOne();
  }
  const drive = await M.Drive.findById(req.params.id).lean();
  const out = [];
  for (const [i, x] of incoming.entries()) {
    const data = { ...x, drive: req.params.id, number: i + 1, code: `${drive.code}-R${i + 1}`, isFinal: i === incoming.length - 1 };
    delete data.candidates;
    out.push(x._id ? await M.Round.findByIdAndUpdate(x._id, data, { returnDocument: 'after', runValidators: true }) : await M.Round.create(data));
  }
  await audit(req, { action: 'Save rounds', module: 'rounds', entity: 'drives', entityId: req.params.id, reason: `${out.length} rounds` });
  res.json(out);
}));
r.post('/rounds/:id/assign-candidates', P('rounds', 'edit'), ah(async (req, res) => res.json(await W.assignCandidates(req, req.params.id))));
r.post('/rounds/:id/candidates', P('rounds', 'edit'), ah(async (req, res) => {
  const round = await M.Round.findById(req.params.id);
  const { add = [], remove = [] } = req.body;
  round.candidates = [...new Set([...round.candidates.map(String).filter((c) => !remove.includes(c)), ...add])];
  await round.save();
  await audit(req, { action: 'Edit candidates', module: 'rounds', entity: 'rounds', entityId: round._id, reason: `+${add.length} / -${remove.length}` });
  res.json(round);
}));
r.post('/rounds/:id/status', P('rounds', 'edit'), ah(async (req, res) => {
  const round = await M.Round.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: 'after' });
  await audit(req, { action: `Round ${req.body.status}`, module: 'rounds', entity: 'rounds', entityId: round._id });
  res.json(round);
}));
r.get('/rounds/:id/results', P('results'), ah(async (req, res) => res.json(await W.resultGrid(req.params.id))));
r.put('/rounds/:id/results', P('results', 'edit'), ah(async (req, res) => res.json({ saved: await W.saveResults(req, req.params.id, req.body.rows || []) })));
r.post('/rounds/:id/results/import', P('results', 'edit'), upload.single('file'), ah(async (req, res) => {
  const settings = await getSettings();
  if (settings.resultRules?.resultImportAllowed === false) throw new HttpError(403, 'Result import is turned off in Settings.');
  const rows = await readSheet(req.file.path);
  const students = await M.Student.find({ rollNumber: { $in: rows.map((x) => String(x['Roll Number'] || '').trim()) } }).lean();
  const byRoll = Object.fromEntries(students.map((s) => [s.rollNumber, s._id]));
  const errors = [];
  const valid = [];
  for (const x of rows) {
    const id = byRoll[String(x['Roll Number'] || '').trim()];
    if (!id) { errors.push({ row: x.__row, reason: `Unknown roll number "${x['Roll Number']}"` }); continue; }
    valid.push({ student: id, score: x.Score === undefined ? undefined : Number(x.Score), result: x.Result, manual: !!x.Result, remarks: x.Remarks });
  }
  fs.unlink(req.file.path, () => {});
  if (req.body.dryRun === 'true') return res.json({ valid: valid.length, errors });
  const saved = await W.saveResults(req, req.params.id, valid);
  res.json({ saved, errors });
}));
r.get('/rounds/:id/results/template', P('results'), ah(async (req, res) => {
  const { rows } = await W.resultGrid(req.params.id);
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Results');
  ws.addRow(['Student ID', 'Roll Number', 'Name', 'Attendance', 'Score', 'Maximum Score', 'Result', 'Remarks']);
  rows.forEach((x) => ws.addRow([x.student.studentId, x.student.rollNumber, x.student.name, x.attendance, x.result?.score ?? '', x.result?.maxScore ?? '', '', '']));
  ws.getRow(1).font = { bold: true };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="round_results.xlsx"');
  await wb.xlsx.write(res); res.end();
}));
r.post('/rounds/:id/publish', P('results', 'publish'), ah(async (req, res) => res.json(await W.publishResults(req, req.params.id))));
r.post('/rounds/:id/lock', P('results', 'publish'), ah(async (req, res) => {
  const locked = req.body.locked !== false;
  await M.Round.updateOne({ _id: req.params.id }, { resultsLocked: locked });
  await M.RoundResult.updateMany({ round: req.params.id }, { locked });
  await audit(req, { action: locked ? 'Lock results' : 'Reopen results', module: 'results', entity: 'rounds', entityId: req.params.id, reason: req.body.reason });
  res.json({ ok: true });
}));
r.post('/results/:id/shortlist', P('results', 'edit'), ah(async (req, res) => {
  const rr = await M.RoundResult.findById(req.params.id);
  if (rr.locked) throw new HttpError(423, 'Results are locked.');
  rr.shortlistStatus = req.body.shortlistStatus;
  rr.result = req.body.shortlistStatus === 'Selected' ? 'Qualified' : (req.body.shortlistStatus === 'On Hold' ? 'On Hold' : (rr.result === 'Qualified' ? 'Not Qualified' : rr.result));
  await rr.save();
  if (rr.published) {
    const round = await M.Round.findById(rr.round);
    const next = await M.Round.findOne({ drive: round.drive, number: round.number + 1 });
    if (next) {
      if (rr.result === 'Qualified') await M.Round.updateOne({ _id: next._id }, { $addToSet: { candidates: rr.student } });
      else await M.Round.updateOne({ _id: next._id }, { $pull: { candidates: rr.student } });
    }
  }
  await audit(req, { action: 'Shortlist change', module: 'results', entity: 'results', entityId: rr._id, reason: req.body.reason });
  res.json(rr);
}));

// ---------- Selection & offers ----------
r.post('/drives/:id/selections/finalize', P('selection', 'publish'), ah(async (req, res) => res.json({ finalized: await W.finalizeSelections(req, req.params.id, req.body.ids) })));
r.post('/selections/:id/offer', P('offers', 'create'), ah(async (req, res) => res.json(await W.createOfferFromSelection(req, req.params.id, req.body))));
r.post('/drives/:id/offers/bulk', P('offers', 'create'), ah(async (req, res) => {
  const sels = await M.Selection.find({ drive: req.params.id, status: 'Selected', finalized: true });
  const out = [];
  for (const s of sels) out.push(await W.createOfferFromSelection(req, s._id));
  res.json({ created: out.length });
}));
r.post('/offers/:id/release', P('offers', 'publish'), ah(async (req, res) => res.json(await W.releaseOffer(req, req.params.id))));
r.post('/offers/:id/respond', P('offers', 'edit'), ah(async (req, res) => res.json(await W.respondOffer(req, req.params.id, req.body))));
r.post('/offers/:id/joining', P('offers', 'edit'), ah(async (req, res) => res.json(await W.updateJoining(req, req.params.id, req.body))));
r.post('/offers/:id/revoke', P('offers', 'edit'), ah(async (req, res) => res.json(await W.revokeOffer(req, req.params.id, req.body.reason))));
r.post('/placements/:id/verify', P('placements', 'edit'), ah(async (req, res) => {
  const p = await M.Placement.findByIdAndUpdate(req.params.id, { verified: true, verifiedBy: req.user._id }, { returnDocument: 'after' });
  await W.refreshStudentStatus(p.student);
  await audit(req, { action: 'Verify placement', module: 'placements', entity: 'placements', entityId: p._id });
  res.json(p);
}));
r.post('/placements/manual', P('placements', 'create'), ah(async (req, res) => {
  const settings = await getSettings();
  const data = { ...req.body };
  if (data.placementType === 'Off-campus' && settings.offerRules?.proofRequired && !data.proof) throw new HttpError(400, 'Upload proof (offer letter) for off-campus placements.');
  const s = await M.Student.findById(data.student).lean();
  const p = await M.Placement.create({ ...data, placementId: await nextCode('PLC'), department: s?.department, batch: s?.batch });
  await W.refreshStudentStatus(p.student);
  await audit(req, { action: 'Add placement', module: 'placements', entity: 'placements', entityId: p._id, updated: p });
  res.json(p);
}));

// ---------- Notifications ----------
r.post('/notifications/preview', P('notifications'), ah(async (req, res) => res.json({ count: (await notify.resolveRecipients(req.body)).length })));
r.post('/notifications/send', P('notifications', 'create'), ah(async (req, res) => {
  const b = req.body;
  const students = await notify.resolveRecipients({ group: b.recipientGroup, drive: b.drive, round: b.round, departments: b.departments, batches: b.batches, students: b.students });
  if (!students.length) throw new HttpError(400, 'No students match these recipients.');
  if (!b.channels?.length) throw new HttpError(400, 'Choose at least one channel.');
  const n = await notify.send({ req, ...b, students, scheduledAt: b.sendNow === false ? b.scheduledAt : undefined });
  await audit(req, { action: 'Send notification', module: 'notifications', entity: 'notifications', entityId: n._id, reason: `${students.length} recipients` });
  res.json(n);
}));
r.post('/notifications/:id/retry', P('notifications', 'edit'), ah(async (req, res) => res.json({ retried: await notify.retryFailed(req.params.id) })));

// ---------- Students: import, logins ----------
const STUDENT_COLUMNS = [
  'Roll Number', 'Registration Number', 'First Name', 'Middle Name', 'Last Name', 'DOB (YYYY-MM-DD)', 'Gender',
  'College Email', 'Personal Email', 'Mobile', 'Batch Code', 'Section', 'Current Semester', 'CGPA', '10th %',
  '10th Board', '12th %', '12th Board', 'Diploma %', 'UG %', 'Active Backlogs', 'Total Backlogs', 'Attendance %',
  'City', 'State', 'Father Name', 'Aadhar Card No.', 'PAN Card No.', 'Alternate Mobile', 'Present Address',
  'Permanent Address', '10th CGPA', '10th Pass-out Year', 'Intermediate CGPA', 'Intermediate Pass-out year',
  'Diploma Board', 'Diploma Pass-out Year', 'EAMCET/ECET Rank',
];
r.get('/import/students/template', P('students'), ah(async (req, res) => templateSheet(res, 'students', STUDENT_COLUMNS, [
  '21CS001', 'REG2021001', 'Asha', '', 'Rao', '2003-05-14', 'Female', 'asha.rao@college.edu', 'asha@gmail.com',
  '9876543210', 'CSE-2025', 'A', 8, 8.4, 92, 'CBSE', 88, 'State Board', '', '', 0, 0, 86, 'Bengaluru',
  'Karnataka', 'Ramesh Rao', '', '', '', 'Present address', 'Permanent address', 9.2, 2019, 8.8, 2021, '', '', '',
])));
r.post('/import/students', P('students', 'create'), upload.single('file'), ah(async (req, res) => {
  const rows = await readSheet(req.file.path);
  const batches = Object.fromEntries((await M.Batch.find().lean()).map((b) => [String(b.code).toUpperCase(), b]));
  const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));
  const errors = []; const ready = [];
  const seen = new Set();
  for (const x of rows) {
    const roll = String(x['Roll Number'] || '').trim();
    const b = batches[String(x['Batch Code'] || '').trim().toUpperCase()];
    const problems = [];
    if (!roll) problems.push('Roll Number is missing');
    if (seen.has(roll)) problems.push('Duplicate roll number in file');
    if (!x['First Name']) problems.push('First Name is missing');
    if (!b) problems.push(`Unknown Batch Code "${x['Batch Code'] || ''}"`);
    if (x.Mobile && !/^\d{10}$/.test(String(x.Mobile).trim())) problems.push('Mobile must be 10 digits');
    if (x['Alternate Mobile'] && !/^\d{10}$/.test(String(x['Alternate Mobile']).trim())) problems.push('Alternate Mobile must be 10 digits');
    if (x['Aadhar Card No.'] && !/^\d{12}$/.test(String(x['Aadhar Card No.']).trim())) problems.push('Aadhar Card No. must be 12 digits');
    if (x['PAN Card No.'] && !/^[A-Z]{5}\d{4}[A-Z]$/i.test(String(x['PAN Card No.']).trim())) problems.push('PAN Card No. must be in the format ABCDE1234F');
    if (x.CGPA !== undefined && (num(x.CGPA) < 0 || num(x.CGPA) > 10)) problems.push('CGPA must be 0–10');
    seen.add(roll);
    if (problems.length) { errors.push({ row: x.__row, roll, reason: problems.join('; ') }); continue; }
    ready.push({
      rollNumber: roll, registrationNumber: x['Registration Number'], firstName: x['First Name'], middleName: x['Middle Name'], lastName: x['Last Name'],
      fatherName: x['Father Name'], aadhaarNumber: x['Aadhar Card No.'] ? String(x['Aadhar Card No.']).trim() : undefined,
      panNumber: x['PAN Card No.'] ? String(x['PAN Card No.']).trim().toUpperCase() : undefined,
      dob: x['DOB (YYYY-MM-DD)'] ? new Date(x['DOB (YYYY-MM-DD)']) : undefined, gender: x.Gender, collegeEmail: x['College Email'], personalEmail: x['Personal Email'],
      mobile: x.Mobile ? String(x.Mobile) : undefined, alternateMobile: x['Alternate Mobile'] ? String(x['Alternate Mobile']) : undefined,
      address: x['Present Address'], presentAddress: x['Present Address'], permanentAddress: x['Permanent Address'],
      batch: b._id, program: b.program, department: b.department, degree: b.degree, graduationYear: b.graduationYear, admissionYear: b.admissionYear,
      section: x.Section, currentSemester: num(x['Current Semester']), cgpa: num(x.CGPA),
      tenth: { percentage: num(x['10th %']), cgpa: num(x['10th CGPA']), passingYear: num(x['10th Pass-out Year']), board: x['10th Board'] },
      twelfth: { percentage: num(x['12th %']), cgpa: num(x['Intermediate CGPA']), passingYear: num(x['Intermediate Pass-out year']), board: x['12th Board'] },
      diploma: { percentage: num(x['Diploma %']), passingYear: num(x['Diploma Pass-out Year']), board: x['Diploma Board'] },
      ug: x['UG %'] ? { percentage: num(x['UG %']) } : undefined, eamcetEcetRank: x['EAMCET/ECET Rank'] ? String(x['EAMCET/ECET Rank']) : undefined,
      activeBacklogs: num(x['Active Backlogs']) || 0, totalBacklogs: num(x['Total Backlogs']) || 0, attendancePercentage: num(x['Attendance %']), city: x.City, state: x.State,
    });
  }
  fs.unlink(req.file.path, () => {});
  const existing = new Set((await M.Student.find({ rollNumber: { $in: ready.map((x) => x.rollNumber) } }).select('rollNumber').lean()).map((s) => s.rollNumber));
  if (req.body.dryRun === 'true') return res.json({ total: rows.length, valid: ready.length, newStudents: ready.filter((x) => !existing.has(x.rollNumber)).length, updates: ready.filter((x) => existing.has(x.rollNumber)).length, errors, preview: ready.slice(0, 10) });
  let created = 0; let updated = 0;
  for (const data of ready) {
    if (existing.has(data.rollNumber)) { await M.Student.updateOne({ rollNumber: data.rollNumber }, data); updated += 1; } else {
      const s = await M.Student.create({ ...data, studentId: await nextCode('STU', false) });
      await ensureStudentLogin(s); created += 1;
    }
  }
  await audit(req, { action: 'Import students', module: 'students', entity: 'students', reason: `${created} created, ${updated} updated, ${errors.length} rejected` });
  res.json({ created, updated, errors });
}));
r.post('/students/:id/reset-login', P('students', 'edit'), ah(async (req, res) => {
  const s = await M.Student.findById(req.params.id);
  const user = await ensureStudentLogin(s);
  const pwd = await resetPassword(user._id);
  await audit(req, { action: 'Reset student login', module: 'students', entity: 'students', entityId: s._id });
  res.json({ username: user.username, temporaryPassword: pwd });
}));

// Companies & rooms import (simple column match)
const COMPANY_COLUMNS = ['Company Name', 'Industry', 'Company Type', 'Website', 'HR Name', 'HR Email', 'HR Mobile', 'City', 'State'];
r.get('/import/companies/template', P('companies'), ah(async (req, res) => templateSheet(res, 'companies', COMPANY_COLUMNS, ['Acme Tech', 'IT Services', 'MNC', 'https://acme.example', 'Priya Nair', 'hr@acme.example', '9876500000', 'Bengaluru', 'Karnataka'])));
r.post('/import/companies', P('companies', 'create'), upload.single('file'), ah(async (req, res) => {
  const rows = await readSheet(req.file.path);
  fs.unlink(req.file.path, () => {});
  let created = 0; const errors = [];
  for (const x of rows) {
    if (!x['Company Name'] || !x['HR Email']) { errors.push({ row: x.__row, reason: 'Company Name and HR Email are required' }); continue; }
    try {
      await M.Company.create({ name: x['Company Name'], code: await nextCode('CMP', false), industry: x.Industry || 'Other', companyType: x['Company Type'] || 'Private', website: x.Website, hr: { name: x['HR Name'] || 'HR', email: x['HR Email'], mobile: String(x['HR Mobile'] || '-') }, address: { city: x.City, state: x.State } });
      created += 1;
    } catch (e) { errors.push({ row: x.__row, reason: e.message }); }
  }
  await audit(req, { action: 'Import companies', module: 'companies', entity: 'companies', reason: `${created} created` });
  res.json({ created, errors });
}));

r.get('/companies/:id/history', P('companies'), ah(async (req, res) => {
  const drives = await M.Drive.find({ company: req.params.id }).sort('-schedule.driveDate').lean();
  const ids = drives.map((d) => d._id);
  const [selections, offers] = await Promise.all([
    M.Selection.find({ drive: { $in: ids } }).populate({ path: 'student', populate: 'department' }).lean({ virtuals: true }),
    M.Offer.find({ company: req.params.id }).populate({ path: 'student', populate: 'department' }).lean({ virtuals: true }),
  ]);
  res.json({ drives, selections, offers });
}));

module.exports = r;
