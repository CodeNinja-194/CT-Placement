const { WhatsAppCampaign, Notification, NotificationDelivery, Drive, Company, Round } = require('../models');
const { nextCode, audit } = require('./core');
const recipientService = require('./whatsappRecipientService');
const templateService = require('./whatsappTemplateService');

/**
 * Service for WhatsApp Campaign lifecycle management.
 */

async function previewCampaign({
  recipientGroup,
  drive,
  round,
  departments,
  batches,
  students,
  placementFilter,
  template,
  parameterValues = {},
}) {
  const studentIds = await recipientService.resolveStudents({
    group: recipientGroup,
    drive,
    round,
    departments,
    batches,
    students,
    placementFilter,
  });

  const auditResult = await recipientService.auditAndFilterRecipients(studentIds);

  let sampleRendered = '';
  if (template) {
    sampleRendered = templateService.renderTemplatePreview({
      template,
      parameterValues,
      sampleStudent: auditResult.sampleEligible[0] || {},
    });
  }

  return {
    recipientGroup,
    totalMatching: auditResult.totalMatching,
    eligibleCount: auditResult.eligibleCount,
    excludedCount: auditResult.excluded.length,
    exclusionBreakdown: auditResult.breakdown,
    sampleEligible: auditResult.sampleEligible,
    sampleRendered,
  };
}

async function createCampaign(req, {
  title,
  drive,
  round,
  company,
  template,
  recipientGroup,
  recipientFilters = {},
  parameterValues = {},
  scheduledAt,
  sendNow = true,
}) {
  if (!title) throw new Error('Campaign title is required.');
  if (!template?.name) throw new Error('WhatsApp template is required.');

  // Resolve recipients
  const studentIds = await recipientService.resolveStudents({
    group: recipientGroup,
    drive,
    round,
    departments: recipientFilters.departments,
    batches: recipientFilters.batches,
    students: recipientFilters.students,
    placementFilter: recipientFilters.placementFilter,
  });

  const auditResult = await recipientService.auditAndFilterRecipients(studentIds);
  if (auditResult.eligibleCount === 0) {
    throw new Error('No eligible students with valid WhatsApp numbers found for this campaign.');
  }

  const campaignId = await nextCode('WAC');

  // Load drive / company for context
  const driveDoc = drive ? await Drive.findById(drive).populate('company').lean() : null;
  const companyDoc = company ? await Company.findById(company).lean() : (driveDoc?.company || null);
  const roundDoc = round ? await Round.findById(round).lean() : null;

  // Render sample
  const sampleRendered = templateService.renderTemplatePreview({
    template,
    parameterValues,
    sampleStudent: auditResult.sampleEligible[0] || {},
  });

  // Create unified Notification record
  const notification = await Notification.create({
    notificationId: await nextCode('NTF'),
    title: `[WhatsApp] ${title}`,
    category: 'General',
    company: companyDoc?._id,
    drive: driveDoc?._id,
    round: roundDoc?._id,
    recipientGroup,
    recipientCount: auditResult.eligibleCount,
    recipientIds: auditResult.eligibleStudents.map((s) => s._id),
    channels: ['whatsapp'],
    message: sampleRendered,
    whatsappMessage: sampleRendered,
    scheduledAt: !sendNow && scheduledAt ? new Date(scheduledAt) : undefined,
    status: !sendNow && scheduledAt ? 'Scheduled' : 'Sending',
    automatic: false,
    sentBy: req.user?._id,
    sentByName: req.user?.fullName || 'TPO Officer',
  });

  // Create Campaign document
  const campaign = await WhatsAppCampaign.create({
    campaignId,
    title,
    notification: notification._id,
    drive: driveDoc?._id,
    round: roundDoc?._id,
    company: companyDoc?._id,
    template: {
      name: template.name,
      language: template.language || 'en_US',
      category: template.category,
      components: template.components,
      parameterMappings: parameterValues,
      sampleRendered,
    },
    recipientGroup,
    recipientFilters,
    recipientCount: auditResult.totalMatching,
    eligibleCount: auditResult.eligibleCount,
    excludedCount: auditResult.excluded.length,
    exclusionBreakdown: auditResult.breakdown,
    queuedCount: auditResult.eligibleCount,
    sentCount: 0,
    deliveredCount: 0,
    readCount: 0,
    failedCount: 0,
    status: !sendNow && scheduledAt ? 'Draft' : 'Queued',
    scheduledAt: !sendNow && scheduledAt ? new Date(scheduledAt) : undefined,
    createdBy: req.user?._id,
    createdByName: req.user?.fullName || 'TPO Officer',
  });

  // Create queued deliveries for each eligible student
  const deliveriesToInsert = auditResult.eligibleStudents.map((student) => ({
    notification: notification._id,
    student: student._id,
    department: student.department?._id || student.department,
    channel: 'whatsapp',
    to: student.normalizedMobile,
    title,
    message: sampleRendered,
    status: 'Queued',
    campaign: campaign._id,
    whatsappTemplate: {
      name: template.name,
      language: template.language || 'en_US',
      components: template.components,
      parameters: parameterValues,
    },
    idempotencyKey: `cmp_${campaignId}_${student._id}`,
  }));

  if (deliveriesToInsert.length > 0) {
    await NotificationDelivery.insertMany(deliveriesToInsert);
  }

  await audit(req, {
    action: 'Create WhatsApp campaign',
    module: 'notifications',
    entity: 'notifications',
    entityId: campaign._id,
    reason: `${campaign.campaignId}: ${auditResult.eligibleCount} recipients queued`,
  });

  return campaign;
}

async function pauseCampaign(req, campaignId) {
  const campaign = await WhatsAppCampaign.findById(campaignId);
  if (!campaign) throw new Error('Campaign not found.');
  if (['Completed', 'Cancelled'].includes(campaign.status)) {
    throw new Error(`Cannot pause a campaign that is ${campaign.status}.`);
  }
  campaign.status = 'Paused';
  campaign.pausedAt = new Date();
  await campaign.save();
  await audit(req, { action: 'Pause WhatsApp campaign', module: 'notifications', entity: 'notifications', entityId: campaign._id });
  return campaign;
}

async function resumeCampaign(req, campaignId) {
  const campaign = await WhatsAppCampaign.findById(campaignId);
  if (!campaign) throw new Error('Campaign not found.');
  if (campaign.status !== 'Paused' && campaign.status !== 'Draft') {
    throw new Error(`Cannot resume a campaign that is ${campaign.status}.`);
  }
  campaign.status = 'Queued';
  await campaign.save();
  await audit(req, { action: 'Resume WhatsApp campaign', module: 'notifications', entity: 'notifications', entityId: campaign._id });
  return campaign;
}

async function cancelCampaign(req, campaignId) {
  const campaign = await WhatsAppCampaign.findById(campaignId);
  if (!campaign) throw new Error('Campaign not found.');
  campaign.status = 'Cancelled';
  await campaign.save();

  // Cancel any still-queued deliveries
  await NotificationDelivery.updateMany(
    { campaign: campaign._id, status: { $in: ['Queued', 'Retry'] } },
    { status: 'Failed', failureReason: 'Campaign was cancelled by TPO' }
  );

  await audit(req, { action: 'Cancel WhatsApp campaign', module: 'notifications', entity: 'notifications', entityId: campaign._id });
  return campaign;
}

async function retryFailedDeliveries(req, campaignId) {
  const campaign = await WhatsAppCampaign.findById(campaignId);
  if (!campaign) throw new Error('Campaign not found.');

  const res = await NotificationDelivery.updateMany(
    { campaign: campaign._id, status: 'Failed', failureCode: { $ne: 'OPTED_OUT' } },
    { status: 'Retry', failureReason: 'Retrying by TPO request' }
  );

  if (res.modifiedCount > 0) {
    campaign.status = 'Queued';
    await campaign.save();
  }

  await audit(req, { action: 'Retry WhatsApp campaign deliveries', module: 'notifications', entity: 'notifications', entityId: campaign._id, reason: `${res.modifiedCount} retried` });
  return { retried: res.modifiedCount, campaign };
}

module.exports = {
  previewCampaign,
  createCampaign,
  pauseCampaign,
  resumeCampaign,
  cancelCampaign,
  retryFailedDeliveries,
};

