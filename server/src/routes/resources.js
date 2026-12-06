const express = require('express');
const M = require('../models');
const { ah, HttpError } = require('../utils/http');
const { requirePermission, deptScope, can } = require('../middleware/auth');
const { audit, nextCode, getSettings } = require('../services/core');
const { sendTable } = require('../utils/table');

/**
 * One registry drives every list / view / create / edit / delete / export
 * for the TPO portal (full) and the Admin portal (GET only, scoped).
 */
const R = {
  'academic-years': { model: M.AcademicYear, module: 'academics', search: ['name', 'code'], populate: 'eligibleDepartments eligiblePrograms placementBatch' },
  departments: { model: M.Department, module: 'academics', search: ['name', 'code', 'shortName'], dept: '_id', populate: 'hod coordinator' },
  programs: { model: M.Program, module: 'academics', search: ['name', 'code'], dept: 'department', populate: 'department' },
  batches: { model: M.Batch, module: 'academics', search: ['name', 'code'], dept: 'department', populate: 'program department academicYear' },
  students: { model: M.Student, module: 'students', search: ['firstName', 'lastName', 'rollNumber', 'studentId', 'collegeEmail', 'mobile'], dept: 'department', populate: [{ path: 'department' }, { path: 'program' }, { path: 'batch', populate: 'academicYear' }], adminHide: ['aadhaarNumber', 'panNumber'], code: ['studentId', 'STU', false] },
  companies: { model: M.Company, module: 'companies', search: ['name', 'code', 'industry', 'hr.name'], code: ['code', 'CMP', false], adminHide: ['internal.notes'] },
  drives: { model: M.Drive, module: 'drives', search: ['name', 'code', 'jobRole'], populate: 'company academicYear graduationBatches', code: ['code', 'DRV'] },
  jds: { model: M.JobDescription, module: 'drives', search: ['title', 'jobRole', 'jdId'], populate: 'company drive', code: ['jdId', 'JD'] },
  'eligibility-rules': { model: M.EligibilityRule, module: 'eligibility', search: ['name'] },
  'eligible-students': { model: M.EligibleStudent, module: 'eligibility', dept: 'department', populate: { path: 'student', populate: 'department program batch' } },
  rooms: { model: M.Room, module: 'rooms', search: ['roomNumber', 'name', 'building'] },
  allocations: { model: M.RoomAllocation, module: 'rooms', populate: 'room drive round seats.student' },
  registrations: { model: M.Registration, module: 'registration', dept: 'department', populate: [{ path: 'student', populate: 'department batch' }, { path: 'drive', populate: 'company' }], code: ['regId', 'REG'] },
  attendance: { model: M.Attendance, module: 'attendance', dept: 'department', populate: 'student drive round markedBy' },
  corrections: { model: M.AttendanceCorrection, module: 'attendance', dept: 'department', populate: 'student drive round attendance' },
  rounds: { model: M.Round, module: 'rounds', search: ['name', 'code'], populate: 'drive' },
  results: { model: M.RoundResult, module: 'results', dept: 'department', populate: [{ path: 'student', populate: 'department' }, 'round', { path: 'drive', populate: 'company' }], adminFilter: { published: true } },
  selections: { model: M.Selection, module: 'selection', dept: 'department', populate: [{ path: 'student', populate: 'department batch' }, 'company', 'drive', 'finalRound'] },
  offers: { model: M.Offer, module: 'offers', dept: 'department', populate: [{ path: 'student', populate: 'department' }, 'company', 'drive'], code: ['offerId', 'OFR'] },
  placements: { model: M.Placement, module: 'placements', dept: 'department', populate: [{ path: 'student', populate: 'department' }, 'company', 'drive', 'batch', 'academicYear'], code: ['placementId', 'PLC'] },
  notifications: { model: M.Notification, module: 'notifications', search: ['title', 'notificationId'], populate: 'company drive round', adminHide: ['recipientIds'] },
  deliveries: { model: M.NotificationDelivery, module: 'notifications', dept: 'department', populate: 'student notification' },
  audit: { model: M.AuditLog, module: 'audit', search: ['userName', 'action', 'module', 'entity'], tpoOnly: true, readOnly: true },
};

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Turns query params into a Mongo filter. ?f={"status":"Active","department":["id1","id2"],"createdAt":{"from":"..","to":".."}}
function buildFilter(def, q, user) {
  const filter = {};
  if (q.f) {
    let f;
    try { f = JSON.parse(q.f); } catch { throw new HttpError(400, 'Invalid filter.'); }
    for (const [k, v] of Object.entries(f)) {
      if (v === '' || v == null || (Array.isArray(v) && !v.length)) continue;
      if (k.startsWith('$')) continue; // no operator injection
      if (Array.isArray(v)) filter[k] = { $in: v };
      else if (typeof v === 'object' && ('from' in v || 'to' in v || 'min' in v || 'max' in v)) {
        const r = {};
        if (v.from) r.$gte = new Date(v.from);
        if (v.to) r.$lte = new Date(v.to);
        if (v.min != null && v.min !== '') r.$gte = Number(v.min);
        if (v.max != null && v.max !== '') r.$lte = Number(v.max);
        if (Object.keys(r).length) filter[k] = r;
      } else if (typeof v === 'object') continue;
      else filter[k] = v;
    }
  }
  if (q.search && def.search) {
    const rx = new RegExp(esc(q.search), 'i');
    filter.$or = def.search.map((p) => ({ [p]: rx }));
  }
  if (def.dept) Object.assign(filter, deptScope(user, def.dept));
  if (user.portal === 'admin' && def.adminFilter) Object.assign(filter, def.adminFilter);
  return filter;
}

function hideFields(def, user, doc) {
  if (user.portal !== 'admin' || !def.adminHide || !doc) return doc;
  for (const path of def.adminHide) {
    const parts = path.split('.');
    let o = doc;
    for (let i = 0; i < parts.length - 1 && o; i++) o = o[parts[i]];
    if (o) delete o[parts.at(-1)];
  }
  return doc;
}

const router = express.Router();

router.param('res', (req, res, next, name) => {
  const def = R[name];
  if (!def) return next(new HttpError(404, 'Unknown resource.'));
  if (def.tpoOnly && req.user.portal !== 'tpo') return next(new HttpError(403, 'You do not have access to this area.'));
  req.def = def;
  next();
});

const perm = (action) => (req, res, next) => requirePermission(req.def.module, action)(req, res, next);

async function list(req) {
  const def = req.def;
  const filter = buildFilter(def, req.query, req.user);
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(5000, Math.max(1, Number(req.query.pageSize || 20)));
  const sort = req.query.sort || '-createdAt';
  let query = def.model.find(filter).sort(sort);
  if (req.query.all !== '1') query = query.skip((page - 1) * pageSize).limit(pageSize);
  if (def.populate) query = query.populate(def.populate);
  const [items, total] = await Promise.all([query.lean({ virtuals: true }), def.model.countDocuments(filter)]);
  return { items: items.map((d) => hideFields(def, req.user, d)), total, page, pageSize };
}

router.get('/:res', perm('view'), ah(async (req, res) => res.json(await list(req))));

router.get('/:res/export', perm('view'), ah(async (req, res) => {
  req.query.all = '1';
  const { items } = await list(req);
  const columns = req.params.res === 'students' ? [
    { key: 'name', title: 'Student Name' },
    { key: 'rollNumber', title: 'Roll No.' },
    { key: 'department.code', title: 'Branch' },
    { key: 'batch.academicYear.name', title: 'Academic Year' },
    { key: 'personalEmail', title: 'Personal mail_id' },
    { key: 'collegeEmail', title: 'Domain mail_id (College Mail_id)' },
    { key: 'gender', title: 'Gender' },
    { key: 'dob', title: 'Date of Birth' },
    { key: 'mobile', title: 'Mobile No.' },
    { key: 'alternateMobile', title: 'Alternate Mobile No.' },
    { key: 'fatherName', title: 'Father Name' },
    { key: 'aadhaarNumber', title: 'Aadhar Card No.' },
    { key: 'panNumber', title: 'PAN Card No.' },
    { key: 'presentAddress', title: 'Present Address' },
    { key: 'permanentAddress', title: 'Permanent Address' },
    { key: 'tenth.board', title: '10th Board' },
    { key: 'tenth.cgpa', title: '10th C.G.P.A.' },
    { key: 'tenth.percentage', title: '10th Percentage' },
    { key: 'tenth.passingYear', title: '10th Pass-out Year' },
    { key: 'twelfth.board', title: 'Intermediate Board' },
    { key: 'diploma.board', title: 'Diploma Board' },
    { key: 'twelfth.cgpa', title: 'Intermediate C.G.P.A.' },
    { key: 'diploma.percentage', title: 'Diploma Percentage' },
    { key: 'twelfth.percentage', title: 'Intermediate Percentage' },
    { key: 'twelfth.passingYear', title: 'Intermediate Pass-out year' },
    { key: 'diploma.passingYear', title: 'Diploma Pass-out Year' },
    { key: 'eamcetEcetRank', title: 'EAMCET/ECET Rank' },
    { key: 'activeBacklogs', title: 'Current Total No. Of Backlogs' },
    { key: 'cgpa', title: 'Current B.Tech C.G.P.A.' },
  ] : JSON.parse(req.query.columns || '[]');
  const exportItems = req.params.res === 'students' ? items.map((student) => ({
    ...student,
    presentAddress: student.presentAddress || student.address,
  })) : items;
  const settings = await getSettings();
  await audit(req, { action: 'Export', module: req.def.module, entity: req.params.res, reason: `${items.length} rows as ${req.query.format || 'xlsx'}` });
  await sendTable(res, { title: req.query.title || req.params.res, columns, rows: exportItems, format: req.query.format, college: settings.general?.collegeName });
}));

router.get('/:res/:id', perm('view'), ah(async (req, res) => {
  const def = req.def;
  const filter = { _id: req.params.id, ...(def.dept ? deptScope(req.user, def.dept) : {}), ...(req.user.portal === 'admin' && def.adminFilter ? def.adminFilter : {}) };
  let q = def.model.findOne(filter);
  if (def.populate) q = q.populate(def.populate);
  const doc = await q.lean({ virtuals: true });
  if (!doc) throw new HttpError(404, 'Record not found or outside your scope.');
  res.json(hideFields(def, req.user, doc));
}));

// ---- Writes: TPO only (admin is blocked globally by enforceAdminReadOnly) ----
const tpoOnly = (req, res, next) => (req.user.portal === 'tpo' ? next() : next(new HttpError(403, 'Only the TPO Office can change data.')));
const notReadOnly = (req, res, next) => (req.def.readOnly ? next(new HttpError(405, 'This record cannot be changed.')) : next());

async function beforeSave(name, data, existing) {
  // Department auto-fill so scoped views work
  if (name === 'batches' && data.program) {
    const p = await M.Program.findById(data.program).lean();
    if (p) { data.department = p.department; data.degree = data.degree || p.degreeType; }
  }
  if (name === 'students' && data.batch) {
    const b = await M.Batch.findById(data.batch).lean();
    if (b) { data.program = data.program || b.program; data.department = data.department || b.department; data.graduationYear = data.graduationYear || b.graduationYear; data.admissionYear = data.admissionYear || b.admissionYear; data.degree = data.degree || b.degree; }
  }
  if (name === 'departments') {
    if (data.hod) { const u = await M.User.findById(data.hod).lean(); if (u) Object.assign(data, { hodName: u.fullName, hodEmployeeId: u.employeeId, hodEmail: u.email, hodMobile: u.mobile }); }
    if (data.coordinator) { const u = await M.User.findById(data.coordinator).lean(); if (u) Object.assign(data, { coordinatorName: u.fullName, coordinatorEmail: u.email }); }
  }
  if (['offers', 'placements', 'registrations', 'selections'].includes(name) && data.student && !data.department) {
    const s = await M.Student.findById(data.student).lean();
    if (s) { data.department = s.department; if (name === 'placements') data.batch = data.batch || s.batch; }
  }
  if (name === 'offers' && data.salary?.annualCtc && !data.salary.monthly && data.salary.fixed) data.salary.monthly = +(data.salary.fixed * 100000 / 12).toFixed(0);
  if (name === 'drives' && data.package?.fixed && !data.package.monthly) data.package.monthly = +(data.package.fixed * 100000 / 12).toFixed(0);
  return data;
}

router.post('/:res', tpoOnly, notReadOnly, perm('create'), ah(async (req, res) => {
  const def = req.def;
  const data = await beforeSave(req.params.res, { ...req.body });
  if (def.code && !data[def.code[0]]) data[def.code[0]] = await nextCode(def.code[1], def.code[2] !== false);
  if (req.params.res === 'drives') data.createdBy = req.user._id;
  const doc = await def.model.create(data);
  if (req.params.res === 'students') await require('../services/accounts').ensureStudentLogin(doc);
  await audit(req, { action: 'Create', module: def.module, entity: req.params.res, entityId: doc._id, updated: doc });
  res.status(201).json(doc);
}));

router.put('/:res/:id', tpoOnly, notReadOnly, perm('edit'), ah(async (req, res) => {
  const def = req.def;
  const before = await def.model.findById(req.params.id).lean();
  if (!before) throw new HttpError(404, 'Record not found.');
  if (before.locked) throw new HttpError(423, 'This record is locked. Reopen it before editing.');
  const data = await beforeSave(req.params.res, { ...req.body }, before);
  delete data._id; delete data.createdAt; delete data.updatedAt;
  const doc = await def.model.findByIdAndUpdate(req.params.id, data, { returnDocument: 'after', runValidators: true });
  await audit(req, { action: 'Update', module: def.module, entity: req.params.res, entityId: doc._id, previous: before, updated: doc, reason: req.body._reason });
  res.json(doc);
}));

router.delete('/:res/:id', tpoOnly, notReadOnly, perm('delete'), ah(async (req, res) => {
  const def = req.def;
  const doc = await def.model.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Record not found.');
  if (doc.locked) throw new HttpError(423, 'This record is locked and cannot be deleted.');
  await guardDelete(req.params.res, doc);
  await doc.deleteOne();
  await audit(req, { action: 'Delete', module: def.module, entity: req.params.res, entityId: doc._id, previous: doc, reason: req.query.reason });
  res.json({ ok: true });
}));

// Prevents deleting records that other records depend on
async function guardDelete(name, doc) {
  const checks = {
    companies: () => M.Drive.countDocuments({ company: doc._id }),
    departments: () => M.Student.countDocuments({ department: doc._id }),
    programs: () => M.Student.countDocuments({ program: doc._id }),
    batches: () => M.Student.countDocuments({ batch: doc._id }),
    students: () => M.Registration.countDocuments({ student: doc._id }),
    drives: () => M.Registration.countDocuments({ drive: doc._id }),
    rounds: () => M.RoundResult.countDocuments({ round: doc._id, published: true }),
    rooms: () => M.RoomAllocation.countDocuments({ room: doc._id }),
  };
  if (checks[name] && (await checks[name]()) > 0) {
    throw new HttpError(409, 'This record is in use by other records. Archive or deactivate it instead.');
  }
}

module.exports = { router, R, can };
