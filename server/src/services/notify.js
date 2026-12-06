const nodemailer = require('nodemailer');
const { Notification, NotificationDelivery, Student, Registration, RoundResult, Selection, EligibleStudent, Attendance } = require('../models');
const { nextCode, getSettings } = require('./core');

// Fills {placeholders} in templates
const fill = (text, vars) => String(text || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

let transporterKey = null;
let transporter = null;
function mailer(smtp) {
  if (!smtp?.host) return null;
  const key = JSON.stringify(smtp);
  if (key !== transporterKey) {
    transporter = nodemailer.createTransport({ host: smtp.host, port: smtp.port || 587, secure: !!smtp.secure, auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined });
    transporterKey = key;
  }
  return transporter;
}

// Channel senders. WhatsApp / SMS are pluggable — "Simulated" logs instead of sending.
const senders = {
  async email(d, settings) {
    const t = mailer(settings.notificationRules?.smtp);
    if (!d.to) return { status: 'Failed', failureReason: 'No email address on file' };
    if (!t) { console.log(`[email:simulated] to=${d.to} :: ${d.title}`); return { status: 'Sent' }; }
    await t.sendMail({ from: settings.notificationRules.smtp.from || settings.notificationRules.smtp.user, to: d.to, subject: d.title, text: d.message });
    return { status: 'Delivered' };
  },
  async whatsapp(d, settings) {
    if (!d.to) return { status: 'Failed', failureReason: 'No mobile number on file' };
    const metaClient = require('./metaWhatsAppClient');
    const norm = metaClient.normalizeMobile(d.to);
    if (!norm.valid) return { status: 'Failed', failureReason: norm.reason };

    const configStatus = await metaClient.isConfigured();
    if (!configStatus.configured) {
      return { status: 'Failed', failureReason: `Meta WhatsApp Cloud API is not configured (${configStatus.missing.join(', ')})` };
    }

    try {
      const result = await metaClient.sendMessage({
        to: norm.digits,
        type: 'text',
        text: { body: d.message },
      });
      return {
        status: 'Sent',
        providerMessageId: result.metaMessageId,
        providerStatus: result.status,
      };
    } catch (err) {
      return {
        status: 'Failed',
        failureReason: err.message || 'Meta Cloud API rejected message',
      };
    }
  },
  async sms(d, settings) {
    if (!d.to) return { status: 'Failed', failureReason: 'No mobile number on file' };
    const p = settings.notificationRules?.sms?.provider || 'Simulated';
    console.log(`[sms:${p}] to=${d.to} :: ${d.message.slice(0, 80)}`);
    return { status: 'Sent' };
  },
  async portal() { return { status: 'Delivered' }; },
};

async function deliver(delivery, settings) {
  try {
    delivery.attempts += 1;
    const r = await senders[delivery.channel](delivery, settings);
    delivery.status = r.status; delivery.failureReason = r.failureReason;
  } catch (e) {
    delivery.status = delivery.attempts < (settings.notificationRules?.retryLimit || 3) ? 'Retry' : 'Failed';
    delivery.failureReason = e.message;
  }
  await delivery.save();
  return delivery;
}

/**
 * Sends a notification to a list of students on the chosen channels.
 * message supports {name}, {rollNumber} and any vars passed in.
 */
async function send({ req, title, category = 'General', message, emailSubject, emailBody, whatsappMessage, students, channels, drive, round, company, recipientGroup, automatic = false, vars = {}, perStudentVars = {}, scheduledAt }) {
  const settings = await getSettings();
  if (automatic && settings.notificationRules?.autoNotifications === false) return null;
  const ch = (channels && channels.length) ? channels : (settings.notificationRules?.defaultChannels || ['portal']);
  const list = await Student.find({ _id: { $in: students || [] } }).select('firstName middleName lastName rollNumber collegeEmail personalEmail mobile department').lean();
  const n = await Notification.create({
    notificationId: await nextCode('NTF'), title, category, company, drive, round,
    recipientGroup, recipientCount: list.length, recipientIds: list.map((s) => s._id), channels: ch, message, emailSubject, emailBody, whatsappMessage,
    scheduledAt, status: scheduledAt && new Date(scheduledAt) > new Date() ? 'Scheduled' : 'Sending', automatic,
    sentBy: req?.user?._id, sentByName: req?.user?.fullName || 'System',
  });
  if (n.status === 'Scheduled') return n;
  await dispatch(n, list, { message, emailSubject, emailBody, whatsappMessage, title, vars, perStudentVars }, settings);
  return n;
}

async function dispatch(n, list, content, settings) {
  let failed = 0;
  for (const s of list) {
    const v = { ...content.vars, ...(content.perStudentVars?.[String(s._id)] || {}), name: [s.firstName, s.lastName].filter(Boolean).join(' '), rollNumber: s.rollNumber };
    for (const channel of n.channels) {
      const d = new NotificationDelivery({
        notification: n._id, student: s._id, department: s.department, channel,
        to: channel === 'email' ? (s.collegeEmail || s.personalEmail) : (channel === 'portal' ? undefined : s.mobile),
        title: fill(channel === 'email' ? (content.emailSubject || content.title) : content.title, v),
        message: fill(channel === 'email' ? (content.emailBody || content.message) : channel === 'whatsapp' ? (content.whatsappMessage || content.message) : content.message, v),
      });
      await deliver(d, settings);
      if (d.status === 'Failed') failed += 1;
    }
  }
  n.status = failed === 0 ? 'Sent' : (failed < list.length * n.channels.length ? 'Partially Failed' : 'Failed');
  await n.save();
}

// Sends scheduled notifications whose time has come (called on an interval).
async function runScheduled() {
  const settings = await getSettings();
  const due = await Notification.find({ status: 'Scheduled', scheduledAt: { $lte: new Date() } });
  for (const n of due) {
    const ids = n.recipientIds || [];
    const list = await Student.find({ _id: { $in: ids } }).lean();
    n.status = 'Sending'; await n.save();
    await dispatch(n, list, { title: n.title, message: n.message, emailSubject: n.emailSubject, emailBody: n.emailBody, whatsappMessage: n.whatsappMessage, vars: {} }, settings);
  }
}

async function retryFailed(notificationId) {
  const settings = await getSettings();
  const list = await NotificationDelivery.find({ notification: notificationId, status: { $in: ['Failed', 'Retry'] } });
  for (const d of list) await deliver(d, settings);
  return list.length;
}

async function testWhatsapp({ to, message }) {
  const metaClient = require('./metaWhatsAppClient');
  const norm = metaClient.normalizeMobile(to);
  if (!norm.valid) return { status: 'Failed', failureReason: norm.reason };

  const configStatus = await metaClient.isConfigured();
  if (!configStatus.configured) {
    return { status: 'Failed', failureReason: `Meta WhatsApp Cloud API is not configured (${configStatus.missing.join(', ')})` };
  }

  try {
    const result = await metaClient.sendMessage({
      to: norm.digits,
      type: 'text',
      text: { body: message || 'Test message from Placement Portal via Meta WhatsApp Cloud API.' },
    });
    return {
      status: 'Sent',
      providerMessageId: result.metaMessageId,
      providerStatus: result.status,
    };
  } catch (err) {
    return {
      status: 'Failed',
      failureReason: err.message,
    };
  }
}

// Resolves recipient groups from the Notification form
async function resolveRecipients({ group, drive, round, departments, batches, students }) {
  let ids = [];
  const q = { status: 'Active' };
  switch (group) {
    case 'All Students': ids = (await Student.find(q).select('_id').lean()).map((s) => s._id); break;
    case 'Eligible Students': ids = (await EligibleStudent.find({ drive, eligible: true }).select('student').lean()).map((r) => r.student); break;
    case 'Registered Students': ids = (await Registration.find({ drive, status: { $in: ['Registered', 'Approved'] } }).select('student').lean()).map((r) => r.student); break;
    case 'Appeared Students': ids = (await Attendance.find({ drive, ...(round ? { round } : {}), status: { $in: ['Present', 'Late'] } }).select('student').lean()).map((r) => r.student); break;
    case 'Qualified Students': ids = (await RoundResult.find({ round, result: 'Qualified' }).select('student').lean()).map((r) => r.student); break;
    case 'Rejected Students': ids = (await RoundResult.find({ round, result: { $in: ['Not Qualified', 'Absent'] } }).select('student').lean()).map((r) => r.student); break;
    case 'Selected Students': ids = (await Selection.find({ drive, status: 'Selected' }).select('student').lean()).map((r) => r.student); break;
    case 'Department': ids = (await Student.find({ ...q, department: { $in: departments || [] } }).select('_id').lean()).map((s) => s._id); break;
    case 'Batch': ids = (await Student.find({ ...q, batch: { $in: batches || [] } }).select('_id').lean()).map((s) => s._id); break;
    case 'Custom Student List': ids = students || []; break;
    default: ids = [];
  }
  if (departments?.length && group !== 'Department') {
    const allowed = new Set((await Student.find({ _id: { $in: ids }, department: { $in: departments } }).select('_id').lean()).map((s) => String(s._id)));
    ids = ids.filter((i) => allowed.has(String(i)));
  }
  return [...new Set(ids.map(String))];
}

module.exports = { send, retryFailed, resolveRecipients, runScheduled, fill, testWhatsapp };
