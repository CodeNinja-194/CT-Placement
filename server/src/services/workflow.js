const M = require('../models');
const { HttpError } = require('../utils/http');
const { audit, nextCode, getSettings } = require('./core');
const notify = require('./notify');

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'TBA');

async function loadDrive(id) {
  const d = await M.Drive.findById(id).populate('company');
  if (!d) throw new HttpError(404, 'Drive not found.');
  return d;
}

// ---------------- Drive status changes ----------------
async function setDriveStatus(req, driveId, action, reason) {
  const drive = await loadDrive(driveId);
  const before = drive.toObject();
  const map = {
    publish: () => {
      if (!drive.schedule?.driveDate) throw new HttpError(400, 'Add the drive date (Schedule step) before publishing.');
      if (!drive.eligibilityGeneratedAt) throw new HttpError(400, 'Generate the eligible student list before publishing.');
      const now = new Date();
      const open = drive.schedule?.registrationStart ? new Date(drive.schedule.registrationStart) <= now : true;
      drive.status = open ? 'Registration Open' : 'Published';
      drive.eligibilityPublished = true;
    },
    'open-registration': () => { drive.status = 'Registration Open'; },
    'close-registration': () => { drive.status = 'Registration Closed'; },
    schedule: () => { drive.status = 'Scheduled'; },
    start: () => { drive.status = 'Ongoing'; },
    complete: () => { drive.status = 'Completed'; },
    postpone: () => { if (!reason) throw new HttpError(400, 'Please give a reason for postponing.'); drive.status = 'Postponed'; drive.statusReason = reason; },
    cancel: () => { if (!reason) throw new HttpError(400, 'Please give a reason for cancelling.'); drive.status = 'Cancelled'; drive.statusReason = reason; },
  };
  if (!map[action]) throw new HttpError(400, 'Unknown action.');
  map[action]();
  await drive.save();
  await audit(req, { action: `Drive ${action}`, module: 'drives', entity: 'drives', entityId: drive._id, previous: before, updated: drive, reason });

  const vars = { company: drive.company?.name, role: drive.jobRole, date: fmtDate(drive.schedule?.driveDate), deadline: fmtDate(drive.schedule?.registrationEnd) };
  if (action === 'publish') {
    const eligible = await M.EligibleStudent.find({ drive: drive._id, eligible: true }).select('student').lean();
    await notify.send({
      req, automatic: true, category: 'Drive Announcement', drive: drive._id, company: drive.company?._id, recipientGroup: 'Eligible Students',
      title: `New drive: ${vars.company} – ${vars.role}`,
      message: `Hi {name}, you are eligible for ${vars.company} (${vars.role}). Drive date: ${vars.date}. Register before ${vars.deadline} on the placement portal.`,
      students: eligible.map((e) => e.student), vars,
    });
    if (drive.registration?.autoRegister) await autoRegister(req, drive);
  }
  if (['postpone', 'cancel'].includes(action)) {
    const regs = await M.Registration.find({ drive: drive._id, status: { $in: ['Registered', 'Approved', 'Pending Approval'] } }).select('student').lean();
    await notify.send({
      req, automatic: true, category: 'Cancel / Postpone', drive: drive._id, company: drive.company?._id, recipientGroup: 'Registered Students',
      title: `${vars.company} drive ${action === 'cancel' ? 'cancelled' : 'postponed'}`,
      message: `Hi {name}, the ${vars.company} (${vars.role}) drive has been ${action === 'cancel' ? 'cancelled' : 'postponed'}. Reason: ${reason}.`,
      students: regs.map((r) => r.student),
    });
  }
  if (action === 'close-registration') {
    // Round 1 candidates = all approved / registered students
    await assignCandidates(req, (await M.Round.findOne({ drive: drive._id }).sort('number'))?._id, true);
  }
  return drive;
}

async function autoRegister(req, drive) {
  const eligible = await M.EligibleStudent.find({ drive: drive._id, eligible: true }).lean();
  let n = 0;
  for (const e of eligible) {
    const exists = await M.Registration.findOne({ drive: drive._id, student: e.student });
    if (exists) continue;
    await M.Registration.create({ regId: await nextCode('REG'), drive: drive._id, student: e.student, department: e.department, eligible: true, status: 'Registered', source: 'Auto' });
    n += 1;
  }
  return n;
}

// ---------------- Registration ----------------
async function registerStudent(req, { drive, student, resumeId, consent = true, declaration = true, source = 'Student', force = false }) {
  const settings = await getSettings();
  const d = drive?.jobRole ? drive : await loadDrive(drive);
  const s = student?.rollNumber ? student : await M.Student.findById(student);
  if (!s) throw new HttpError(404, 'Student not found.');
  const { checkStudentForDrive } = require('./eligibility');
  const elig = await checkStudentForDrive(s, d);

  const problems = [];
  if (!elig.eligible) problems.push(...elig.reasons);
  if (source === 'Student') {
    if (d.status !== 'Registration Open') problems.push('Registration is not open for this drive.');
    if (d.schedule?.registrationEnd && new Date(d.schedule.registrationEnd) < new Date()) problems.push('The registration deadline has passed.');
    if (d.registration?.consentRequired && !consent) problems.push('Please give your consent to register.');
    if (d.registration?.declarationRequired && !declaration) problems.push('Please accept the declaration to register.');
  }
  const existing = await M.Registration.findOne({ drive: d._id, student: s._id });
  if (existing && existing.status !== 'Withdrawn') problems.push('Already registered for this drive.');
  if (d.registration?.maxRegistrations) {
    const count = await M.Registration.countDocuments({ drive: d._id, status: { $ne: 'Withdrawn' } });
    if (count >= d.registration.maxRegistrations) problems.push('This drive has reached its registration limit.');
  }
  const rules = settings.studentRules || {};
  if (rules.maxDrivesPerStudent) {
    const c = await M.Registration.countDocuments({ student: s._id, status: { $ne: 'Withdrawn' } });
    if (c >= rules.maxDrivesPerStudent) problems.push(`You have reached the limit of ${rules.maxDrivesPerStudent} drive registrations.`);
  }
  if (rules.alreadyPlacedCanRegister === false && s.placementStatus === 'Placed') problems.push('Placed students cannot register for more drives (college policy).');

  let resume;
  if (resumeId) resume = await M.Resume.findOne({ _id: resumeId, student: s._id });
  if (!resume) resume = await M.Resume.findOne({ student: s._id, isDefault: true, status: 'Active' });
  if (d.registration?.resumeMandatory && !resume && source === 'Student') problems.push('Please upload a resume before registering.');

  if (problems.length && !(force && source !== 'Student')) throw new HttpError(400, problems[0], { problems });

  const approvalRequired = d.registration?.approvalRequired;
  const data = {
    drive: d._id, student: s._id, department: s.department, eligible: elig.eligible, consent, declaration, source,
    resume: resume ? { name: resume.name, file: resume.file, version: resume.version } : undefined,
    status: approvalRequired ? 'Pending Approval' : 'Registered',
    approvalStatus: approvalRequired ? 'Pending' : 'Not Required',
    withdrawnAt: undefined,
  };
  let reg;
  if (existing) { Object.assign(existing, data); reg = await existing.save(); } else reg = await M.Registration.create({ regId: await nextCode('REG'), ...data });
  if (s.placementStatus === 'Unplaced') await M.Student.updateOne({ _id: s._id }, { placementStatus: 'In Process' });
  await audit(req, { action: 'Register', module: 'registration', entity: 'registrations', entityId: reg._id, updated: reg });
  await notify.send({
    req, automatic: true, category: 'Registration Confirmation', drive: d._id, company: d.company?._id, students: [s._id],
    title: `Registered: ${d.company?.name} – ${d.jobRole}`,
    message: d.registration?.confirmationMessage || `Hi {name}, your registration for ${d.company?.name} (${d.jobRole}) is ${reg.status === 'Pending Approval' ? 'received and awaiting approval' : 'confirmed'}. Drive date: ${fmtDate(d.schedule?.driveDate)}.`,
  });
  return reg;
}

async function withdraw(req, regId, { byStudent = false, reason } = {}) {
  const reg = await M.Registration.findById(regId).populate('drive');
  if (!reg) throw new HttpError(404, 'Registration not found.');
  if (byStudent) {
    const settings = await getSettings();
    if (!reg.drive.registration?.allowWithdrawal || settings.studentRules?.withdrawalAllowed === false) throw new HttpError(400, 'Withdrawal is not allowed for this drive.');
    const deadline = reg.drive.registration?.withdrawalDeadline || (reg.drive.schedule?.driveDate && new Date(new Date(reg.drive.schedule.driveDate).getTime() - (settings.studentRules?.withdrawalDeadlineHours || 24) * 3600e3));
    if (deadline && new Date(deadline) < new Date()) throw new HttpError(400, 'The withdrawal deadline has passed.');
  }
  reg.status = 'Withdrawn'; reg.withdrawnAt = new Date(); reg.remarks = reason || reg.remarks;
  await reg.save();
  await M.Round.updateMany({ drive: reg.drive._id }, { $pull: { candidates: reg.student } });
  await audit(req, { action: 'Withdraw', module: 'registration', entity: 'registrations', entityId: reg._id, reason });
  return reg;
}

// ---------------- Rounds ----------------
async function assignCandidates(req, roundId, silent = false) {
  if (!roundId) return null;
  const round = await M.Round.findById(roundId);
  if (!round) throw new HttpError(404, 'Round not found.');
  let candidates;
  if (round.number === 1) {
    candidates = (await M.Registration.find({ drive: round.drive, status: { $in: ['Registered', 'Approved'] } }).select('student').lean()).map((r) => r.student);
  } else {
    const prev = await M.Round.findOne({ drive: round.drive, number: round.number - 1 });
    candidates = prev ? (await M.RoundResult.find({ round: prev._id, result: 'Qualified', published: true }).select('student').lean()).map((r) => r.student) : [];
  }
  round.candidates = candidates;
  await round.save();
  if (!silent) await audit(req, { action: 'Assign candidates', module: 'rounds', entity: 'rounds', entityId: round._id, reason: `${candidates.length} candidates` });
  return round;
}

// Result grid: candidates + attendance + existing result
async function resultGrid(roundId) {
  const round = await M.Round.findById(roundId).populate({ path: 'drive', populate: 'company' });
  if (!round) throw new HttpError(404, 'Round not found.');
  const [students, att, results] = await Promise.all([
    M.Student.find({ _id: { $in: round.candidates } }).populate('department').lean({ virtuals: true }),
    M.Attendance.find({ round: round._id }).lean(),
    M.RoundResult.find({ round: round._id }).lean(),
  ]);
  const a = Object.fromEntries(att.map((x) => [String(x.student), x]));
  const r = Object.fromEntries(results.map((x) => [String(x.student), x]));
  const rows = students.sort((x, y) => String(x.rollNumber).localeCompare(String(y.rollNumber))).map((s) => ({
    student: s, attendance: a[String(s._id)]?.status || 'Not Verified', result: r[String(s._id)] || null,
  }));
  return { round, rows };
}

function autoResult(round, row) {
  if (row.attendance === 'Absent') return 'Absent';
  if (row.result && row.result !== 'Pending' && row.manualResult) return row.result;
  if (row.score != null && row.score !== '' && round.cutoffScore != null) return Number(row.score) >= Number(round.cutoffScore) ? 'Qualified' : 'Not Qualified';
  return row.result || 'Pending';
}

async function saveResults(req, roundId, rows) {
  const round = await M.Round.findById(roundId);
  if (!round) throw new HttpError(404, 'Round not found.');
  if (round.resultsLocked) throw new HttpError(423, 'Results are locked. Reopen the round to edit.');
  const settings = await getSettings();
  if (round.resultsPublished && settings.resultRules?.resultEditingAllowed === false) throw new HttpError(423, 'Editing published results is turned off in Settings.');
  const max = round.maxScore || 100;
  const studentMap = Object.fromEntries((await M.Student.find({ _id: { $in: rows.map((r) => r.student) } }).select('department').lean()).map((s) => [String(s._id), s]));
  const [attMap, resultMap] = await Promise.all([
    M.Attendance.find({ round: round._id }).select('student status').lean()
      .then((items) => Object.fromEntries(items.map((x) => [String(x.student), x.status]))),
    M.RoundResult.find({ round: round._id, student: { $in: rows.map((r) => r.student) } }).select('student result score manualResult').lean()
      .then((items) => Object.fromEntries(items.map((x) => [String(x.student), x]))),
  ]);
  let saved = 0;
  for (const row of rows) {
    if (!round.candidates.map(String).includes(String(row.student))) continue;
    if (row.score != null && row.score !== '' && (Number(row.score) < 0 || Number(row.score) > max)) throw new HttpError(400, `Score must be between 0 and ${max}.`);
    const attendance = attMap[String(row.student)] || row.attendance || 'Not Verified';
    const previous = resultMap[String(row.student)] || {};
    const manualResult = row.manual === undefined ? !!previous.manualResult : !!row.manual;
    const result = autoResult(round, {
      ...previous, ...row,
      result: row.result === undefined ? previous.result : row.result,
      score: row.score === undefined ? previous.score : row.score,
      attendance, manualResult,
    });
    await M.RoundResult.findOneAndUpdate(
      { round: round._id, student: row.student },
      {
        drive: round.drive, department: studentMap[String(row.student)]?.department, attendance,
        score: row.score === '' ? undefined : row.score, maxScore: max,
        percentage: row.score != null && row.score !== '' ? +(Number(row.score) / max * 100).toFixed(1) : undefined,
        result, manualResult, evaluation: row.evaluation, remarks: row.remarks, evaluator: row.evaluator || round.evaluator,
      },
      { upsert: true, returnDocument: 'after' },
    );
    saved += 1;
  }
  if (round.status === 'Scheduled') { round.status = 'Ongoing'; await round.save(); }
  await audit(req, { action: 'Save results', module: 'results', entity: 'rounds', entityId: round._id, reason: `${saved} rows` });
  return saved;
}

/**
 * THE core automation. Publishing a round result:
 * 1. finalises results (cutoff, absentees) 2. moves qualified students to the next round
 * 3. builds the next round's candidate list 4. creates final selections on the last round
 * 5. notifies everyone 6. dashboards update automatically (computed live)
 */
async function publishResults(req, roundId) {
  const round = await M.Round.findById(roundId).populate({ path: 'drive', populate: 'company' });
  if (!round) throw new HttpError(404, 'Round not found.');
  if (round.resultsLocked) throw new HttpError(423, 'Results are locked.');
  const drive = round.drive;

  // Fill missing rows for every candidate so nobody is left out
  const existing = new Set((await M.RoundResult.find({ round: round._id }).select('student').lean()).map((r) => String(r.student)));
  const missing = round.candidates.filter((c) => !existing.has(String(c)));
  if (missing.length) await saveResults(req, round._id, missing.map((student) => ({ student })));

  const [results, attendance] = await Promise.all([
    M.RoundResult.find({ round: round._id }),
    M.Attendance.find({ round: round._id }).select('student status').lean(),
  ]);
  const attendanceMap = Object.fromEntries(attendance.map((item) => [String(item.student), item.status]));
  for (const result of results) {
    result.attendance = attendanceMap[String(result.student)] || result.attendance || 'Not Verified';
    result.result = autoResult(round, result);
    await result.save();
  }
  const pending = results.filter((r) => r.result === 'Pending');
  if (pending.length) throw new HttpError(400, `${pending.length} candidate(s) still have no result. Enter a score or result for everyone before publishing.`, { pending: pending.map((p) => p.student) });

  const next = await M.Round.findOne({ drive: drive._id, number: round.number + 1 });
  const isFinal = round.isFinal || !next;
  const qualified = results.filter((r) => r.result === 'Qualified');
  const notQualified = results.filter((r) => r.result !== 'Qualified');

  for (const r of results) {
    r.published = true; r.publishedAt = new Date();
    r.shortlistStatus = r.result === 'Qualified' ? 'Selected' : (r.result === 'On Hold' ? 'On Hold' : 'Not Selected');
    r.nextRound = !isFinal && r.result === 'Qualified' ? next._id : undefined;
    r.notified = true;
    await r.save();
  }
  round.resultsPublished = true; round.shortlistPublished = true; round.status = 'Results Published';
  await round.save();
  if (['Published', 'Registration Open', 'Registration Closed', 'Scheduled'].includes(drive.status)) await M.Drive.updateOne({ _id: drive._id }, { status: 'Ongoing' });

  const vars = { company: drive.company?.name, role: drive.jobRole, round: round.name };
  if (!isFinal) {
    next.candidates = qualified.map((r) => r.student);
    await next.save();
    await notify.send({
      req, automatic: true, category: 'Next Round', drive: drive._id, round: next._id, company: drive.company?._id, recipientGroup: 'Qualified Students',
      title: `Qualified: ${vars.company} – ${round.name}`,
      message: `Congratulations {name}! You qualified in ${round.name} for ${vars.company}. Next: ${next.name} on ${fmtDate(next.date)}${next.startTime ? ' at ' + next.startTime : ''}${next.venue ? ', ' + next.venue : ''}.`,
      students: qualified.map((r) => r.student),
    });
  } else {
    for (const r of qualified) {
      await M.Selection.findOneAndUpdate(
        { drive: drive._id, student: r.student },
        { $setOnInsert: { company: drive.company?._id, department: r.department, finalRound: round._id, lastRoundResult: r.result, jobRole: drive.jobRole, selectionDate: new Date(), status: 'Selected', ctc: drive.package?.annualCtc, fixed: drive.package?.fixed, variable: drive.package?.variable, location: drive.jobLocation } },
        { upsert: true },
      );
    }
    await notify.send({
      req, automatic: true, category: 'Round Result', drive: drive._id, round: round._id, company: drive.company?._id, recipientGroup: 'Qualified Students',
      title: `Cleared final round: ${vars.company}`,
      message: `Congratulations {name}! You cleared the final round (${round.name}) of ${vars.company}. The TPO will confirm your selection and offer shortly.`,
      students: qualified.map((r) => r.student),
    });
  }
  if (notQualified.length) {
    await notify.send({
      req, automatic: true, category: 'Round Result', drive: drive._id, round: round._id, company: drive.company?._id, recipientGroup: 'Rejected Students',
      title: `${vars.company} – ${round.name} result`,
      message: `Hi {name}, the ${round.name} result for ${vars.company} is out. Unfortunately you did not qualify this time. Keep going — more drives are coming.`,
      students: notQualified.map((r) => r.student),
    });
  }
  await audit(req, { action: 'Publish results', module: 'results', entity: 'rounds', entityId: round._id, reason: `${qualified.length} qualified, ${notQualified.length} not qualified${isFinal ? ' (final round)' : ''}` });
  return { qualified: qualified.length, notQualified: notQualified.length, isFinal, nextRound: isFinal ? null : { _id: next._id, name: next.name } };
}

// ---------------- Selection & offers ----------------
async function finalizeSelections(req, driveId, ids) {
  const sels = await M.Selection.find({ drive: driveId, ...(ids?.length ? { _id: { $in: ids } } : {}), finalized: false }).populate('company');
  for (const s of sels) { s.finalized = true; s.finalizedBy = req.user._id; s.selectedBy = req.user.fullName; await s.save(); }
  const selected = sels.filter((s) => s.status === 'Selected');
  if (selected.length) {
    await notify.send({
      req, automatic: true, category: 'Final Selection', drive: driveId, company: selected[0].company?._id, recipientGroup: 'Selected Students',
      title: `Selected: ${selected[0].company?.name}`,
      message: `Congratulations {name}! You have been selected by ${selected[0].company?.name} as ${selected[0].jobRole}. Your offer will be shared on the portal.`,
      students: selected.map((s) => s.student),
    });
  }
  await audit(req, { action: 'Finalize selection', module: 'selection', entity: 'drives', entityId: driveId, reason: `${sels.length} finalized` });
  return sels.length;
}

async function createOfferFromSelection(req, selectionId, extra = {}) {
  const sel = await M.Selection.findById(selectionId).populate('drive');
  if (!sel) throw new HttpError(404, 'Selection not found.');
  if (sel.status !== 'Selected') throw new HttpError(400, 'Offers can only be created for selected students.');
  const exists = await M.Offer.findOne({ selection: sel._id, status: { $nin: ['Revoked'] } });
  if (exists) return exists;
  const d = sel.drive;
  const settings = await getSettings();
  return M.Offer.create({
    offerId: await nextCode('OFR'), student: sel.student, department: sel.department, company: sel.company, drive: d?._id, selection: sel._id,
    jobRole: sel.jobRole || d?.jobRole, designation: d?.jobTitle, offerType: d?.recruitmentType === 'Internship' ? 'Internship' : (d?.recruitmentType === 'PPO' ? 'PPO' : 'Full-time'),
    employmentType: d?.employmentType,
    salary: { annualCtc: sel.ctc || d?.package?.annualCtc || 0, fixed: sel.fixed ?? d?.package?.fixed, variable: sel.variable ?? d?.package?.variable, monthly: d?.package?.monthly, bonus: d?.package?.bonus, joiningBonus: d?.package?.joiningBonus, stipend: d?.package?.stipend, currency: settings.general?.currency || 'INR' },
    location: sel.location || d?.jobLocation, workMode: d?.workMode, bond: d?.package?.bondApplicable ? `${d.package.bondDuration || ''} ${d.package.bondAmount ? '₹' + d.package.bondAmount : ''}`.trim() : 'No', probation: d?.package?.probationPeriod,
    joiningDate: sel.joiningDate || d?.package?.joiningDate, status: 'Draft', ...extra,
  });
}

async function releaseOffer(req, offerId) {
  const offer = await M.Offer.findById(offerId).populate('company');
  if (!offer) throw new HttpError(404, 'Offer not found.');
  if (!['Draft'].includes(offer.status)) throw new HttpError(400, 'Only draft offers can be released.');
  const settings = await getSettings();
  offer.offerDate = offer.offerDate || new Date();
  offer.responseDeadline = offer.responseDeadline || new Date(Date.now() + (settings.offerRules?.offerResponseDeadlineDays || 7) * 864e5);
  offer.status = settings.offerRules?.offerAcceptanceRequired === false ? 'Accepted' : 'Pending Response';
  if (offer.status === 'Accepted') offer.acceptedDate = new Date();
  await offer.save();
  if (offer.status === 'Accepted') await syncPlacement(offer);
  await notify.send({
    req, automatic: true, category: 'Offer', drive: offer.drive, company: offer.company?._id, students: [offer.student],
    title: `Offer from ${offer.company?.name}`,
    message: `Congratulations {name}! ${offer.company?.name} has released your offer for ${offer.jobRole} at ${offer.salary.annualCtc} LPA. Please respond on the portal by ${fmtDate(offer.responseDeadline)}.`,
  });
  await audit(req, { action: 'Release offer', module: 'offers', entity: 'offers', entityId: offer._id });
  return offer;
}

async function respondOffer(req, offerId, { response, declineReason, remarks, studentId }) {
  const offer = await M.Offer.findById(offerId);
  if (!offer) throw new HttpError(404, 'Offer not found.');
  if (studentId && String(offer.student) !== String(studentId)) throw new HttpError(403, 'This is not your offer.');
  if (!['Pending Response', 'Released'].includes(offer.status)) throw new HttpError(400, 'This offer is not awaiting a response.');
  if (studentId && offer.responseDeadline && new Date(offer.responseDeadline) < new Date()) throw new HttpError(400, 'The response deadline has passed. Please contact the TPO office.');
  if (response === 'Accept') {
    const settings = await getSettings();
    if (settings.studentRules?.multipleOffersAllowed === false) {
      const other = await M.Offer.findOne({ student: offer.student, _id: { $ne: offer._id }, status: { $in: ['Accepted', 'Joined'] } });
      if (other) throw new HttpError(400, 'You have already accepted another offer (college policy allows one).');
    }
    offer.status = 'Accepted'; offer.acceptedDate = new Date();
  } else if (response === 'Decline') {
    if (!declineReason) throw new HttpError(400, 'Please tell us why you are declining.');
    offer.status = 'Declined'; offer.declinedDate = new Date(); offer.declineReason = declineReason;
  } else throw new HttpError(400, 'Response must be Accept or Decline.');
  offer.studentRemarks = remarks;
  await offer.save();
  await syncPlacement(offer);
  await audit(req, { action: `Offer ${response}`, module: 'offers', entity: 'offers', entityId: offer._id, reason: declineReason });
  return offer;
}

async function updateJoining(req, offerId, { joiningStatus, joinedDate, notJoinedReason }) {
  const offer = await M.Offer.findById(offerId);
  if (!offer) throw new HttpError(404, 'Offer not found.');
  offer.joiningStatus = joiningStatus;
  if (joiningStatus === 'Joined') { offer.status = 'Joined'; offer.joinedDate = joinedDate || new Date(); }
  if (joiningStatus === 'Not Joined') { offer.status = 'Not Joined'; offer.notJoinedReason = notJoinedReason; }
  await offer.save();
  await syncPlacement(offer);
  await audit(req, { action: 'Update joining', module: 'offers', entity: 'offers', entityId: offer._id, reason: joiningStatus });
  return offer;
}

async function revokeOffer(req, offerId, reason) {
  if (!reason) throw new HttpError(400, 'Please give a reason for revoking.');
  const offer = await M.Offer.findById(offerId);
  offer.status = 'Revoked'; offer.revokeReason = reason;
  await offer.save();
  await syncPlacement(offer);
  await audit(req, { action: 'Revoke offer', module: 'offers', entity: 'offers', entityId: offer._id, reason });
  return offer;
}

// Keeps Placement records + student placement status in step with offers
async function syncPlacement(offer) {
  const student = await M.Student.findById(offer.student);
  const drive = offer.drive ? await M.Drive.findById(offer.drive).lean() : null;
  if (['Accepted', 'Joined', 'Not Joined'].includes(offer.status)) {
    await M.Placement.findOneAndUpdate(
      { offer: offer._id },
      {
        $set: {
          student: offer.student, department: student?.department, batch: student?.batch, company: offer.company, drive: offer.drive,
          academicYear: drive?.academicYear, jobRole: offer.jobRole, designation: offer.designation,
          placementType: drive?.driveType === 'Off-campus' ? 'Off-campus' : 'On-campus', category: offer.offerType,
          annualCtc: offer.salary?.annualCtc, fixed: offer.salary?.fixed, variable: offer.salary?.variable, bonus: offer.salary?.bonus,
          location: offer.location, workMode: offer.workMode, offerDate: offer.offerDate, acceptedDate: offer.acceptedDate,
          joiningDate: offer.joinedDate || offer.joiningDate, offerStatus: offer.status, joiningStatus: offer.joiningStatus,
        },
        $setOnInsert: { placementId: await nextCode('PLC') },
      },
      { upsert: true },
    );
  } else {
    await M.Placement.deleteMany({ offer: offer._id });
  }
  await refreshStudentStatus(offer.student);
}

async function refreshStudentStatus(studentId) {
  const settings = await getSettings();
  const countOn = settings.offerRules?.countPlacementOn || 'Offer Accepted';
  const placements = await M.Placement.find({ student: studentId }).lean();
  const placed = placements.some((p) => (countOn === 'Joined' ? p.joiningStatus === 'Joined' : p.joiningStatus !== 'Not Joined'));
  const s = await M.Student.findById(studentId);
  if (!s || ['Opted Out', 'Higher Studies'].includes(s.placementStatus)) return;
  const active = await M.Registration.countDocuments({ student: studentId, status: { $in: ['Registered', 'Approved'] } });
  s.placementStatus = placed ? 'Placed' : (active ? 'In Process' : 'Unplaced');
  await s.save();
}

module.exports = {
  setDriveStatus, autoRegister, registerStudent, withdraw, assignCandidates, resultGrid, saveResults, publishResults,
  finalizeSelections, createOfferFromSelection, releaseOffer, respondOffer, updateJoining, revokeOffer, syncPlacement, refreshStudentStatus, fmtDate,
};
