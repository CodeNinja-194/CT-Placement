const bcrypt = require('bcryptjs');
const { User, Student } = require('../models');

// Default student password: roll number (forced change on first login)
async function ensureStudentLogin(student, password) {
  const username = String(student.rollNumber).toLowerCase();
  let user = await User.findOne({ $or: [{ student: student._id }, { username }] });
  if (!user) {
    user = await User.create({
      fullName: [student.firstName, student.lastName].filter(Boolean).join(' '),
      username, email: student.collegeEmail || student.personalEmail, mobile: student.mobile,
      department: student.department, role: 'Student', student: student._id,
      passwordHash: await bcrypt.hash(password || String(student.rollNumber), 10), mustChangePassword: true,
    });
  }
  if (!student.user || String(student.user) !== String(user._id)) await Student.updateOne({ _id: student._id }, { user: user._id });
  return user;
}

async function resetPassword(userId, password) {
  const user = await User.findById(userId);
  const student = user.student ? await Student.findById(user.student).lean() : null;
  const pwd = password || (student ? String(student.rollNumber) : 'Welcome@123');
  user.passwordHash = await bcrypt.hash(pwd, 10);
  user.mustChangePassword = true;
  user.failedLogins = 0; user.lockedUntil = undefined;
  await user.save();
  return pwd;
}

module.exports = { ensureStudentLogin, resetPassword };
