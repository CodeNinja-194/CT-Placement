const crypto = require('crypto');
const config = require('../config');
const { NotificationDelivery, WhatsAppCampaign, WhatsAppWebhookEvent, Student } = require('../models');
const { getSettings } = require('./core');

/**
 * Service to verify Meta Webhooks, validate HMAC-SHA256 signatures,
 * deduplicate events, and update delivery statuses in real-time.
 */

/**
 * Verifies Meta Webhook setup challenge (GET request).
 */
async function verifyWebhookChallenge(query) {
  const mode = query['hub.mode'];
  const token = query['hub.verify_token'];
  const challenge = query['hub.challenge'];

  if (mode !== 'subscribe') {
    return { valid: false, status: 400, message: 'Invalid hub.mode' };
  }

  const settings = await getSettings().catch(() => ({}));
  const expectedToken = config.metaWhatsappVerifyToken || settings?.notificationRules?.whatsapp?.verifyToken;

  if (!expectedToken) {
    // If not configured yet, reject with actionable message
    return { valid: false, status: 403, message: 'META_WHATSAPP_VERIFY_TOKEN is not configured on server.' };
  }

  if (token !== expectedToken) {
    return { valid: false, status: 403, message: 'Verification token mismatch' };
  }

  return { valid: true, challenge };
}

/**
 * Validates Meta HMAC-SHA256 signature using the Meta App Secret.
 */
function validateSignature(rawBody, signatureHeader) {
  const appSecret = config.metaWhatsappAppSecret;
  if (!appSecret) {
    // App secret not configured, skip cryptographic check with warning
    return { valid: true, skipped: true, reason: 'META_WHATSAPP_APP_SECRET not set' };
  }

  if (!signatureHeader) {
    return { valid: false, reason: 'Missing X-Hub-Signature-256 header' };
  }

  const parts = signatureHeader.split('=');
  const expectedSignature = parts.length === 2 ? parts[1] : signatureHeader;

  const hmac = crypto.createHmac('sha256', appSecret);
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}));
  const calculatedSignature = hmac.update(payload).digest('hex');

  const matches = crypto.timingSafeEqual(
    Buffer.from(expectedSignature, 'utf-8'),
    Buffer.from(calculatedSignature, 'utf-8')
  );

  return { valid: matches, reason: matches ? null : 'Signature mismatch' };
}

/**
 * Processes incoming Meta Webhook payload (POST request).
 */
async function processWebhookEvent(payload) {
  if (!payload || payload.object !== 'whatsapp_business_account') {
    return { processed: false, reason: 'Not a whatsapp_business_account event' };
  }

  const entries = payload.entry || [];
  let processedStatuses = 0;
  let processedMessages = 0;

  for (const entry of entries) {
    const changes = entry.changes || [];
    for (const change of changes) {
      if (change.field !== 'messages') continue;
      const value = change.value || {};

      // 1. Process Message Status Updates (sent, delivered, read, failed)
      const statuses = value.statuses || [];
      for (const st of statuses) {
        const metaMessageId = st.id;
        const statusName = st.status; // 'sent', 'delivered', 'read', 'failed'
        const timestamp = st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date();
        const eventId = `${metaMessageId}_${statusName}_${st.timestamp || Date.now()}`;

        // Deduplication
        const exists = await WhatsAppWebhookEvent.findOne({ eventId });
        if (exists) continue;

        await WhatsAppWebhookEvent.create({
          eventId,
          metaMessageId,
          recipientId: st.recipient_id,
          status: statusName,
          timestamp,
          rawPayload: st,
          processed: true,
        }).catch(() => null);

        // Correlate with NotificationDelivery
        const delivery = await NotificationDelivery.findOne({ metaMessageId });
        if (delivery) {
          const prevStatus = delivery.status;

          if (statusName === 'delivered') {
            delivery.status = 'Delivered';
            delivery.deliveredAt = timestamp;
            delivery.providerStatus = 'delivered';
          } else if (statusName === 'read') {
            delivery.status = 'Read';
            delivery.readAt = timestamp;
            delivery.providerStatus = 'read';
            if (!delivery.deliveredAt) delivery.deliveredAt = timestamp;
          } else if (statusName === 'failed') {
            delivery.status = 'Failed';
            delivery.providerStatus = 'failed';
            const errObj = (st.errors && st.errors[0]) || {};
            delivery.failureCode = String(errObj.code || 'META_DELIVERY_FAILED');
            delivery.failureReason = errObj.title || errObj.message || 'Message delivery failed';
          } else if (statusName === 'sent') {
            if (delivery.status === 'Queued' || delivery.status === 'Retry') {
              delivery.status = 'Sent';
              delivery.sentAt = timestamp;
            }
          }

          await delivery.save();

          // Update campaign counts if linked
          if (delivery.campaign) {
            const inc = {};
            if (statusName === 'delivered' && prevStatus !== 'Delivered' && prevStatus !== 'Read') {
              inc.deliveredCount = 1;
            } else if (statusName === 'read' && prevStatus !== 'Read') {
              inc.readCount = 1;
              if (prevStatus !== 'Delivered') inc.deliveredCount = 1;
            } else if (statusName === 'failed' && prevStatus !== 'Failed') {
              inc.failedCount = 1;
            }

            if (Object.keys(inc).length > 0) {
              await WhatsAppCampaign.findByIdAndUpdate(delivery.campaign, { $inc: inc }).catch(() => null);
            }
          }

          processedStatuses += 1;
        }
      }

      // 2. Process Inbound Messages (Opt-out keyword handling: STOP, UNSUBSCRIBE, OPTOUT)
      const messages = value.messages || [];
      for (const msg of messages) {
        const text = msg.text?.body?.trim().toUpperCase();
        const from = msg.from; // phone number digits

        if (['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'OPT OUT'].includes(text)) {
          // Identify student by mobile number and record opt-out
          const student = await Student.findOne({
            $or: [
              { mobile: from },
              { mobile: from.replace(/^91/, '') },
              { mobile: `+${from}` },
            ],
          });

          if (student) {
            student.whatsappConsent = {
              status: 'Opted Out',
              optOutTimestamp: new Date(),
              optOutReason: `Inbound keyword: ${text}`,
              consentSource: 'WhatsApp Inbound',
            };
            await student.save();
            console.log(`[WhatsAppWebhook] Student ${student.rollNumber} opted out via inbound message.`);
          }
          processedMessages += 1;
        }
      }
    }
  }

  return { processed: true, processedStatuses, processedMessages };
}

module.exports = {
  verifyWebhookChallenge,
  validateSignature,
  processWebhookEvent,
};

