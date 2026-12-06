const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');
const config = require('./config');
const { errorHandler, HttpError } = require('./utils/http');
const { authenticate, requirePortal, enforceAdminReadOnly } = require('./middleware/auth');
const { getSettings } = require('./services/core');

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({
  limit: '5mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  },
}));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.get('/api/health', (req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));
app.use('/uploads', express.static(config.uploadDir));

// Public webhooks (verified by Meta challenge and HMAC signature, no JWT required)
app.use('/api/webhooks', require('./routes/webhooks'));

app.use('/api/auth', require('./routes/auth'));

// Everything below needs a signed-in user
app.use('/api', authenticate);
app.use('/api/files', require('./routes/files').router);

// Student portal: own data only
app.use('/api/me', requirePortal('student'), require('./routes/student'));

// TPO + Admin: admin is read-only — every non-GET request from an admin account is rejected here.
app.use('/api/r', requirePortal('tpo', 'admin'), enforceAdminReadOnly, require('./routes/resources').router);
app.use('/api/analytics', requirePortal('tpo', 'admin'), enforceAdminReadOnly, require('./routes/analytics'));

// TPO only
app.use('/api/tpo/whatsapp', requirePortal('tpo'), require('./routes/whatsapp'));
app.use('/api/tpo', requirePortal('tpo'), require('./routes/tpo'));
app.use('/api/system', requirePortal('tpo'), require('./routes/system'));

app.use('/api', (req, res, next) => next(new HttpError(404, 'Not found.')));

// Serve the built React app in production
const dist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|uploads).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use(errorHandler);

async function start() {
  await mongoose.connect(config.mongoUri);
  await getSettings();
  // Background: scheduled notifications + auto-open/close registration windows + WhatsApp queue
  const { runScheduled } = require('./services/notify');
  const { Drive } = require('./models');
  const whatsappQueue = require('./services/whatsappQueueService');
  await whatsappQueue.start();

  setInterval(async () => {
    try {
      await runScheduled();
      const now = new Date();
      await Drive.updateMany({ status: 'Published', 'schedule.registrationStart': { $lte: now } }, { status: 'Registration Open' });
      const closing = await Drive.find({ status: 'Registration Open', 'schedule.registrationEnd': { $lt: now } });
      const { setDriveStatus } = require('./services/workflow');
      for (const d of closing) await setDriveStatus(null, d._id, 'close-registration'); // also assigns Round 1 candidates
    } catch (e) { console.error('Scheduler', e.message); }
  }, 60e3);
  app.listen(config.port, () => console.log(`Placement server on http://localhost:${config.port}`));
}

if (require.main === module) start().catch((e) => { console.error(e); process.exit(1); });

module.exports = app;
