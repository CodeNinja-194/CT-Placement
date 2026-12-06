// Settings and user management (TPO only)
const express = require('express');
const bcrypt = require('bcryptjs');
const M = require('../models');
const { ah, HttpError } = require('../utils/http');
const { requirePermission: P } = require('../middleware/auth');
const { audit, getSettings, clearSettingsCache } = require('../services/core');
const { TPO_ROLES, ADMIN_ROLES, DEPT_SCOPED_ROLES, SUPER_ROLES, MODULES, ACTIONS } = require('../constants');
const { resetPassword } = require('../services/accounts');

const r = express.Router();

r.get('/settings', P('settings'), ah(async (req, res) => {
  const s = await getSettings(true);
  const safe = JSON.parse(JSON.stringify(s));
  for (const k of ['smtp', 'whatsapp', 'sms']) {
    const o = safe.notificationRules?.[k];
    if (o?.password) o.password = '••••••••';
    if (o?.apiKey) o.apiKey = '••••••••';
  }
  res.json(safe);
}));
r.put('/settings', P('settings', 'edit'), ah(async (req, res) => {
  const before = await getSettings(true);
  const data = { ...req.body };
  delete data._id; delete data.key;
  // Keep secrets when the masked value comes back unchanged
  for (const k of ['smtp', 'whatsapp', 'sms']) {
    const o = data.notificationRules?.[k];
    if (o?.password === '••••••••') o.password = before.notificationRules?.[k]?.password;
    if (o?.apiKey === '••••••••') o.apiKey = before.notificationRules?.[k]?.apiKey;
  }
  const s = await M.Setting.findOneAndUpdate({ key: 'main' }, data, { returnDocument: 'after', upsert: true, runValidators: true });
  clearSettingsCache();
  await audit(req, { action: 'Update settings', module: 'settings', entity: 'settings', entityId: s._id, previous: before, updated: s });
  res.json({ ok: true });
}));
r.post('/settings/test', P('settings', 'edit'), ah(async (req, res) => {
  const notify = require('../services/notify');
  if (req.body.channel === 'whatsapp') {
    const { to, message } = req.body;
    if (!to || !String(message || '').trim()) throw new HttpError(400, 'Enter an international WhatsApp number and a test message.');
    const result = await notify.testWhatsapp({ to, message });
    if (result.status !== 'Sent') throw new HttpError(502, result.failureReason || 'Meta did not accept the WhatsApp message.');
    res.json({ status: 'Accepted by Meta', to, messageId: result.providerMessageId, providerStatus: result.providerStatus });
    return;
  }
  const st = await M.Student.findOne().lean();
  if (!st) throw new HttpError(400, 'Add at least one student to send a test.');
  const n = await notify.send({ req, title: 'Test notification', message: 'This is a test message from the placement portal.', students: [st._id], channels: [req.body.channel] });
  const d = await M.NotificationDelivery.findOne({ notification: n._id }).lean();
  res.json({ status: d?.status, failureReason: d?.failureReason, to: d?.to });
}));

// ---------- Users ----------
r.get('/users/meta', P('users'), ah(async (req, res) => res.json({ tpoRoles: TPO_ROLES, adminRoles: ADMIN_ROLES, deptScoped: DEPT_SCOPED_ROLES, superRoles: SUPER_ROLES, modules: MODULES, actions: ACTIONS })));
r.get('/users', P('users'), ah(async (req, res) => {
  const q = { role: { $ne: 'Student' } };
  if (req.query.search) { const rx = new RegExp(req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); q.$or = [{ fullName: rx }, { username: rx }, { email: rx }, { employeeId: rx }]; }
  if (req.query.role) q.role = req.query.role;
  res.json(await M.User.find(q).populate('department', 'name code').sort('fullName').lean());
}));
const canManage = (req, role) => {
  if (SUPER_ROLES.includes(role) && !SUPER_ROLES.includes(req.user.role)) throw new HttpError(403, 'Only the TPO Head or System Administrator can manage these roles.');
};
r.post('/users', P('users', 'create'), ah(async (req, res) => {
  const { password, confirmPassword, ...data } = req.body;
  if (![...TPO_ROLES, ...ADMIN_ROLES].includes(data.role)) throw new HttpError(400, 'Choose a valid role.');
  canManage(req, data.role);
  if (DEPT_SCOPED_ROLES.includes(data.role) && !data.department) throw new HttpError(400, 'Department is required for this role.');
  if (!password || password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
  if (password !== confirmPassword) throw new HttpError(400, 'Passwords do not match.');
  if (data.permissions && !SUPER_ROLES.includes(req.user.role)) delete data.permissions;
  const u = await M.User.create({ ...data, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true });
  await audit(req, { action: 'Create user', module: 'users', entity: 'users', entityId: u._id, updated: u });
  res.json(u);
}));
r.put('/users/:id', P('users', 'edit'), ah(async (req, res) => {
  const u = await M.User.findById(req.params.id);
  if (!u || u.role === 'Student') throw new HttpError(404, 'User not found.');
  canManage(req, u.role);
  const { password, confirmPassword, passwordHash, ...data } = req.body;
  if (data.role) canManage(req, data.role);
  if (data.permissions && !SUPER_ROLES.includes(req.user.role)) delete data.permissions;
  const before = u.toObject();
  Object.assign(u, data);
  await u.save();
  await audit(req, { action: 'Update user', module: 'users', entity: 'users', entityId: u._id, previous: before, updated: u });
  res.json(u);
}));
r.post('/users/:id/reset-password', P('users', 'edit'), ah(async (req, res) => {
  const u = await M.User.findById(req.params.id);
  canManage(req, u.role);
  const pwd = await resetPassword(u._id, req.body.password);
  await audit(req, { action: 'Reset password', module: 'users', entity: 'users', entityId: u._id });
  res.json({ temporaryPassword: pwd });
}));

module.exports = r;
