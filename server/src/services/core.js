const { Counter, AuditLog, Setting } = require('../models');

// Human-friendly sequential codes, e.g. DRV-2026-0007
async function nextCode(prefix, withYear = true) {
  const year = new Date().getFullYear();
  const key = withYear ? `${prefix}-${year}` : prefix;
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { returnDocument: 'after', upsert: true });
  return `${key}-${String(c.seq).padStart(4, '0')}`;
}

const strip = (doc) => {
  if (!doc) return doc;
  const o = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete o.passwordHash;
  delete o.__v;
  return o;
};

async function audit(req, { action, module, entity, entityId, previous, updated, reason, status = 'Success' }) {
  try {
    await AuditLog.create({
      user: req?.user?._id, userName: req?.user?.fullName || 'System', role: req?.user?.role || 'System',
      action, module, entity, entityId: entityId ? String(entityId) : undefined,
      ip: req?.ip, status, previousData: strip(previous), updatedData: strip(updated), reason,
    });
  } catch (e) {
    console.error('Audit failed', e.message);
  }
}

let settingsCache = null;
async function getSettings(fresh = false) {
  if (!settingsCache || fresh) {
    settingsCache = await Setting.findOne({ key: 'main' }).lean();
    if (!settingsCache) settingsCache = (await Setting.create({ key: 'main' })).toObject();
  }
  return settingsCache;
}
const clearSettingsCache = () => { settingsCache = null; };

module.exports = { nextCode, audit, getSettings, clearSettingsCache };
