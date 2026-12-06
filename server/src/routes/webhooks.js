const express = require('express');
const { ah } = require('../utils/http');
const webhookService = require('../services/whatsappWebhookService');

const router = express.Router();

/**
 * Public Webhook endpoint for Meta WhatsApp Cloud API.
 * 
 * GET /api/webhooks/whatsapp:
 * Responds to Meta verification challenge when registering webhook URL.
 */
router.get('/whatsapp', ah(async (req, res) => {
  const check = await webhookService.verifyWebhookChallenge(req.query);
  if (!check.valid) {
    return res.status(check.status || 403).send(check.message);
  }
  // Meta expects the plain challenge string in response body with 200 OK
  return res.status(200).send(check.challenge);
}));

/**
 * POST /api/webhooks/whatsapp:
 * Receives real-time delivery statuses (sent, delivered, read, failed)
 * and inbound messages from Meta Cloud API.
 */
router.post('/whatsapp', ah(async (req, res) => {
  // Validate HMAC signature if app secret is configured
  const sig = req.headers['x-hub-signature-256'];
  const sigValidation = webhookService.validateSignature(req.rawBody, sig);
  if (!sigValidation.valid) {
    console.warn('[WhatsAppWebhook] Signature validation failed:', sigValidation.reason);
    return res.status(403).json({ error: 'Invalid signature' });
  }

  // Process asynchronously and acknowledge immediately to Meta
  webhookService.processWebhookEvent(req.body).catch((err) => {
    console.error('[WhatsAppWebhook] Processing error:', err.message);
  });

  // Meta requires a 200 OK fast response
  return res.status(200).json({ status: 'EVENT_RECEIVED' });
}));

module.exports = router;

