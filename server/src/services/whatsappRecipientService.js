const { Student, EligibleStudent, Registration, Attendance, RoundResult, Selection, Offer } = require('../models');
const metaClient = require('./metaWhatsAppClient');

/**
 * Service to resolve, validate, and audit student recipients for WhatsApp messaging campaigns.
 * Reuses existing placement domain logic and adds strict consent and number validation.
 */

async function resolveStudents({
  group,
  drive,
  round,
  departments = [],
  batches = [],
  students = [],
  placementFilter,
}) {
  let ids = [];
  const baseQuery = { status: 'Active' };

  switch (group) {
    case 'All Students':
      ids = (await Student.find(baseQuery).select('_id').lean()).map((s) => s._id);
      break;

    case 'Eligible Students':
      if (drive) {
        ids = (await EligibleStudent.find({ drive, eligible: true }).select('student').lean()).map((r) => r.student);
      }
      break;

    case 'Registered Students':
      if (drive) {
        ids = (await Registration.find({ drive, status: { $in: ['Registered', 'Approved'] } }).select('student').lean()).map((r) => r.student);
      }
      break;

    case 'Appeared Students':
      if (drive) {
        ids = (await Attendance.find({ drive, ...(round ? { round } : {}), status: { $in: ['Present', 'Late'] } }).select('student').lean()).map((r) => r.student);
      }
      break;

    case 'Qualified Students':
      if (round) {
        ids = (await RoundResult.find({ round, result: 'Qualified' }).select('student').lean()).map((r) => r.student);
      }
      break;

    case 'Rejected Students':
      if (round) {
        ids = (await RoundResult.find({ round, result: { $in: ['Not Qualified', 'Absent'] } }).select('student').lean()).map((r) => r.student);
      }
      break;

    case 'Selected Students':
      if (drive) {
        ids = (await Selection.find({ drive, status: 'Selected' }).select('student').lean()).map((r) => r.student);
      }
      break;

    case 'Department':
      ids = (await Student.find({ ...baseQuery, department: { $in: departments } }).select('_id').lean()).map((s) => s._id);
      break;

    case 'Batch':
      ids = (await Student.find({ ...baseQuery, batch: { $in: batches } }).select('_id').lean()).map((s) => s._id);
      break;

    case 'Custom Student List':
      ids = students || [];
      break;

    default:
      ids = [];
  }

  // Department constraint if specified
  if (departments?.length && group !== 'Department') {
    const allowed = new Set(
      (await Student.find({ _id: { $in: ids }, department: { $in: departments } }).select('_id').lean()).map((s) => String(s._id))
    );
    ids = ids.filter((i) => allowed.has(String(i)));
  }

  // Batch constraint if specified
  if (batches?.length && group !== 'Batch') {
    const allowed = new Set(
      (await Student.find({ _id: { $in: ids }, batch: { $in: batches } }).select('_id').lean()).map((s) => String(s._id))
    );
    ids = ids.filter((i) => allowed.has(String(i)));
  }

  // Advanced Placement-specific filters
  if (placementFilter && drive) {
    if (placementFilter === 'not_registered') {
      const regSet = new Set((await Registration.find({ drive, status: { $ne: 'Withdrawn' } }).select('student').lean()).map((r) => String(r.student)));
      ids = ids.filter((id) => !regSet.has(String(id)));
    } else if (placementFilter === 'unplaced') {
      const unplacedSet = new Set((await Student.find({ _id: { $in: ids }, placementStatus: 'Unplaced' }).select('_id').lean()).map((s) => String(s._id)));
      ids = ids.filter((id) => unplacedSet.has(String(id)));
    } else if (placementFilter === 'has_offers') {
      const offerSet = new Set((await Offer.find({ student: { $in: ids }, status: { $ne: 'Draft' } }).select('student').lean()).map((o) => String(o.student)));
      ids = ids.filter((id) => offerSet.has(String(id)));
    }
  }

  return [...new Set(ids.map(String))];
}

/**
 * Validates students for WhatsApp delivery:
 * Checks mobile availability, normalizes numbers, checks opt-out status,
 * ensures unique phone numbers, and calculates exclusion breakdown.
 */
async function auditAndFilterRecipients(studentIds) {
  if (!studentIds.length) {
    return {
      eligibleStudents: [],
      excluded: [],
      breakdown: { missingMobile: 0, noConsentOrOptedOut: 0, inactive: 0, duplicates: 0 },
      totalMatching: 0,
      eligibleCount: 0,
    };
  }

  const students = await Student.find({ _id: { $in: studentIds } })
    .select('firstName middleName lastName rollNumber collegeEmail mobile department batch status whatsappConsent')
    .populate('department', 'name code')
    .populate('batch', 'name')
    .lean();

  const eligibleStudents = [];
  const excluded = [];
  const seenNumbers = new Set();
  const breakdown = {
    missingMobile: 0,
    noConsentOrOptedOut: 0,
    inactive: 0,
    duplicates: 0,
  };

  for (const s of students) {
    const studentName = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');

    // Check 1: Account status
    if (s.status !== 'Active') {
      breakdown.inactive += 1;
      excluded.push({ studentId: s._id, rollNumber: s.rollNumber, name: studentName, reason: 'Student account is inactive' });
      continue;
    }

    // Check 2: WhatsApp Opt-out
    if (s.whatsappConsent?.status === 'Opted Out') {
      breakdown.noConsentOrOptedOut += 1;
      excluded.push({ studentId: s._id, rollNumber: s.rollNumber, name: studentName, reason: 'Student opted out of WhatsApp messages' });
      continue;
    }

    // Check 3: Mobile validity
    if (!s.mobile) {
      breakdown.missingMobile += 1;
      excluded.push({ studentId: s._id, rollNumber: s.rollNumber, name: studentName, reason: 'No mobile number on file' });
      continue;
    }

    const norm = metaClient.normalizeMobile(s.mobile);
    if (!norm.valid) {
      breakdown.missingMobile += 1;
      excluded.push({ studentId: s._id, rollNumber: s.rollNumber, name: studentName, reason: norm.reason });
      continue;
    }

    // Check 4: Duplicate numbers
    if (seenNumbers.has(norm.digits)) {
      breakdown.duplicates += 1;
      excluded.push({ studentId: s._id, rollNumber: s.rollNumber, name: studentName, reason: `Duplicate phone number (${norm.e164})` });
      continue;
    }

    seenNumbers.add(norm.digits);
    eligibleStudents.push({
      ...s,
      name: studentName,
      normalizedMobile: norm.e164,
      digits: norm.digits,
    });
  }

  return {
    eligibleStudents,
    excluded,
    breakdown,
    totalMatching: students.length,
    eligibleCount: eligibleStudents.length,
    sampleEligible: eligibleStudents.slice(0, 10).map((s) => ({
      _id: s._id,
      rollNumber: s.rollNumber,
      name: s.name,
      mobile: s.normalizedMobile,
      department: s.department?.name,
    })),
  };
}

module.exports = {
  resolveStudents,
  auditAndFilterRecipients,
};

