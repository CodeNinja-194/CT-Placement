const jwt = require('jsonwebtoken');
const config = require('../config');
const { User } = require('../models');
const { portalOf, SUPER_ROLES, DEPT_SCOPED_ROLES } = require('../constants');
const { HttpError } = require('../utils/http');

// Verifies the JWT and loads the user on every request.
async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.token;
    if (!token) throw new HttpError(401, 'Please sign in to continue.');
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(payload.id).lean();
    if (!user || user.status !== 'Active') throw new HttpError(401, 'Your account is not active.');
    user.portal = portalOf(user.role);
    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return next(new HttpError(401, 'Your session has expired. Please sign in again.'));
    }
    next(err);
  }
}

const requirePortal = (...portals) => (req, res, next) => {
  if (!portals.includes(req.user.portal)) return next(new HttpError(403, 'You do not have access to this area.'));
  next();
};

// THE key security rule: leadership roles are read-only, enforced on the server.
function enforceAdminReadOnly(req, res, next) {
  if (req.user.portal === 'admin' && req.method !== 'GET') {
    return next(new HttpError(403, 'Read-only access: leadership accounts cannot change placement data.'));
  }
  next();
}

// Fine-grained permissions for TPO staff. Empty permissions = full access.
function can(user, module, action = 'view') {
  if (user.portal !== 'tpo') return action === 'view';
  if (SUPER_ROLES.includes(user.role)) return true;
  const perms = user.permissions || {};
  if (!Object.keys(perms).length) return true;
  return Array.isArray(perms[module]) && perms[module].includes(action);
}

const methodAction = { GET: 'view', POST: 'create', PUT: 'edit', PATCH: 'edit', DELETE: 'delete' };

const requirePermission = (module, action) => (req, res, next) => {
  const act = action || methodAction[req.method] || 'view';
  if (req.user.portal === 'tpo' && !can(req.user, module, act)) {
    return next(new HttpError(403, `You do not have "${act}" permission for ${module}.`));
  }
  next();
};

// Department scope filter for HOD / department coordinators.
function deptScope(user, field = 'department') {
  if (user.portal === 'admin' && DEPT_SCOPED_ROLES.includes(user.role)) {
    if (!user.department) return { [field]: null };
    return { [field]: user.department };
  }
  return {};
}

module.exports = { authenticate, requirePortal, enforceAdminReadOnly, requirePermission, can, deptScope };
