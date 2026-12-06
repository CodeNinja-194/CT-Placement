/* eslint-disable no-console */
// Creates demo data by running the real workflow: drives, registrations, rooms, attendance, rounds, results, offers.
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('./config');
const M = require('./models');
const { nextCode, getSettings, clearSettingsCache } = require('./services/core');
const W = require('./services/workflow');
const O = require('./services/operations');
const E = require('./services/eligibility');
const { ensureStudentLogin } = require('./services/accounts');

let seedN = 7;
const rand = () => { seedN = (seedN * 16807) % 2147483647; return (seedN - 1) / 2147483646; };
const pick = (a) => a[Math.floor(rand() * a.length)];
const between = (lo, hi, dp = 0) => +(lo + rand() * (hi - lo)).toFixed(dp);
const day = (offset, h = 9) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, 0, 0, 0); return d; };

const FIRST = ['Aarav', 'Aditi', 'Akash', 'Ananya', 'Arjun', 'Bhavya', 'Chetan', 'Deepa', 'Divya', 'Farhan', 'Gaurav', 'Harini', 'Ishaan', 'Jaya', 'Karan', 'Kavya', 'Lakshmi', 'Manoj', 'Meera', 'Nikhil', 'Neha', 'Pooja', 'Pranav', 'Priya', 'Rahul', 'Riya', 'Rohan', 'Sahana', 'Sameer', 'Sneha', 'Tanvi', 'Varun', 'Vidya', 'Yash', 'Zoya'];
const LAST = ['Sharma', 'Rao', 'Iyer', 'Patel', 'Reddy', 'Nair', 'Gupta', 'Singh', 'Kulkarni', 'Menon', 'Das', 'Joshi', 'Khan', 'Shetty', 'Verma'];

async function main() {
  await mongoose.connect(config.mongoUri);
  console.log('Clearing database…');
  await mongoose.connection.dropDatabase();
  clearSettingsCache();

  await M.Setting.create({ key: 'main', general: { collegeName: 'Sunrise Institute of Technology', placementOfficeName: 'Training & Placement Office', placementYear: '2026-27' } });
  await getSettings(true);

  const pwd = await bcrypt.hash('Admin@123', 10);
  const mk = (fullName, username, role, extra = {}) => M.User.create({ fullName, username, email: `${username}@sunrise.edu`, role, passwordHash: pwd, employeeId: `EMP${Math.floor(rand() * 9000 + 1000)}`, ...extra });
  const tpoHead = await mk('Dr. Ramesh Kumar', 'tpo', 'TPO Head', { designation: 'Head – Training & Placement' });
  const officer = await mk('Sunita Menon', 'officer', 'Placement Officer', { designation: 'Placement Officer' });
  await mk('Vikram Joshi', 'executive', 'Placement Executive', { designation: 'Placement Executive', permissions: { dashboard: ['view'], students: ['view'], drives: ['view'], attendance: ['view', 'create', 'edit'], rooms: ['view'], rounds: ['view'], results: ['view'], notifications: ['view'] } });
  await mk('System Admin', 'sysadmin', 'System Administrator');
  await mk('Dr. Anil Deshpande', 'principal', 'Principal');
  await mk('Dr. Kavitha Rao', 'dean', 'Dean');
  await mk('Management Board', 'management', 'Management');
  const req = { user: tpoHead, ip: '127.0.0.1' };

  console.log('Academic setup…');
  const deptDefs = [['CSE', 'Computer Science & Engineering'], ['ECE', 'Electronics & Communication'], ['ME', 'Mechanical Engineering'], ['MBA', 'Business Administration']];
  const depts = {};
  for (const [code, name] of deptDefs) depts[code] = await M.Department.create({ code, name, shortName: code });
  const hodCse = await mk('Dr. Meena Pillai', 'hod.cse', 'HOD', { department: depts.CSE._id, designation: 'HOD – CSE' });
  const hodEce = await mk('Dr. Suresh Babu', 'hod.ece', 'HOD', { department: depts.ECE._id, designation: 'HOD – ECE' });
  await mk('Prof. Arvind Rao', 'coord.cse', 'Department Placement Coordinator', { department: depts.CSE._id });
  await M.Department.updateOne({ _id: depts.CSE._id }, { hod: hodCse._id, hodName: hodCse.fullName, hodEmail: hodCse.email });
  await M.Department.updateOne({ _id: depts.ECE._id }, { hod: hodEce._id, hodName: hodEce.fullName, hodEmail: hodEce.email });

  const progs = {};
  for (const [code, name, deg, dept, yrs] of [['BTECH-CSE', 'B.Tech Computer Science', 'B.Tech', 'CSE', 4], ['BTECH-ECE', 'B.Tech Electronics', 'B.Tech', 'ECE', 4], ['BTECH-ME', 'B.Tech Mechanical', 'B.Tech', 'ME', 4], ['MBA', 'Master of Business Administration', 'MBA', 'MBA', 2]]) {
    progs[dept] = await M.Program.create({ code, name, degreeType: deg, department: depts[dept]._id, durationYears: yrs, startYear: 2010 });
  }
  const gradYear = new Date().getFullYear() + (new Date().getMonth() >= 6 ? 1 : 0);
  const ay = await M.AcademicYear.create({ name: `${gradYear - 1}–${String(gradYear).slice(2)}`, code: `AY${gradYear - 1}${String(gradYear).slice(2)}`, startDate: new Date(`${gradYear - 1}-07-01`), endDate: new Date(`${gradYear}-06-30`), graduationYear: gradYear, eligibleDepartments: Object.values(depts).map((d) => d._id), status: 'Active' });
  const batches = {};
  for (const k of Object.keys(progs)) {
    const yrs = k === 'MBA' ? 2 : 4;
    batches[k] = await M.Batch.create({ code: `${k}-${gradYear}`, name: `${k} ${gradYear - yrs}–${gradYear}`, program: progs[k]._id, department: depts[k]._id, degree: progs[k].degreeType, admissionYear: gradYear - yrs, graduationYear: gradYear, academicYear: ay._id, sections: ['A', 'B'], placementStatus: 'Ongoing' });
  }
  await M.AcademicYear.updateOne({ _id: ay._id }, { placementBatch: batches.CSE._id });

  console.log('Students…');
  const students = [];
  const counts = { CSE: 48, ECE: 30, ME: 24, MBA: 18 };
  let roll = 1;
  for (const [k, n] of Object.entries(counts)) {
    for (let i = 0; i < n; i++) {
      const first = pick(FIRST); const last = pick(LAST);
      const cg = between(6.0, 9.6, 2);
      const backlogs = cg < 6.8 ? Math.floor(rand() * 3) : 0;
      const s = await M.Student.create({
        studentId: await nextCode('STU', false), rollNumber: `${String(gradYear).slice(2)}${k}${String(roll++).padStart(3, '0')}`, registrationNumber: `REG${gradYear}${roll}`,
        firstName: first, lastName: last, dob: new Date(gradYear - 22, Math.floor(rand() * 12), 1 + Math.floor(rand() * 27)), gender: rand() > 0.5 ? 'Female' : 'Male',
        collegeEmail: `${first}.${last}${roll}@sunrise.edu`.toLowerCase(), personalEmail: `${first}${roll}@gmail.com`.toLowerCase(), mobile: `9${Math.floor(rand() * 9e8 + 1e8)}`,
        department: depts[k]._id, program: progs[k]._id, batch: batches[k]._id, degree: progs[k].degreeType, section: rand() > 0.5 ? 'A' : 'B',
        admissionYear: batches[k].admissionYear, graduationYear: gradYear, currentSemester: k === 'MBA' ? 4 : 8, cgpa: cg, percentage: +(cg * 9.5).toFixed(1), attendancePercentage: between(72, 98),
        tenth: { board: pick(['CBSE', 'State Board', 'ICSE']), institution: 'City Public School', passingYear: gradYear - 6, percentage: between(65, 98, 1) },
        twelfth: { board: pick(['CBSE', 'State Board']), institution: 'City PU College', passingYear: gradYear - 4, percentage: between(60, 96, 1) },
        ug: k === 'MBA' ? { institution: 'State University', passingYear: gradYear - 2, percentage: between(58, 85, 1) } : undefined,
        activeBacklogs: backlogs, totalBacklogs: backlogs + (cg < 7.2 ? Math.floor(rand() * 2) : 0),
        skills: { programmingLanguages: k === 'MBA' ? ['Excel'] : pick([['Java', 'Python'], ['C', 'C++'], ['Python', 'SQL'], ['JavaScript', 'Java']]), technical: k === 'ME' ? ['AutoCAD', 'SolidWorks'] : ['Data Structures'], soft: ['Communication', 'Teamwork'] },
        projects: rand() > 0.3 ? [{ name: 'Final year project', description: 'Capstone project', technologies: ['Python'], role: 'Developer', duration: '6 months' }] : [],
        city: pick(['Bengaluru', 'Mysuru', 'Chennai', 'Hyderabad']), state: 'Karnataka',
      });
      await ensureStudentLogin(s);
      if (rand() > 0.15) await M.Resume.create({ student: s._id, name: 'Resume 2026', version: 1, file: '/uploads/sample-resume.pdf', fileName: 'resume.pdf', fileType: 'pdf', fileSize: 120000, isDefault: true });
      students.push(s);
    }
  }
  // A known demo student
  const demo = students[0];
  await M.User.updateOne({ student: demo._id }, { username: 'student', passwordHash: pwd, mustChangePassword: false });

  console.log('Rooms & companies…');
  const rooms = [];
  for (const [num, name, type, cap, comp] of [['LAB-101', 'Programming Lab 1', 'Computer Lab', 40, 36], ['LAB-102', 'Programming Lab 2', 'Computer Lab', 40, 36], ['SH-1', 'Seminar Hall', 'Seminar Hall', 150], ['IR-1', 'Interview Room 1', 'Interview Room', 4], ['IR-2', 'Interview Room 2', 'Interview Room', 4], ['CR-201', 'Classroom 201', 'Classroom', 60]]) {
    rooms.push(await M.Room.create({ roomNumber: num, name, building: num.startsWith('LAB') ? 'CS Block' : 'Main Block', floor: num.includes('2') ? '2' : '1', type, capacity: cap, computerCount: comp, projector: true, internet: true, ac: type !== 'Classroom', powerBackup: true }));
  }
  const companies = {};
  for (const [name, industry, type, hr] of [['Infosys', 'IT Services', 'MNC', 'Priya Nair'], ['TCS', 'IT Services', 'MNC', 'Rohit Mehta'], ['Bosch', 'Automotive', 'MNC', 'Anita George'], ['Zoho', 'Software Products', 'Private', 'Karthik S'], ['Deloitte', 'Consulting', 'MNC', 'Sanjana Kapoor'], ['Razorpay', 'Fintech', 'Startup', 'Aditya Rao'], ['L&T', 'Engineering', 'Public', 'Mahesh Iyer'], ['HDFC Bank', 'Banking', 'Private', 'Neelam Shah']]) {
    companies[name] = await M.Company.create({ name, code: await nextCode('CMP', false), industry, companyType: type, website: `https://www.${name.toLowerCase().replace(/[^a-z]/g, '')}.com`, hr: { name: hr, email: `campus@${name.toLowerCase().replace(/[^a-z]/g, '')}.com`, mobile: '9800000000', designation: 'Campus Recruitment Lead' }, address: { city: 'Bengaluru', state: 'Karnataka', country: 'India' }, internal: { relationshipStatus: 'Active', notes: 'Prefers CSE/ECE. Visits every August.' } });
  }

  const makeDrive = async ({ company, role, ctc, depts: ds, minCgpa, rounds, driveOffset, status = 'Draft', recruitmentType = 'Full-time', noBacklogs = true, regOpen = -10, regClose = -3 }) => {
    const d = await M.Drive.create({
      code: await nextCode('DRV'), name: `${company} Campus Drive ${gradYear}`, company: companies[company]._id, academicYear: ay._id, graduationBatches: ds.map((k) => batches[k]._id),
      driveType: 'On-campus', recruitmentType, jobCategory: ds.includes('MBA') ? 'Business' : (ds.includes('ME') ? 'Core' : 'IT'), jobRole: role, jobTitle: role, employmentType: recruitmentType === 'Internship' ? 'Internship' : 'Full-time', workMode: 'Hybrid', jobLocation: 'Bengaluru', vacancies: 20,
      description: `${company} is hiring ${role}s from the ${gradYear} batch.`,
      package: { ctcType: 'Fixed', annualCtc: ctc, fixed: +(ctc * 0.85).toFixed(2), variable: +(ctc * 0.15).toFixed(2), monthly: Math.round(ctc * 0.85 * 100000 / 12), bondApplicable: false, displayFormat: `₹${ctc} LPA`, stipend: recruitmentType === 'Internship' ? 25000 : undefined },
      schedule: { driveDate: day(driveOffset), reportingDate: day(driveOffset), reportingTime: '09:00', startTime: '09:30', endTime: '17:00', registrationStart: day(regOpen), registrationEnd: day(regClose, 23), mode: 'Physical', venue: 'Main Block', coordinator: officer._id, contactPerson: officer.fullName, contactNumber: '9845000000' },
      eligibility: { departments: ds.map((k) => depts[k]._id), minCgpa, cgpaOperator: '>=', min10: 60, min12: 60, allowActiveBacklogs: !noBacklogs, maxActiveBacklogs: noBacklogs ? 0 : 2, logic: 'AND' },
      registration: { required: true, approvalRequired: false, allowWithdrawal: true, resumeMandatory: true, consentRequired: true, declarationRequired: true },
      instructions: { student: 'Carry your college ID card and two copies of your resume.', dressCode: 'Formal', documentsToCarry: 'ID card, resume (2 copies), mark sheets', idCardRequired: true, reporting: 'Report 30 minutes early.' },
      status, createdBy: tpoHead._id,
    });
    let n = 1;
    for (const [name, type, max, cutoff] of rounds) {
      await M.Round.create({ drive: d._id, number: n, code: `${d.code}-R${n}`, name, type, date: day(driveOffset + n - 1), startTime: n === 1 ? '10:00' : '11:00', endTime: n === 1 ? '11:30' : '16:00', mode: 'Physical', venue: n === 1 ? 'LAB-101' : 'Interview Rooms', maxScore: max, cutoffScore: cutoff, isFinal: n === rounds.length, resultType: 'Score Based' });
      n += 1;
    }
    await M.JobDescription.create({ jdId: await nextCode('JD'), company: companies[company]._id, drive: d._id, title: role, jobRole: role, summary: `Join ${company} as a ${role}.`, responsibilities: 'Build, test and maintain software.\nWork with cross-functional teams.', qualifications: 'B.Tech / MBA', requiredSkills: ['Problem solving'], jobLocation: 'Bengaluru', workMode: 'Hybrid', ctc, selectionProcess: rounds.map((r) => r[0]).join(' → '), status: 'Published' });
    await E.generateForDrive(d._id);
    return M.Drive.findById(d._id).populate('company');
  };

  const regEligible = async (drive, share = 0.8) => {
    const elig = await M.EligibleStudent.find({ drive: drive._id, eligible: true }).lean();
    let ok = 0;
    for (const e of elig) {
      if (rand() > share) continue;
      try { await W.registerStudent(req, { drive, student: e.student, consent: true, declaration: true, source: 'TPO' }); ok++; } catch { /* skip */ }
    }
    return ok;
  };

  const runRound = async (drive, round, passRate) => {
    const rd = await M.Round.findById(round._id);
    const rows = [];
    const att = [];
    for (const c of rd.candidates) {
      const present = rand() > 0.07;
      att.push({ student: c, status: present ? 'Present' : 'Absent' });
      rows.push({ student: c, score: present ? (rand() < passRate ? between(rd.cutoffScore, rd.maxScore) : between(rd.maxScore * 0.2, rd.cutoffScore - 1)) : undefined });
    }
    await O.markAttendance(req, { drive: drive._id, round: rd._id, rows: att });
    await W.saveResults(req, rd._id, rows);
    return W.publishResults(req, rd._id);
  };

  console.log('Drive 1 (completed, offers accepted)…');
  const d1 = await makeDrive({ company: 'Infosys', role: 'Systems Engineer', ctc: 6.5, depts: ['CSE', 'ECE'], minCgpa: 6.5, driveOffset: -30, regOpen: -45, regClose: -33, rounds: [['Online Aptitude Test', 'Aptitude', 100, 55], ['Technical Interview', 'Technical Interview', 50, 30], ['HR Interview', 'HR Interview', 20, 12]] });
  await W.setDriveStatus(req, d1._id, 'publish');
  await M.Drive.updateOne({ _id: d1._id }, { status: 'Registration Open' });
  await regEligible(d1, 0.9);
  await W.setDriveStatus(req, d1._id, 'close-registration');
  await O.autoAllocate(req, { drive: d1._id, round: null, rooms: [rooms[0]._id, rooms[1]._id, rooms[2]._id], mode: 'Roll Number-wise', date: day(-30), startTime: '09:30', endTime: '12:00' });
  await O.setAllocationState(req, d1._id, null, { locked: true, published: true });
  const g1 = await O.attendanceGrid(d1._id, null);
  await O.markAttendance(req, { drive: d1._id, round: null, rows: g1.map((g) => ({ student: g.student._id, status: rand() > 0.06 ? 'Present' : 'Absent' })) });
  for (const rd of await M.Round.find({ drive: d1._id }).sort('number')) await runRound(d1, rd, 0.6);
  await W.finalizeSelections(req, d1._id);
  for (const s of await M.Selection.find({ drive: d1._id, status: 'Selected' })) {
    const o = await W.createOfferFromSelection(req, s._id);
    await W.releaseOffer(req, o._id);
    await M.Offer.updateOne({ _id: o._id }, { offerDate: day(-20) });
    const x = rand();
    if (x < 0.8) await W.respondOffer(req, o._id, { response: 'Accept' });
    else if (x < 0.9) await W.respondOffer(req, o._id, { response: 'Decline', declineReason: 'Accepted another offer' });
  }
  await W.setDriveStatus(req, d1._id, 'complete');

  console.log('Drive 2 (completed, joined)…');
  const d2 = await makeDrive({ company: 'Bosch', role: 'Graduate Engineer Trainee', ctc: 7.2, depts: ['ME', 'ECE'], minCgpa: 7.0, driveOffset: -60, regOpen: -75, regClose: -62, rounds: [['Technical Test', 'Technical MCQ', 60, 32], ['Technical + HR Interview', 'Technical Interview', 40, 24]] });
  await W.setDriveStatus(req, d2._id, 'publish');
  await M.Drive.updateOne({ _id: d2._id }, { status: 'Registration Open' });
  await regEligible(d2, 0.85);
  await W.setDriveStatus(req, d2._id, 'close-registration');
  const g2 = await O.attendanceGrid(d2._id, null);
  await O.markAttendance(req, { drive: d2._id, round: null, rows: g2.map((g) => ({ student: g.student._id, status: 'Present' })) });
  for (const rd of await M.Round.find({ drive: d2._id }).sort('number')) await runRound(d2, rd, 0.55);
  await W.finalizeSelections(req, d2._id);
  for (const s of await M.Selection.find({ drive: d2._id, status: 'Selected' })) {
    const o = await W.createOfferFromSelection(req, s._id);
    await W.releaseOffer(req, o._id);
    await M.Offer.updateOne({ _id: o._id }, { offerDate: day(-50) });
    await W.respondOffer(req, o._id, { response: 'Accept' });
    await W.updateJoining(req, o._id, { joiningStatus: rand() > 0.1 ? 'Joined' : 'Not Joined', notJoinedReason: 'Higher studies' });
  }
  await W.setDriveStatus(req, d2._id, 'complete');

  console.log('Drive 3 (ongoing: round 1 published, round 2 today)…');
  const d3 = await makeDrive({ company: 'Zoho', role: 'Software Developer', ctc: 8.4, depts: ['CSE'], minCgpa: 7.0, driveOffset: -1, regOpen: -12, regClose: -3, rounds: [['Coding Round', 'Coding', 100, 60], ['Advanced Coding', 'Coding', 100, 65], ['Technical Interview', 'Technical Interview', 50, 30], ['HR Interview', 'HR Interview', 20, 12]] });
  await W.setDriveStatus(req, d3._id, 'publish');
  await M.Drive.updateOne({ _id: d3._id }, { status: 'Registration Open' });
  await regEligible(d3, 0.95);
  await W.setDriveStatus(req, d3._id, 'close-registration');
  await O.autoAllocate(req, { drive: d3._id, round: null, rooms: [rooms[0]._id, rooms[1]._id], mode: 'Roll Number-wise', date: day(-1), startTime: '09:30', endTime: '12:00' });
  await O.setAllocationState(req, d3._id, null, { locked: true, published: true });
  const g3 = await O.attendanceGrid(d3._id, null);
  await O.markAttendance(req, { drive: d3._id, round: null, rows: g3.map((g) => ({ student: g.student._id, status: rand() > 0.05 ? 'Present' : 'Absent' })) });
  const r31 = await M.Round.findOne({ drive: d3._id, number: 1 });
  await runRound(d3, r31, 0.55);
  await M.Round.updateOne({ drive: d3._id, number: 2 }, { date: day(0) });

  console.log('Drive 4 (registration open)…');
  const d4 = await makeDrive({ company: 'Deloitte', role: 'Business Analyst', ctc: 9.5, depts: ['MBA', 'CSE'], minCgpa: 7.5, driveOffset: 6, regOpen: -2, regClose: 3, noBacklogs: true, rounds: [['Aptitude & Case Study', 'Aptitude', 100, 60], ['Group Discussion', 'Group Discussion', 20, 12], ['Partner Interview', 'Managerial Interview', 30, 18]] });
  await W.setDriveStatus(req, d4._id, 'publish');
  await regEligible(d4, 0.3);

  console.log('Drive 5 (published, opens soon) & Drive 6 (draft)…');
  const d5 = await makeDrive({ company: 'Razorpay', role: 'Software Engineer Intern', ctc: 12, depts: ['CSE', 'ECE'], minCgpa: 8.0, driveOffset: 14, regOpen: 2, regClose: 9, recruitmentType: 'Internship', rounds: [['Online Coding Test', 'Coding', 100, 70], ['Technical Interview', 'Technical Interview', 50, 32]] });
  await W.setDriveStatus(req, d5._id, 'publish');
  await makeDrive({ company: 'L&T', role: 'Graduate Engineer', ctc: 5.5, depts: ['ME'], minCgpa: 6.5, driveOffset: 21, regOpen: 7, regClose: 15, noBacklogs: false, rounds: [['Written Test', 'Technical MCQ', 100, 50], ['Interview', 'Technical Interview', 50, 28]] });

  // One off-campus placement + a pending correction
  const off = students.find((s) => s.department.equals(depts.MBA._id));
  await M.Placement.create({ placementId: await nextCode('PLC'), student: off._id, department: off.department, batch: off.batch, company: companies['HDFC Bank']._id, academicYear: ay._id, jobRole: 'Relationship Manager', placementType: 'Off-campus', category: 'Full-time', annualCtc: 6.8, offerDate: day(-15), acceptedDate: day(-14), offerStatus: 'Accepted', joiningStatus: 'Pending', verified: true, verifiedBy: tpoHead._id });
  await W.refreshStudentStatus(off._id);
  const someAbs = await M.Attendance.findOne({ drive: d3._id, round: null, status: 'Absent' });
  if (someAbs) await M.AttendanceCorrection.create({ student: someAbs.student, department: someAbs.department, attendance: someAbs._id, drive: d3._id, currentStatus: 'Absent', requestedStatus: 'Present', reason: 'I was present; I checked in late due to bus delay.' });

  // Make sure the demo student has an interesting journey: registered for Zoho + Deloitte
  for (const d of [d4]) { try { await W.registerStudent(req, { drive: d, student: demo._id, consent: true, declaration: true, source: 'TPO', force: true }); } catch { /* already */ } }

  const k = await require('./services/stats').dashboard({}, {});
  console.log('\nDone. Snapshot:', JSON.stringify(k.kpis));
  console.log(`
Logins (password Admin@123 unless noted)
  TPO Office : tpo  (TPO Head)   · officer · executive (restricted) · sysadmin
  Leadership : principal · dean · management · hod.cse · hod.ece · coord.cse
  Student    : student  (also any roll number, default password = roll number)
`);
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
