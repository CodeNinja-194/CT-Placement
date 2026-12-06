const crypto = require('crypto');
const M = require('../models');
const { HttpError } = require('../utils/http');
const { audit } = require('./core');
const notify = require('./notify');
const config = require('../config');
const { fmtDate } = require('./workflow');

const sameDay = (a, b) => a && b && new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);
const toMin = (t) => { if (!t) return null; const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const overlaps = (a1, a2, b1, b2) => {
  const [x1, x2, y1, y2] = [toMin(a1) ?? 0, toMin(a2) ?? 1439, toMin(b1) ?? 0, toMin(b2) ?? 1439];
  return x1 < y2 && y1 < x2;
};
const TERMINAL_STATUSES = new Set(['Completed', 'Results Published', 'Cancelled']);
const allocationIsInactive = (allocation) => (
  allocation.round?.resultsPublished
  || TERMINAL_STATUSES.has(allocation.round?.status)
  || ['Completed', 'Cancelled'].includes(allocation.drive?.status)
);

async function inactiveAllocationIds(allocations) {
  const inactive = new Set(allocations.filter(allocationIsInactive).map((a) => String(a._id)));
  const driveDayAllocations = allocations.filter((a) => !a.round && a.drive && !allocationIsInactive(a));
  const driveIds = [...new Set(driveDayAllocations.map((a) => String(a.drive._id || a.drive)))];
  if (!driveIds.length) return inactive;

  const firstRounds = await M.Round.find({ drive: { $in: driveIds }, number: 1 }).select('drive status resultsPublished').lean();
  const completedDrives = new Set(firstRounds
    .filter((round) => round.resultsPublished || TERMINAL_STATUSES.has(round.status))
    .map((round) => String(round.drive)));
  for (const allocation of driveDayAllocations) {
    if (completedDrives.has(String(allocation.drive._id || allocation.drive))) inactive.add(String(allocation._id));
  }
  return inactive;
}

// Who is being seated: round candidates, or registered students for drive-level
async function seatingPool(driveId, roundId) {
  if (roundId) {
    const r = await M.Round.findById(roundId).lean();
    return M.Student.find({ _id: { $in: r?.candidates || [] } }).populate('department').lean({ virtuals: true });
  }
  const regs = await M.Registration.find({ drive: driveId, status: { $in: ['Registered', 'Approved'] } }).select('student').lean();
  return M.Student.find({ _id: { $in: regs.map((r) => r.student) } }).populate('department').lean({ virtuals: true });
}

async function roomConflicts({ roomId, date, startTime, endTime, excludeIds = [] }) {
  const others = await M.RoomAllocation.find({ room: roomId, _id: { $nin: excludeIds } })
    .populate({ path: 'drive', populate: 'company' })
    .populate('round', 'status resultsPublished')
    .lean();
  const overlapping = others.filter((o) => sameDay(o.date, date) && overlaps(o.startTime, o.endTime, startTime, endTime));
  const inactive = await inactiveAllocationIds(overlapping);
  return overlapping.filter((o) => !inactive.has(String(o._id)));
}

async function autoAllocate(req, { drive, round, rooms, mode = 'Roll Number-wise', date, startTime, endTime, facultyInCharge, invigilators }) {
  if (!rooms?.length) throw new HttpError(400, 'Choose at least one room.');
  const existing = await M.RoomAllocation.find({ drive, round: round || null });
  if (existing.some((e) => e.locked)) throw new HttpError(423, 'Allocation is locked. Reopen it before reallocating.');
  const roomDocs = await M.Room.find({ _id: { $in: rooms }, status: 'Available' }).lean();
  if (roomDocs.length !== rooms.length) throw new HttpError(400, 'One or more rooms are not available.');
  for (const r of roomDocs) {
    const c = await roomConflicts({ roomId: r._id, date, startTime, endTime, excludeIds: existing.map((e) => e._id) });
    if (c.length) throw new HttpError(409, `Room ${r.roomNumber} is already booked at that time (${c[0].drive?.company?.name || 'another drive'}).`);
  }
  let pool = await seatingPool(drive, round);
  if (!pool.length) throw new HttpError(400, 'There are no students to seat yet. Close registration or assign candidates first.');
  const capacity = roomDocs.reduce((s, r) => s + (r.type === 'Computer Lab' ? (r.computerCount || r.capacity) : r.capacity), 0);
  if (pool.length > capacity) throw new HttpError(400, `Not enough seats: ${pool.length} students but only ${capacity} seats. Add another room.`);

  // Student clash check: same student seated elsewhere at an overlapping time that day
  const overlapping = (await M.RoomAllocation.find({ _id: { $nin: existing.map((e) => e._id) } })
    .populate('drive', 'status')
    .populate('round', 'status resultsPublished')
    .lean())
    .filter((a) => sameDay(a.date, date) && overlaps(a.startTime, a.endTime, startTime, endTime));
  const inactive = await inactiveAllocationIds(overlapping);
  const busy = new Set(overlapping.filter((a) => !inactive.has(String(a._id))).flatMap((a) => a.seats.map((s) => String(s.student))));
  const clash = pool.filter((s) => busy.has(String(s._id)));
  if (clash.length) throw new HttpError(409, `${clash.length} student(s) are already seated in another drive at that time (e.g. ${clash[0].rollNumber}).`);

  const sorters = {
    'Roll Number-wise': (a, b) => String(a.rollNumber).localeCompare(String(b.rollNumber)),
    Alphabetical: (a, b) => a.name.localeCompare(b.name),
    'Department-wise': (a, b) => String(a.department?.code).localeCompare(String(b.department?.code)) || String(a.rollNumber).localeCompare(String(b.rollNumber)),
    Automatic: (a, b) => String(a.rollNumber).localeCompare(String(b.rollNumber)),
  };
  if (mode === 'Random') pool = pool.map((s) => [Math.random(), s]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  else pool.sort(sorters[mode] || sorters.Automatic);

  await M.RoomAllocation.deleteMany({ drive, round: round || null });
  const created = [];
  let i = 0;
  for (const r of roomDocs) {
    const cap = r.type === 'Computer Lab' ? (r.computerCount || r.capacity) : r.capacity;
    const seats = [];
    for (let k = 1; k <= cap && i < pool.length; k++, i++) seats.push({ student: pool[i]._id, seatNumber: `${r.roomNumber}-${String(k).padStart(2, '0')}` });
    if (!seats.length) continue;
    created.push(await M.RoomAllocation.create({ drive, round: round || null, room: r._id, date, startTime, endTime, facultyInCharge, invigilators, mode, seats }));
  }
  await audit(req, { action: 'Auto allocate rooms', module: 'rooms', entity: 'drives', entityId: drive, reason: `${pool.length} students in ${created.length} rooms (${mode})` });
  return created;
}

// Manual move: student to another allocation (room), validated
async function moveStudent(req, { allocationId, student, toAllocationId, seatNumber }) {
  const from = await M.RoomAllocation.findById(allocationId);
  const to = await M.RoomAllocation.findById(toAllocationId).populate('room');
  if (!from || !to) throw new HttpError(404, 'Allocation not found.');
  if (from.locked || to.locked) throw new HttpError(423, 'Allocation is locked.');
  const cap = to.room.type === 'Computer Lab' ? (to.room.computerCount || to.room.capacity) : to.room.capacity;
  if (String(from._id) !== String(to._id) && to.seats.length >= cap) throw new HttpError(400, `Room ${to.room.roomNumber} is full.`);
  from.seats = from.seats.filter((s) => String(s.student) !== String(student));
  await from.save();
  const fresh = String(from._id) === String(to._id) ? from : to;
  if (seatNumber && fresh.seats.some((s) => s.seatNumber === seatNumber)) throw new HttpError(400, `Seat ${seatNumber} is already taken.`);
  fresh.seats.push({ student, seatNumber: seatNumber || `${to.room.roomNumber}-${String(fresh.seats.length + 1).padStart(2, '0')}` });
  await fresh.save();
  await audit(req, { action: 'Move student seat', module: 'rooms', entity: 'allocations', entityId: fresh._id });
  return fresh;
}

async function setAllocationState(req, driveId, roundId, { locked, published }) {
  const allocs = await M.RoomAllocation.find({ drive: driveId, round: roundId || null }).populate('room');
  if (!allocs.length) throw new HttpError(400, 'Nothing allocated yet.');
  for (const a of allocs) {
    if (locked !== undefined) a.locked = locked;
    if (published) a.published = true;
    await a.save();
  }
  if (published) {
    const drive = await M.Drive.findById(driveId).populate('company').lean();
    const round = roundId ? await M.Round.findById(roundId).lean() : null;
    for (const a of allocs) {
      await notify.send({
        req, automatic: true, category: 'Room Allocation', drive: driveId, round: roundId, company: drive.company?._id, recipientGroup: 'Registered Students',
        title: `Your room for ${drive.company?.name}${round ? ' – ' + round.name : ''}`,
        message: `Hi {name}, report to Room ${a.room.roomNumber} (${a.room.building}${a.room.floor ? ', floor ' + a.room.floor : ''}) on ${fmtDate(a.date)} at ${a.startTime || drive.schedule?.reportingTime || ''}. Seat: {seat}.`,
        students: a.seats.map((s) => s.student),
        perStudentVars: Object.fromEntries(a.seats.map((s) => [String(s.student), { seat: s.seatNumber }])),
      });
    }
  }
  await audit(req, { action: locked !== undefined ? (locked ? 'Lock allocation' : 'Reopen allocation') : 'Publish allocation', module: 'rooms', entity: 'drives', entityId: driveId });
  return allocs.length;
}

// ---------------- Attendance ----------------
async function attendanceGrid(driveId, roundId) {
  const pool = await seatingPool(driveId, roundId);
  const [att, allocs] = await Promise.all([
    M.Attendance.find({ drive: driveId, round: roundId || null }).populate('markedBy', 'fullName').lean(),
    M.RoomAllocation.find({ drive: driveId, round: roundId || null }).populate('room').lean(),
  ]);
  const a = Object.fromEntries(att.map((x) => [String(x.student), x]));
  const seat = {};
  for (const al of allocs) for (const s of al.seats) seat[String(s.student)] = { room: al.room?.roomNumber, seat: s.seatNumber };
  return pool.sort((x, y) => String(x.rollNumber).localeCompare(String(y.rollNumber))).map((s) => ({
    student: s, room: seat[String(s._id)]?.room, seat: seat[String(s._id)]?.seat,
    status: a[String(s._id)]?.status || 'Not Verified', checkInTime: a[String(s._id)]?.checkInTime,
    markedBy: a[String(s._id)]?.markedBy?.fullName, remarks: a[String(s._id)]?.remarks, locked: !!a[String(s._id)]?.locked, method: a[String(s._id)]?.method,
  }));
}

async function markAttendance(req, { drive, round, rows, method = 'Manual' }) {
  const locked = await M.Attendance.findOne({ drive, round: round || null, locked: true });
  if (locked) throw new HttpError(423, 'Attendance is locked. Reopen it to make changes.');
  const studs = Object.fromEntries((await M.Student.find({ _id: { $in: rows.map((r) => r.student) } }).select('department').lean()).map((s) => [String(s._id), s]));
  for (const r of rows) {
    if (!studs[String(r.student)]) continue;
    await M.Attendance.findOneAndUpdate(
      { drive, round: round || null, student: r.student },
      { status: r.status, remarks: r.remarks, department: studs[String(r.student)].department, markedBy: req.user._id, method, checkInTime: ['Present', 'Late'].includes(r.status) ? (r.checkInTime || new Date()) : undefined },
      { upsert: true },
    );
  }
  await audit(req, { action: 'Mark attendance', module: 'attendance', entity: 'drives', entityId: drive, reason: `${rows.length} students (${method})` });
  return rows.length;
}

async function lockAttendance(req, { drive, round, locked = true }) {
  await M.Attendance.updateMany({ drive, round: round || null }, { locked });
  await audit(req, { action: locked ? 'Lock attendance' : 'Reopen attendance', module: 'attendance', entity: 'drives', entityId: drive });
}

// QR code: signed token unique to each student; scanner sends it back
const qrToken = (studentId) => {
  const sig = crypto.createHmac('sha256', config.jwtSecret).update(String(studentId)).digest('hex').slice(0, 16);
  return `PMS:${studentId}:${sig}`;
};
function parseQr(code) {
  const [p, id, sig] = String(code || '').trim().split(':');
  if (p !== 'PMS' || !id || qrToken(id) !== `PMS:${id}:${sig}`) return null;
  return id;
}

async function qrCheckIn(req, { drive, round, code }) {
  let studentId = parseQr(code);
  if (!studentId) {
    // Fallback: a typed roll number (barcode on ID card)
    const s = await M.Student.findOne({ rollNumber: String(code || '').trim() }).lean();
    studentId = s?._id;
  }
  if (!studentId) throw new HttpError(400, 'Code not recognised. Try the roll number.');
  const pool = await seatingPool(drive, round);
  const s = pool.find((p) => String(p._id) === String(studentId));
  if (!s) throw new HttpError(400, 'This student is not on the list for this drive / round.');
  const now = new Date();
  const d = await M.Drive.findById(drive).lean();
  const r = round ? await M.Round.findById(round).lean() : null;
  const startT = r?.startTime || d?.schedule?.reportingTime;
  let status = 'Present';
  if (startT) {
    const [h, m] = startT.split(':').map(Number);
    const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    if (ist.getHours() * 60 + ist.getMinutes() > h * 60 + (m || 0) + 15) status = 'Late';
  }
  await markAttendance(req, { drive, round, rows: [{ student: s._id, status, checkInTime: now }], method: 'QR' });
  return { student: { _id: s._id, name: s.name, rollNumber: s.rollNumber, department: s.department?.code }, status };
}

async function reviewCorrection(req, id, { decision, remarks }) {
  const c = await M.AttendanceCorrection.findById(id);
  if (!c) throw new HttpError(404, 'Request not found.');
  c.status = decision === 'Approve' ? 'Approved' : 'Rejected';
  c.reviewedBy = req.user._id; c.reviewRemarks = remarks;
  await c.save();
  if (c.status === 'Approved') await M.Attendance.updateOne({ _id: c.attendance }, { status: c.requestedStatus, remarks: `Corrected: ${c.reason}` });
  await notify.send({ req, automatic: true, category: 'Attendance', students: [c.student], drive: c.drive, title: `Attendance correction ${c.status.toLowerCase()}`, message: `Hi {name}, your attendance correction request was ${c.status.toLowerCase()}.${remarks ? ' ' + remarks : ''}` });
  await audit(req, { action: `Correction ${c.status}`, module: 'attendance', entity: 'corrections', entityId: c._id });
  return c;
}

module.exports = { autoAllocate, moveStudent, setAllocationState, roomConflicts, attendanceGrid, markAttendance, lockAttendance, qrToken, qrCheckIn, reviewCorrection, seatingPool };
