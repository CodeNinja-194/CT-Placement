// Dashboards, analytics and reports — shared by TPO (full) and Admin (scoped, read-only)
const express = require('express');
const M = require('../models');
const { ah, HttpError } = require('../utils/http');
const { requirePermission: P, deptScope } = require('../middleware/auth');
const stats = require('../services/stats');
const reports = require('../services/reports');
const { sendTable } = require('../utils/table');
const { audit, getSettings } = require('../services/core');

const r = express.Router();

const filtersOf = (q) => {
  const keys = ['academicYear', 'graduationYear', 'department', 'program', 'batch', 'company', 'driveType', 'placementType', 'driveStatus', 'placementStatus', 'drive', 'jobRole', 'minCtc', 'maxCtc', 'offerStatus', 'joiningStatus'];
  return Object.fromEntries(keys.filter((k) => q[k]).map((k) => [k, q[k]]));
};
const scopeOf = (user) => {
  const s = deptScope(user);
  return s.department !== undefined ? { department: s.department || '000000000000000000000000' } : {};
};

r.get('/dashboard', P('dashboard'), ah(async (req, res) => res.json(await stats.dashboard(filtersOf(req.query), scopeOf(req.user)))));

r.get('/departments', P('reports'), ah(async (req, res) => {
  const ds = await stats.dataset(filtersOf(req.query), scopeOf(req.user));
  res.json({ kpis: stats.kpis(ds), rows: stats.departmentTable(ds), charts: stats.charts(ds, stats.kpis(ds)) });
}));

r.get('/departments/:id', P('reports'), ah(async (req, res) => {
  const scope = scopeOf(req.user);
  if (scope.department && String(scope.department) !== req.params.id) throw new HttpError(403, 'You can only view your own department.');
  const ds = await stats.dataset({ ...filtersOf(req.query), department: req.params.id });
  const k = stats.kpis(ds);
  const placedIds = new Set(ds.placements.map((p) => String(p.student)));
  res.json({
    kpis: k, charts: stats.charts(ds, k), companies: stats.companyTable(ds).filter((c) => c.finalSelected > 0),
    placed: ds.placements.map((p) => ({ ...p, studentInfo: ds.students.find((s) => String(s._id) === String(p.student)) })),
    unplaced: ds.students.filter((s) => s.placementEligible !== false && !placedIds.has(String(s._id))),
    offerAcceptance: stats.charts(ds, k).offersStatus,
  });
}));

r.get('/companies', P('reports'), ah(async (req, res) => {
  const ds = await stats.dataset(filtersOf(req.query), scopeOf(req.user));
  res.json({ rows: stats.companyTable(ds) });
}));

r.get('/companies/:id', P('reports'), ah(async (req, res) => {
  const ds = await stats.dataset({ ...filtersOf(req.query), company: req.params.id }, scopeOf(req.user));
  const company = await M.Company.findById(req.params.id).select(req.user.portal === 'admin' ? '-internal.notes' : '').lean();
  const k = stats.kpis(ds);
  res.json({
    company, kpis: k, summary: stats.companyTable(ds)[0] || null,
    drives: ds.drives.map((d) => ({ _id: d._id, code: d.code, role: d.jobRole, date: d.schedule?.driveDate, ctc: d.package?.annualCtc, status: d.status, selected: ds.selections.filter((s) => String(s.drive) === String(d._id) && s.status === 'Selected').length })),
    departments: stats.departmentTable(ds).filter((d) => d.finalSelected > 0 || d.uniquePlaced > 0),
    students: ds.selections.filter((s) => s.status === 'Selected').map((s) => ({ ...s, studentInfo: ds.students.find((x) => String(x._id) === String(s.student)) })),
    offers: ds.offers.map((o) => ({ ...o, studentInfo: ds.students.find((x) => String(x._id) === String(o.student)) })),
    packages: stats.charts(ds, k).packageDistribution,
  });
}));

r.get('/schedule', P('drives'), ah(async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 7 * 864e5);
  const to = req.query.to ? new Date(req.query.to) : new Date(Date.now() + 60 * 864e5);
  const rounds = await M.Round.find({ date: { $gte: from, $lte: to } }).populate({ path: 'drive', populate: 'company schedule.coordinator' }).lean();
  const drives = await M.Drive.find({ 'schedule.driveDate': { $gte: from, $lte: to }, status: { $nin: ['Draft', 'Cancelled'] } }).populate('company').populate('schedule.coordinator', 'fullName').lean();
  const allocs = await M.RoomAllocation.find({ date: { $gte: from, $lte: to } }).populate('room').lean();
  const scope = scopeOf(req.user);
  let deptStudents = null;
  if (scope.department) deptStudents = new Set((await M.Student.find({ department: scope.department }).select('_id').lean()).map((s) => String(s._id)));
  const roomFor = (driveId, roundId) => allocs.filter((a) => String(a.drive) === String(driveId) && String(a.round || '') === String(roundId || '')).map((a) => a.room?.roomNumber).join(', ');
  const events = [
    ...drives.map((d) => ({ type: 'Drive', _id: d._id, drive: d._id, company: d.company?.name, role: d.jobRole, title: `${d.company?.name} – ${d.jobRole}`, date: d.schedule.driveDate, start: d.schedule.startTime || d.schedule.reportingTime, end: d.schedule.endTime, venue: d.schedule.venue, room: roomFor(d._id, null), coordinator: d.schedule.coordinator?.fullName, status: d.status })),
    ...rounds.filter((x) => x.drive).map((x) => ({ type: 'Round', _id: x._id, drive: x.drive._id, company: x.drive.company?.name, role: x.drive.jobRole, title: `${x.drive.company?.name} – ${x.name}`, round: x.name, date: x.date, start: x.startTime, end: x.endTime, venue: x.venue, room: roomFor(x.drive._id, x._id), candidates: deptStudents ? x.candidates.filter((c) => deptStudents.has(String(c))).length : x.candidates.length, status: x.status })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
  res.json(events);
}));

r.get('/reports', P('reports'), ah(async (req, res) => res.json(reports.list())));
r.get('/reports/:key', P('reports'), ah(async (req, res) => {
  const out = await reports.runReport(req.params.key, filtersOf(req.query), scopeOf(req.user));
  if (!out) throw new HttpError(404, 'Report not found.');
  if (req.query.format) {
    const settings = await getSettings();
    await audit(req, { action: 'Download report', module: 'reports', entity: 'reports', entityId: req.params.key, reason: req.query.format });
    return sendTable(res, { title: out.title, columns: out.columns, rows: out.rows, format: req.query.format, college: settings.general?.collegeName });
  }
  res.json(out);
}));

// Student 360° view for TPO and admin (scoped)
r.get('/students/:id/360', P('students'), ah(async (req, res) => {
  const scope = deptScope(req.user);
  const student = await M.Student.findOne({ _id: req.params.id, ...scope }).populate('department program batch').lean({ virtuals: true });
  if (!student) throw new HttpError(404, 'Student not found or outside your scope.');
  if (req.user.portal === 'admin') {
    delete student.aadhaarNumber;
    delete student.panNumber;
  }
  const resultFilter = { student: student._id, ...(req.user.portal === 'admin' ? { published: true } : {}) };
  const [registrations, attendance, results, offers, placements, resumes, eligible] = await Promise.all([
    M.Registration.find({ student: student._id }).populate({ path: 'drive', populate: 'company' }).sort('-createdAt').lean(),
    M.Attendance.find({ student: student._id }).populate({ path: 'drive', populate: 'company' }).populate('round').sort('-createdAt').lean(),
    M.RoundResult.find(resultFilter).populate({ path: 'drive', populate: 'company' }).populate('round').sort('-createdAt').lean(),
    M.Offer.find({ student: student._id }).populate('company').sort('-createdAt').lean(),
    M.Placement.find({ student: student._id }).populate('company').lean(),
    M.Resume.find({ student: student._id }).sort('-createdAt').lean(),
    M.EligibleStudent.find({ student: student._id }).populate({ path: 'drive', populate: 'company' }).lean(),
  ]);
  res.json({ student, registrations, attendance, results, offers, placements, resumes, eligible });
}));

module.exports = r;
