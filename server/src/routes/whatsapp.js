const express = require('express');
const { ah, HttpError } = require('../utils/http');
const { requirePermission: P } = require('../middleware/auth');
const { audit, getSettings } = require('../services/core');
const { WhatsAppCampaign, NotificationDelivery, Setting } = require('../models');
const metaClient = require('../services/metaWhatsAppClient');
const templateService = require('../services/whatsappTemplateService');
const campaignService = require('../services/whatsappCampaignService');

const router = express.Router();

/**
 * GET /api/tpo/whatsapp/status
 * Check Meta WhatsApp Cloud API configuration and phone number status.
 * Never exposes access tokens or app secrets.
 */
router.get('/status', P('notifications'), ah(async (req, res) => {
  const configStatus = await metaClient.isConfigured();
  const phoneDetails = await metaClient.getPhoneNumberDetails();
  const cfg = await metaClient.getMetaConfig();

  res.json({
    configured: configStatus.configured,
    enabled: configStatus.enabled,
    missing: configStatus.missing,
    apiVersion: configStatus.apiVersion,
    phoneNumberId: cfg.phoneNumberId ? `${cfg.phoneNumberId.slice(0, 4)}...${cfg.phoneNumberId.slice(-4)}` : null,
    businessAccountId: cfg.businessAccountId ? `${cfg.businessAccountId.slice(0, 4)}...${cfg.businessAccountId.slice(-4)}` : null,
    hasAccessToken: !!cfg.accessToken,
    hasAppSecret: !!cfg.appSecret,
    hasVerifyToken: !!cfg.verifyToken,
    phoneDetails: phoneDetails.configured ? phoneDetails.data : null,
    coexistence: phoneDetails.coexistence || {
      supported: true,
      eligible: true,
      details: 'WhatsApp Business App Coexistence is supported by Meta for Cloud API numbers.',
    },
    webhook: {
      url: `${req.protocol}://${req.get('host')}/api/webhooks/whatsapp`,
      verifyTokenSet: !!cfg.verifyToken,
    },
  });
}));

/**
 * POST /api/tpo/whatsapp/test
 * Sends a real test WhatsApp message to an explicitly provided number.
 */
router.post('/test', P('notifications', 'edit'), ah(async (req, res) => {
  const { to, message, templateName } = req.body;
  if (!to) throw new HttpError(400, 'Recipient mobile number is required.');

  const norm = metaClient.normalizeMobile(to);
  if (!norm.valid) throw new HttpError(400, `Invalid mobile number: ${norm.reason}`);

  const configStatus = await metaClient.isConfigured();
  if (!configStatus.configured) {
    throw new HttpError(400, `Meta Cloud API is not configured. Missing: ${configStatus.missing.join(', ')}`);
  }

  let result;
  try {
    if (templateName) {
      result = await metaClient.sendMessage({
        to: norm.digits,
        type: 'template',
        template: {
          name: templateName,
          language: 'en_US',
        },
      });
    } else {
      const textBody = message || 'Test message from Placement Portal via Meta WhatsApp Cloud API.';
      result = await metaClient.sendMessage({
        to: norm.digits,
        type: 'text',
        text: { body: textBody },
      });
    }

    // Record success in Setting
    await Setting.findOneAndUpdate(
      { key: 'main' },
      {
        'notificationRules.whatsapp.lastSuccessfulTestAt': new Date(),
        'notificationRules.whatsapp.lastTestRecipient': norm.e164,
        'notificationRules.whatsapp.lastError': undefined,
      }
    );

    await audit(req, {
      action: 'Send WhatsApp test message',
      module: 'notifications',
      entity: 'notifications',
      reason: `Sent to ${norm.e164}`,
    });

    res.json({
      success: true,
      to: norm.e164,
      metaMessageId: result.metaMessageId,
      status: result.status,
    });
  } catch (err) {
    await Setting.findOneAndUpdate(
      { key: 'main' },
      { 'notificationRules.whatsapp.lastError': err.message }
    );
    throw new HttpError(502, `Meta API error: ${err.message}`);
  }
}));

/**
 * GET /api/tpo/whatsapp/templates
 * Fetches approved WhatsApp message templates from Meta WABA.
 */
router.get('/templates', P('notifications'), ah(async (req, res) => {
  const result = await templateService.getApprovedTemplates();
  res.json(result);
}));

/**
 * POST /api/tpo/whatsapp/campaigns/preview
 * Previews campaign recipients, exclusion reasons, and rendered template.
 */
router.post('/campaigns/preview', P('notifications'), ah(async (req, res) => {
  const preview = await campaignService.previewCampaign(req.body);
  res.json(preview);
}));

/**
 * POST /api/tpo/whatsapp/campaigns
 * Creates and queues a new WhatsApp campaign.
 */
router.post('/campaigns', P('notifications', 'create'), ah(async (req, res) => {
  const campaign = await campaignService.createCampaign(req, req.body);
  res.json(campaign);
}));

/**
 * GET /api/tpo/whatsapp/campaigns
 * Lists all WhatsApp campaigns.
 */
router.get('/campaigns', P('notifications'), ah(async (req, res) => {
  const query = {};
  if (req.query.status) query.status = req.query.status;
  if (req.query.drive) query.drive = req.query.drive;

  const campaigns = await WhatsAppCampaign.find(query)
    .populate('drive', 'name code jobRole')
    .populate('round', 'name number')
    .populate('company', 'name')
    .sort('-createdAt')
    .limit(100)
    .lean();

  res.json(campaigns);
}));

/**
 * GET /api/tpo/whatsapp/campaigns/:id
 * Fetches campaign details by ID.
 */
router.get('/campaigns/:id', P('notifications'), ah(async (req, res) => {
  const campaign = await WhatsAppCampaign.findById(req.params.id)
    .populate('drive', 'name code jobRole')
    .populate('round', 'name number')
    .populate('company', 'name')
    .lean();

  if (!campaign) throw new HttpError(404, 'Campaign not found.');
  res.json(campaign);
}));

/**
 * POST /api/tpo/whatsapp/campaigns/:id/send
 * Launches or enqueues a draft campaign.
 */
router.post('/campaigns/:id/send', P('notifications', 'edit'), ah(async (req, res) => {
  const campaign = await WhatsAppCampaign.findById(req.params.id);
  if (!campaign) throw new HttpError(404, 'Campaign not found.');
  campaign.status = 'Queued';
  await campaign.save();
  await audit(req, { action: 'Launch WhatsApp campaign', module: 'notifications', entity: 'notifications', entityId: campaign._id });
  res.json(campaign);
}));

/**
 * POST /api/tpo/whatsapp/campaigns/:id/pause
 */
router.post('/campaigns/:id/pause', P('notifications', 'edit'), ah(async (req, res) => {
  const campaign = await campaignService.pauseCampaign(req, req.params.id);
  res.json(campaign);
}));

/**
 * POST /api/tpo/whatsapp/campaigns/:id/resume
 */
router.post('/campaigns/:id/resume', P('notifications', 'edit'), ah(async (req, res) => {
  const campaign = await campaignService.resumeCampaign(req, req.params.id);
  res.json(campaign);
}));

/**
 * POST /api/tpo/whatsapp/campaigns/:id/cancel
 */
router.post('/campaigns/:id/cancel', P('notifications', 'edit'), ah(async (req, res) => {
  const campaign = await campaignService.cancelCampaign(req, req.params.id);
  res.json(campaign);
}));

/**
 * POST /api/tpo/whatsapp/campaigns/:id/retry
 */
router.post('/campaigns/:id/retry', P('notifications', 'edit'), ah(async (req, res) => {
  const result = await campaignService.retryFailedDeliveries(req, req.params.id);
  res.json(result);
}));

/**
 * GET /api/tpo/whatsapp/campaigns/:id/deliveries
 * Lists individual delivery statuses for this campaign.
 */
router.get('/campaigns/:id/deliveries', P('notifications'), ah(async (req, res) => {
  const query = { campaign: req.params.id };
  if (req.query.status) query.status = req.query.status;

  const deliveries = await NotificationDelivery.find(query)
    .populate('student', 'firstName lastName rollNumber collegeEmail mobile')
    .sort('-createdAt')
    .limit(500)
    .lean();

  res.json(deliveries);
}));

module.exports = router;

