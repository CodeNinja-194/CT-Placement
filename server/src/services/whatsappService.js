const { NotificationDelivery } = require('../models');
const metaClient = require('./metaWhatsAppClient');
const templateService = require('./whatsappTemplateService');

/**
 * Service for sending individual WhatsApp messages via direct Meta Cloud API.
 * Ensures strict student consent verification, mobile number normalization,
 * and delivery status updates.
 */

/**
 * Sends a single WhatsApp delivery record.
 * Supports both template-based messages and customer-service-window text messages.
 */
async function sendDelivery(delivery, { template, parameterValues = {}, vars = {}, student = {} } = {}) {
  if (!delivery) throw new Error('Delivery record is required.');

  // Idempotency check: If already sent with a provider message ID, do not re-send
  if (delivery.metaMessageId && ['Sent', 'Delivered', 'Read'].includes(delivery.status)) {
    return {
      skipped: true,
      reason: 'Already sent to Meta',
      metaMessageId: delivery.metaMessageId,
      status: delivery.status,
    };
  }

  // Verify mobile number format
  const norm = metaClient.normalizeMobile(delivery.to);
  if (!norm.valid) {
    delivery.status = 'Failed';
    delivery.failureCode = 'INVALID_PHONE_NUMBER';
    delivery.failureReason = norm.reason;
    await delivery.save();
    return { success: false, delivery };
  }

  // Check student consent if student object is supplied
  if (student?.whatsappConsent?.status === 'Opted Out') {
    delivery.status = 'Failed';
    delivery.failureCode = 'STUDENT_OPTED_OUT';
    delivery.failureReason = 'Student has opted out of WhatsApp placement messages.';
    await delivery.save();
    return { success: false, delivery };
  }

  delivery.attempts = (delivery.attempts || 0) + 1;

  try {
    let sendResult;

    if (template?.name) {
      // Construct official Meta template payload
      const components = templateService.buildTemplateComponents({
        template,
        parameterValues,
        student,
        vars,
      });

      sendResult = await metaClient.sendMessage({
        to: norm.digits,
        type: 'template',
        template: {
          name: template.name,
          language: template.language || 'en_US',
          components,
        },
      });

      delivery.whatsappTemplate = {
        name: template.name,
        language: template.language || 'en_US',
        components,
        parameters: parameterValues,
      };
    } else {
      // Free-text message (for direct notifications or student-initiated replies)
      sendResult = await metaClient.sendMessage({
        to: norm.digits,
        type: 'text',
        text: {
          body: delivery.message || 'Notification from Placement Office',
        },
      });
    }

    delivery.status = 'Sent';
    delivery.metaMessageId = sendResult.metaMessageId;
    delivery.providerStatus = sendResult.status;
    delivery.sentAt = new Date();
    delivery.failureCode = undefined;
    delivery.failureReason = undefined;
    await delivery.save();

    return {
      success: true,
      metaMessageId: sendResult.metaMessageId,
      status: 'Sent',
      delivery,
    };
  } catch (err) {
    delivery.status = 'Failed';
    delivery.failureCode = String(err.code || 'META_API_ERROR');
    delivery.failureReason = err.message || 'Failed to send message via Meta Cloud API';
    await delivery.save();

    return {
      success: false,
      error: err,
      delivery,
    };
  }
}

module.exports = {
  sendDelivery,
};

