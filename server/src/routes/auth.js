const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { User, Student } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { authenticate } = require('../middleware/auth');
const { audit, getSettings } = require('../services/core');
const { portalOf } = require('../constants');

const router = express.Router();

const publicUser = (u) => ({
  _id: u._id, fullName: u.fullName, username: u.username, email: u.email, role: u.role, portal: portalOf(u.role),
  department: u.department, student: u.student, permissions: u.permissions || {}, mustChangePassword: u.mustChangePassword,
});

// Login with username, email or roll number
router.post('/login', ah(async (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier || !password) throw new HttpError(400, 'Enter your username (or roll number) and password.');
  const id = String(identifier).trim().toLowerCase();
  let user = await User.findOne({ $or: [{ username: id }, { email: id }] }).select('+passwordHash');
  if (!user) {
    const s = await Student.findOne({ rollNumber: new RegExp(`^${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }).lean();
    if (s?.user) user = await User.findById(s.user).select('+passwordHash');
  }
  if (!user) throw new HttpError(401, 'Username or password is incorrect.');
  if (user.status !== 'Active') throw new HttpError(403, 'Your account is inactive. Please contact the TPO office.');
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(423, 'Too many failed attempts. Try again in 15 minutes.');
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    user.failedLogins = (user.failedLogins || 0) + 1;
    if (user.failedLogins >= 5) { user.lockedUntil = new Date(Date.now() + 15 * 60e3); user.failedLogins = 0; }
    await user.save();
    await audit({ ip: req.ip, user: { _id: user._id, fullName: user.fullName, role: user.role } }, { action: 'Login failed', module: 'auth', entity: 'users', entityId: user._id, status: 'Failed' });
    throw new HttpError(401, 'Username or password is incorrect.');
  }
  user.failedLogins = 0; user.lockedUntil = undefined; user.lastLogin = new Date();
  await user.save();
  const token = jwt.sign({ id: user._id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  await audit({ ip: req.ip, user }, { action: 'Login', module: 'auth', entity: 'users', entityId: user._id });
  res.json({ token, user: publicUser(user) });
}));

router.get('/me', authenticate, ah(async (req, res) => {
  const settings = await getSettings();
  res.json({ user: publicUser(req.user), college: { name: settings.general?.collegeName, office: settings.general?.placementOfficeName, logo: settings.general?.collegeLogo } });
}));

router.post('/logout', authenticate, ah(async (req, res) => {
  await audit(req, { action: 'Logout', module: 'auth', entity: 'users', entityId: req.user._id });
  res.json({ ok: true });
}));

router.post('/change-password', authenticate, ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) throw new HttpError(400, 'New password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) throw new HttpError(400, 'Use at least one letter and one number.');
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(currentPassword || '', user.passwordHash))) throw new HttpError(400, 'Current password is incorrect.');
  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.mustChangePassword = false;
  await user.save();
  await audit(req, { action: 'Change password', module: 'auth', entity: 'users', entityId: user._id });
  res.json({ ok: true });
}));

router.get('/public', ah(async (req, res) => {
  const s = await getSettings();
  res.json({ name: s.general?.collegeName, office: s.general?.placementOfficeName, logo: s.general?.collegeLogo });
}));

module.exports = router;
