const { WhatsAppCampaign, NotificationDelivery, Student } = require('../models');
const metaClient = require('./metaWhatsAppClient');
const templateService = require('./whatsappTemplateService');

/**
 * Reliable MongoDB-backed Background Queue for WhatsApp Bulk Campaigns.
 * Provides rate limiting, concurrency control, resume/pause/cancel support,
 * and zero message loss across application restarts.
 */

class WhatsAppQueueManager {
  constructor() {
    this.isRunning = false;
    this.isProcessing = false;
    this.intervalId = null;
    this.concurrency = 5; // Parallel workers
    this.rateLimitPerSecond = 15; // Safe Meta Cloud API throughput tier
    this.pollIntervalMs = 2000;
  }

  /**
   * Initializes queue workers and recovers any orphaned jobs from past process exits.
   */
  async start() {
    if (this.isRunning) return;
    this.isRunning = true;

    // Recovery on restart: Reset campaigns stuck in 'Processing' back to 'Queued'
    await this.recoverStuckCampaigns();

    this.intervalId = setInterval(() => {
      this.processQueue().catch((err) => {
        console.error('[WhatsAppQueue] Error in processing cycle:', err.message);
      });
    }, this.pollIntervalMs);

    console.log('[WhatsAppQueue] Service started (rate limit: ' + this.rateLimitPerSecond + ' msg/s)');
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
  }

  async recoverStuckCampaigns() {
    try {
      const stuckCampaigns = await WhatsAppCampaign.find({ status: 'Processing' });
      for (const cmp of stuckCampaigns) {
        cmp.status = 'Queued';
        await cmp.save();
        console.log(`[WhatsAppQueue] Recovered interrupted campaign ${cmp.campaignId}`);
      }
    } catch (e) {
      console.error('[WhatsAppQueue] Recovery error:', e.message);
    }
  }

  /**
   * Main Queue processing tick.
   */
  async processQueue() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      // Find the next active Queued campaign
      const now = new Date();
      const campaign = await WhatsAppCampaign.findOne({
        status: { $in: ['Queued', 'Processing'] },
        $or: [{ scheduledAt: null }, { scheduledAt: { $lte: now } }],
      }).sort('createdAt');

      if (!campaign) {
        this.isProcessing = false;
        return;
      }

      // Check if paused or cancelled
      if (campaign.status === 'Paused' || campaign.status === 'Cancelled') {
        this.isProcessing = false;
        return;
      }

      if (campaign.status === 'Queued') {
        campaign.status = 'Processing';
        campaign.startedAt = campaign.startedAt || new Date();
        await campaign.save();
      }

      // Fetch pending deliveries for this campaign
      const batchSize = Math.max(10, this.rateLimitPerSecond * 2);
      const pendingDeliveries = await NotificationDelivery.find({
        campaign: campaign._id,
        channel: 'whatsapp',
        status: { $in: ['Queued', 'Retry'] },
      }).limit(batchSize);

      if (pendingDeliveries.length === 0) {
        // Check if there are any remaining in progress
        const remaining = await NotificationDelivery.countDocuments({
          campaign: campaign._id,
          channel: 'whatsapp',
          status: { $in: ['Queued', 'Retry'] },
        });

        if (remaining === 0) {
          campaign.status = 'Completed';
          campaign.completedAt = new Date();
          await campaign.save();
          console.log(`[WhatsAppQueue] Campaign ${campaign.campaignId} marked Completed`);
        }
        this.isProcessing = false;
        return;
      }

      // Process deliveries in batches with rate-limiting delay
      const delayMs = Math.round(1000 / this.rateLimitPerSecond);
      for (const delivery of pendingDeliveries) {
        // Re-check campaign status before sending each message (in case user paused or cancelled)
        const currentCampaign = await WhatsAppCampaign.findById(campaign._id).select('status').lean();
        if (currentCampaign?.status === 'Paused' || currentCampaign?.status === 'Cancelled') {
          break;
        }

        await this.dispatchSingleDelivery(delivery, campaign);
        await new Promise((res) => setTimeout(res, delayMs));
      }
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Dispatches a single delivery via Meta Cloud API and updates campaign counters.
   */
  async dispatchSingleDelivery(delivery, campaign) {
    // Prevent duplicate send if already has a meta message ID
    if (delivery.metaMessageId && ['Sent', 'Delivered', 'Read'].includes(delivery.status)) {
      return;
    }

    const student = await Student.findById(delivery.student)
      .select('firstName middleName lastName rollNumber mobile whatsappConsent')
      .lean();

    if (!student) {
      delivery.status = 'Failed';
      delivery.failureCode = 'STUDENT_NOT_FOUND';
      delivery.failureReason = 'Student profile missing';
      await delivery.save();
      await WhatsAppCampaign.findByIdAndUpdate(campaign._id, { $inc: { failedCount: 1 } });
      return;
    }

    if (student.whatsappConsent?.status === 'Opted Out') {
      delivery.status = 'Failed';
      delivery.failureCode = 'OPTED_OUT';
      delivery.failureReason = 'Student has opted out of WhatsApp messages';
      await delivery.save();
      await WhatsAppCampaign.findByIdAndUpdate(campaign._id, { $inc: { failedCount: 1 } });
      return;
    }

    const norm = metaClient.normalizeMobile(delivery.to || student.mobile);
    if (!norm.valid) {
      delivery.status = 'Failed';
      delivery.failureCode = 'INVALID_PHONE';
      delivery.failureReason = norm.reason;
      await delivery.save();
      await WhatsAppCampaign.findByIdAndUpdate(campaign._id, { $inc: { failedCount: 1 } });
      return;
    }

    delivery.attempts = (delivery.attempts || 0) + 1;

    try {
      const components = templateService.buildTemplateComponents({
        template: campaign.template,
        parameterValues: campaign.template?.parameterMappings || {},
        student,
        vars: {
          company: campaign.company?.name,
          driveName: campaign.drive?.name,
        },
      });

      const result = await metaClient.sendMessage({
        to: norm.digits,
        type: 'template',
        template: {
          name: campaign.template.name,
          language: campaign.template.language || 'en_US',
          components,
        },
      });

      delivery.status = 'Sent';
      delivery.metaMessageId = result.metaMessageId;
      delivery.providerStatus = result.status;
      delivery.sentAt = new Date();
      delivery.failureCode = undefined;
      delivery.failureReason = undefined;
      delivery.whatsappTemplate = {
        name: campaign.template.name,
        language: campaign.template.language || 'en_US',
        components,
        parameters: campaign.template.parameterMappings,
      };
      await delivery.save();

      await WhatsAppCampaign.findByIdAndUpdate(campaign._id, { $inc: { sentCount: 1 } });
    } catch (err) {
      console.error(`[WhatsAppQueue] Send error for ${delivery.to}:`, err.message);

      // Handle transient rate limit or network errors
      const isTransient = err.code === 429 || err.code === 'META_API_TIMEOUT' || err.status === 503;
      if (isTransient && delivery.attempts < 3) {
        delivery.status = 'Retry';
        delivery.failureCode = String(err.code || 'TRANSIENT_ERROR');
        delivery.failureReason = `Retrying: ${err.message}`;
      } else {
        delivery.status = 'Failed';
        delivery.failureCode = String(err.code || 'META_SEND_FAILED');
        delivery.failureReason = err.message || 'Meta Cloud API rejected message';
        await WhatsAppCampaign.findByIdAndUpdate(campaign._id, { $inc: { failedCount: 1 } });
      }
      await delivery.save();
    }
  }
}

const queueInstance = new WhatsAppQueueManager();

module.exports = queueInstance;

