const mongoose = require('mongoose');
const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;
const { NOTIFY_CATEGORIES, DELIVERY_STATUS } = require('../constants');

const NotificationSchema = new Schema({
  notificationId: { type: String, unique: true },
  title: { type: String, required: true },
  category: { type: String, enum: NOTIFY_CATEGORIES, default: 'General' },
  company: { type: ObjectId, ref: 'Company' },
  drive: { type: ObjectId, ref: 'Drive' },
  round: { type: ObjectId, ref: 'Round' },
  recipientGroup: String,
  recipientCount: Number,
  recipientIds: [{ type: ObjectId, ref: 'Student' }], // kept for scheduled sends
  channels: [String], // portal, email, whatsapp, sms
  message: String,
  emailSubject: String,
  emailBody: String,
  whatsappMessage: String,
  scheduledAt: Date,
  status: { type: String, enum: ['Draft', 'Scheduled', 'Sending', 'Sent', 'Partially Failed', 'Failed'], default: 'Sent' },
  automatic: { type: Boolean, default: false },
  sentBy: { type: ObjectId, ref: 'User' },
  sentByName: String,
}, { timestamps: true });

const DeliverySchema = new Schema({
  notification: { type: ObjectId, ref: 'Notification', required: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  channel: { type: String, enum: ['portal', 'email', 'whatsapp', 'sms'], required: true },
  to: String,
  title: String,
  message: String,
  status: { type: String, enum: DELIVERY_STATUS, default: 'Queued' },
  failureReason: String,
  attempts: { type: Number, default: 0 },
  sentAt: Date,
  deliveredAt: Date,
  readAt: Date,

  // WhatsApp specific delivery metadata
  campaign: { type: ObjectId, ref: 'WhatsAppCampaign' },
  metaMessageId: { type: String },
  providerStatus: String,
  failureCode: String,
  failureDescription: String,
  whatsappTemplate: {
    name: String,
    language: String,
    components: Array,
    parameters: Schema.Types.Mixed,
  },
  idempotencyKey: { type: String },
}, { timestamps: true });

DeliverySchema.index({ student: 1, channel: 1, createdAt: -1 });
DeliverySchema.index({ campaign: 1, status: 1 });
DeliverySchema.index({ notification: 1, channel: 1 });
DeliverySchema.index({ metaMessageId: 1 }, { sparse: true });
DeliverySchema.index({ idempotencyKey: 1 }, { sparse: true });

const WhatsAppCampaignSchema = new Schema({
  campaignId: { type: String, unique: true },
  title: { type: String, required: true },
  notification: { type: ObjectId, ref: 'Notification' },
  drive: { type: ObjectId, ref: 'Drive' },
  round: { type: ObjectId, ref: 'Round' },
  company: { type: ObjectId, ref: 'Company' },
  template: {
    name: { type: String, required: true },
    language: { type: String, default: 'en_US' },
    category: String,
    components: Array,
    parameterMappings: Schema.Types.Mixed,
    sampleRendered: String,
  },
  recipientGroup: { type: String, required: true },
  recipientFilters: { type: Schema.Types.Mixed, default: () => ({}) },
  recipientCount: { type: Number, default: 0 },
  eligibleCount: { type: Number, default: 0 },
  excludedCount: { type: Number, default: 0 },
  exclusionBreakdown: {
    missingMobile: { type: Number, default: 0 },
    noConsentOrOptedOut: { type: Number, default: 0 },
    inactive: { type: Number, default: 0 },
    duplicates: { type: Number, default: 0 },
  },
  queuedCount: { type: Number, default: 0 },
  sentCount: { type: Number, default: 0 },
  deliveredCount: { type: Number, default: 0 },
  readCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['Draft', 'Queued', 'Processing', 'Paused', 'Completed', 'Cancelled', 'Failed'],
    default: 'Draft',
  },
  scheduledAt: Date,
  startedAt: Date,
  completedAt: Date,
  pausedAt: Date,
  errorMessage: String,
  createdBy: { type: ObjectId, ref: 'User' },
  createdByName: String,
}, { timestamps: true });

WhatsAppCampaignSchema.index({ status: 1, scheduledAt: 1 });
WhatsAppCampaignSchema.index({ drive: 1, createdAt: -1 });

const WhatsAppWebhookEventSchema = new Schema({
  eventId: { type: String, unique: true, required: true },
  metaMessageId: { type: String, index: true },
  recipientId: String,
  status: String,
  timestamp: Date,
  rawPayload: Schema.Types.Mixed,
  processed: { type: Boolean, default: false },
  error: String,
}, { timestamps: true });

module.exports = {
  Notification: mongoose.model('Notification', NotificationSchema),
  NotificationDelivery: mongoose.model('NotificationDelivery', DeliverySchema),
  WhatsAppCampaign: mongoose.model('WhatsAppCampaign', WhatsAppCampaignSchema),
  WhatsAppWebhookEvent: mongoose.model('WhatsAppWebhookEvent', WhatsAppWebhookEventSchema),
};
