const { Student, Offer, Resume, EligibleStudent, Drive } = require('../models');
const { getSettings } = require('./core');

const ids = (arr) => (arr || []).map(String);
const has = (arr) => Array.isArray(arr) && arr.length > 0;

/**
 * Checks one student against a criteria object.
 * Returns { eligible, reasons[] } — reasons are plain-language, shown to TPO and students.
 */
function evaluate(student, c = {}, ctx = {}) {
  const checks = [];
  const add = (ok, reason) => checks.push({ ok, reason });

  // Hard filters (always AND): who the drive is for
  const hard = [];
  const addHard = (ok, reason) => hard.push({ ok, reason });
  if (has(c.departments)) addHard(ids(c.departments).includes(String(student.department?._id || student.department)), 'Department not eligible for this drive');
  if (has(c.programs)) addHard(ids(c.programs).includes(String(student.program?._id || student.program)), 'Program not eligible for this drive');
  if (has(c.batches)) addHard(ids(c.batches).includes(String(student.batch?._id || student.batch)), 'Batch not eligible for this drive');
  if (has(c.degrees)) addHard(c.degrees.includes(student.degree), 'Degree not eligible for this drive');
  if (has(c.graduationYears)) addHard(c.graduationYears.map(Number).includes(Number(student.graduationYear)), 'Graduation year not eligible');
  if (has(c.sections)) addHard(c.sections.includes(student.section), 'Section not eligible');
  if (c.requireActiveAccount !== false) addHard(student.status === 'Active', 'Student account is inactive');
  if (student.placementEligible === false) addHard(false, 'Marked not eligible for placements by TPO');

  // Marks / backlog / other rules (combined with AND or OR)
  const cg = Number(student.cgpa ?? 0);
  if (c.minCgpa != null && c.minCgpa !== '') {
    const min = Number(c.minCgpa);
    const op = c.cgpaOperator || '>=';
    const ok = op === '>=' ? cg >= min : op === '=' ? cg === min : cg <= min;
    add(ok, `CGPA ${cg} does not meet the required ${op} ${min}`);
  }
  if (c.maxCgpa != null && c.maxCgpa !== '') add(cg <= Number(c.maxCgpa), `CGPA ${cg} is above the maximum ${c.maxCgpa}`);
  const pct = (e) => Number(e?.percentage ?? 0);
  if (c.min10) add(pct(student.tenth) >= c.min10, `10th ${pct(student.tenth)}% is below the required ${c.min10}%`);
  if (c.min12) {
    // Diploma holders may qualify via diploma marks if 12th is absent
    const twelve = student.twelfth?.percentage != null ? pct(student.twelfth) : pct(student.diploma);
    add(twelve >= c.min12, `12th/Diploma ${twelve}% is below the required ${c.min12}%`);
  }
  if (c.minDiploma && student.diploma?.percentage != null) add(pct(student.diploma) >= c.minDiploma, `Diploma ${pct(student.diploma)}% is below ${c.minDiploma}%`);
  if (c.minUG && student.ug?.percentage != null) add(pct(student.ug) >= c.minUG, `UG ${pct(student.ug)}% is below ${c.minUG}%`);
  if (c.minPG && student.pg?.percentage != null) add(pct(student.pg) >= c.minPG, `PG ${pct(student.pg)}% is below ${c.minPG}%`);

  const active = Number(student.activeBacklogs || 0);
  const total = Number(student.totalBacklogs || 0);
  if (c.allowActiveBacklogs === false) add(active === 0, `Has ${active} active backlog(s); none allowed`);
  if (c.maxActiveBacklogs != null && c.maxActiveBacklogs !== '') add(active <= c.maxActiveBacklogs, `Active backlogs ${active} exceed the limit of ${c.maxActiveBacklogs}`);
  if (c.maxTotalBacklogs != null && c.maxTotalBacklogs !== '') add(total <= c.maxTotalBacklogs, `Total backlogs ${total} exceed the limit of ${c.maxTotalBacklogs}`);
  if (c.backlogHistoryAllowed === false) add(total === 0, 'Has a backlog history; not allowed for this drive');
  if (c.minAttendance) add(Number(student.attendancePercentage ?? 100) >= c.minAttendance, `Attendance ${student.attendancePercentage ?? 0}% is below ${c.minAttendance}%`);

  const offers = ctx.offersCount || 0;
  if (c.alreadyPlacedAllowed === false) add(student.placementStatus !== 'Placed', 'Already placed; this drive is for unplaced students');
  if (c.maxExistingOffers != null && c.maxExistingOffers !== '') add(offers <= c.maxExistingOffers, `Already holds ${offers} offer(s); limit is ${c.maxExistingOffers}`);
  if (has(c.requiredSkills)) {
    const sk = Object.values(student.skills || {}).flat().map((s) => String(s).toLowerCase());
    const missing = c.requiredSkills.filter((s) => !sk.includes(String(s).toLowerCase()));
    add(missing.length === 0, `Missing required skills: ${missing.join(', ')}`);
  }
  if (has(c.requiredCertifications)) {
    const certs = (student.certifications || []).map((x) => String(x.name).toLowerCase());
    const missing = c.requiredCertifications.filter((s) => !certs.some((x) => x.includes(String(s).toLowerCase())));
    add(missing.length === 0, `Missing certifications: ${missing.join(', ')}`);
  }
  if (c.resumeMandatory) add(!!ctx.hasResume, 'No resume uploaded');

  // Dream-company rule (Settings): placed students only for higher-paying drives
  const s = ctx.settings?.studentRules;
  if (s?.dreamRuleEnabled && student.placementStatus === 'Placed' && ctx.driveCtc && ctx.highestOffer) {
    const need = +(ctx.highestOffer * (s.dreamRuleMultiplier || 1.5)).toFixed(2);
    add(ctx.driveCtc >= need, `Dream-company rule: package must be at least ${need} LPA (you hold ${ctx.highestOffer} LPA)`);
  }

  const hardFail = hard.filter((h) => !h.ok).map((h) => h.reason);
  const soft = checks.filter((x) => !x.ok).map((x) => x.reason);
  let eligible;
  if (hardFail.length) eligible = false;
  else if (!checks.length) eligible = true;
  else eligible = (c.logic === 'OR') ? checks.some((x) => x.ok) : soft.length === 0;
  return { eligible, reasons: eligible ? [] : [...hardFail, ...soft] };
}

// Loads context needed for evaluation for many students at once.
async function contextFor(studentIds) {
  const [offers, resumes] = await Promise.all([
    Offer.find({ student: { $in: studentIds }, status: { $in: ['Released', 'Pending Response', 'Accepted', 'Joined'] } }).select('student salary.annualCtc').lean(),
    Resume.find({ student: { $in: studentIds }, status: 'Active' }).select('student').lean(),
  ]);
  const map = {};
  for (const id of studentIds) map[String(id)] = { offersCount: 0, highestOffer: 0, hasResume: false };
  for (const o of offers) {
    const m = map[String(o.student)]; if (!m) continue;
    m.offersCount += 1; m.highestOffer = Math.max(m.highestOffer, o.salary?.annualCtc || 0);
  }
  for (const r of resumes) { const m = map[String(r.student)]; if (m) m.hasResume = true; }
  return map;
}

// Preview: counts + breakdown of failure reasons (shown live in the builder)
async function preview(criteria, { driveCtc } = {}) {
  const settings = await getSettings();
  const base = { status: 'Active' };
  if (has(criteria.departments)) base.department = { $in: criteria.departments };
  const students = await Student.find(base).lean({ virtuals: true });
  const ctx = await contextFor(students.map((s) => s._id));
  const breakdown = {};
  const eligible = [];
  for (const s of students) {
    const r = evaluate(s, criteria, { ...ctx[String(s._id)], settings, driveCtc });
    if (r.eligible) eligible.push(s);
    else for (const reason of r.reasons) {
      const key = reason.replace(/[\d.]+/g, '#');
      breakdown[key] = (breakdown[key] || 0) + 1;
    }
  }
  const byDept = {};
  for (const s of eligible) byDept[String(s.department)] = (byDept[String(s.department)] || 0) + 1;
  return { total: students.length, eligibleCount: eligible.length, breakdown, byDepartment: byDept, eligible };
}

// Generates (or regenerates) the eligible list for a drive, keeping manual overrides.
// The drive's graduation batches limit eligibility unless the rule names its own batches
const criteriaFor = (drive) => {
  const c = { ...(drive.eligibility || {}) };
  if (!(c.batches || []).length && (drive.graduationBatches || []).length) c.batches = drive.graduationBatches.map((b) => b._id || b);
  return c;
};

async function generateForDrive(driveId) {
  const drive = await Drive.findById(driveId).lean();
  const result = await preview(criteriaFor(drive), { driveCtc: drive.package?.annualCtc });
  const overrides = await EligibleStudent.find({ drive: driveId, overridden: true }).lean();
  const overridden = new Set(overrides.map((o) => String(o.student)));
  await EligibleStudent.deleteMany({ drive: driveId, overridden: false });
  const docs = result.eligible
    .filter((s) => !overridden.has(String(s._id)))
    .map((s) => ({ drive: driveId, student: s._id, department: s.department, eligible: true }));
  if (docs.length) await EligibleStudent.insertMany(docs, { ordered: false });
  await Drive.updateOne({ _id: driveId }, { eligibilityGeneratedAt: new Date() });
  return { ...result, eligible: undefined, generated: docs.length, overrides: overrides.length };
}

// Single-student check used during registration (live, not the snapshot)
async function checkStudentForDrive(student, drive) {
  const settings = await getSettings();
  const ctx = (await contextFor([student._id]))[String(student._id)];
  const override = await EligibleStudent.findOne({ drive: drive._id, student: student._id, overridden: true }).lean();
  if (override) return { eligible: override.eligible, reasons: override.eligible ? [] : [override.override?.reason || 'Not eligible (TPO decision)'], overridden: true };
  return evaluate(student, criteriaFor(drive), { ...ctx, settings, driveCtc: drive.package?.annualCtc });
}

module.exports = { evaluate, preview, generateForDrive, checkStudentForDrive, contextFor, criteriaFor };
