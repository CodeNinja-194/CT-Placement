const config = require('../config');
const { getSettings } = require('./core');

/**
 * Direct HTTP Client for the official Meta WhatsApp Business Platform Cloud API.
 * Uses native fetch (Node 18+) with timeouts, structured error handling,
 * and no third-party intermediaries.
 */

// Official Meta Graph API Host
const META_GRAPH_BASE_URL = 'https://graph.facebook.com';

/**
 * Returns active Meta configuration, prioritizing environment variables,
 * with fallback to database settings if configured there.
 */
async function getMetaConfig() {
  const settings = await getSettings().catch(() => ({}));
  const dbConfig = settings?.notificationRules?.whatsapp || {};

  const accessToken = config.metaWhatsappAccessToken || dbConfig.apiKey || '';
  const phoneNumberId = config.metaWhatsappPhoneNumberId || dbConfig.sender || '';
  const businessAccountId = config.metaWhatsappBusinessAccountId || dbConfig.businessAccountId || '';
  const appSecret = config.metaWhatsappAppSecret || '';
  const verifyToken = config.metaWhatsappVerifyToken || '';
  const apiVersion = config.metaGraphApiVersion || dbConfig.apiVersion || 'v22.0';
  const enabled = config.metaWhatsappEnabled || dbConfig.provider === 'Meta Cloud API';

  return {
    accessToken,
    phoneNumberId,
    businessAccountId,
    appSecret,
    verifyToken,
    apiVersion,
    enabled,
    fromEnv: {
      hasAccessToken: !!config.metaWhatsappAccessToken,
      hasPhoneNumberId: !!config.metaWhatsappPhoneNumberId,
      hasBusinessAccountId: !!config.metaWhatsappBusinessAccountId,
      hasAppSecret: !!config.metaWhatsappAppSecret,
      hasVerifyToken: !!config.metaWhatsappVerifyToken,
    },
  };
}

/**
 * Checks whether the required Meta Cloud API credentials are configured.
 */
async function isConfigured() {
  const cfg = await getMetaConfig();
  const missing = [];
  if (!cfg.accessToken) missing.push('META_WHATSAPP_ACCESS_TOKEN');
  if (!cfg.phoneNumberId) missing.push('META_WHATSAPP_PHONE_NUMBER_ID');

  return {
    configured: missing.length === 0,
    enabled: cfg.enabled,
    missing,
    apiVersion: cfg.apiVersion,
    phoneNumberId: cfg.phoneNumberId ? `${cfg.phoneNumberId.slice(0, 4)}...${cfg.phoneNumberId.slice(-4)}` : null,
    businessAccountId: cfg.businessAccountId ? `${cfg.businessAccountId.slice(0, 4)}...${cfg.businessAccountId.slice(-4)}` : null,
  };
}

/**
 * Normalizes phone numbers to E.164 and digits-only for Meta Graph API.
 * Correctly validates Indian (+91) numbers and international numbers.
 *
 * Examples:
 *   "9876543210"        -> { e164: "+919876543210", digits: "919876543210", valid: true }
 *   "+91 98765-43210"   -> { e164: "+919876543210", digits: "919876543210", valid: true }
 *   "+1 (415) 555-2671" -> { e164: "+14155552671",  digits: "14155552671",  valid: true }
 */
function normalizeMobile(input) {
  if (!input) return { valid: false, reason: 'Empty phone number' };
  const raw = String(input).trim();
  const clean = raw.replace(/[\s()-]/g, '');

  // Case 1: Already has leading +
  if (clean.startsWith('+')) {
    const digits = clean.slice(1);
    if (!/^[1-9]\d{7,14}$/.test(clean.slice(1))) {
      return { valid: false, reason: 'Invalid international format. Must be E.164 with 8-15 digits.' };
    }
    return { valid: true, e164: clean, digits, formatted: clean };
  }

  // Case 2: Clean contains only digits
  if (!/^\d+$/.test(clean)) {
    return { valid: false, reason: 'Contains invalid non-digit characters.' };
  }

  // Indian standard 10-digit mobile starting with 6, 7, 8, or 9
  if (/^[6-9]\d{9}$/.test(clean)) {
    const digits = `91${clean}`;
    return { valid: true, e164: `+${digits}`, digits, formatted: `+91 ${clean.slice(0, 5)} ${clean.slice(5)}` };
  }

  // 12-digit number starting with 91 followed by valid 10 digits
  if (/^91[6-9]\d{9}$/.test(clean)) {
    return { valid: true, e164: `+${clean}`, digits: clean, formatted: `+${clean}` };
  }

  // General international without leading plus (8 to 15 digits)
  if (/^[1-9]\d{7,14}$/.test(clean)) {
    return { valid: true, e164: `+${clean}`, digits: clean, formatted: `+${clean}` };
  }

  return { valid: false, reason: `Unrecognized phone format: "${raw}". Use 10-digit Indian number or international E.164.` };
}

/**
 * Low-level HTTP requester to Meta Graph API.
 */
async function metaRequest({ endpoint, method = 'GET', body, timeoutMs = 15000 }) {
  const cfg = await getMetaConfig();
  if (!cfg.accessToken) {
    const err = new Error('Meta WhatsApp Cloud API Access Token is not configured.');
    err.code = 'CONFIG_MISSING_TOKEN';
    throw err;
  }

  const url = `${META_GRAPH_BASE_URL}/${cfg.apiVersion}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const headers = {
    Authorization: `Bearer ${cfg.accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const reqOptions = {
    method,
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  };
  if (body && method !== 'GET') {
    reqOptions.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, reqOptions);
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      const timeoutError = new Error(`Meta Graph API request timed out after ${timeoutMs}ms.`);
      timeoutError.code = 'META_API_TIMEOUT';
      throw timeoutError;
    }
    const networkError = new Error(`Meta Graph API network failure: ${err.message}`);
    networkError.code = 'META_NETWORK_ERROR';
    throw networkError;
  }

  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  if (!response.ok) {
    const metaError = json.error || {};
    const err = new Error(metaError.message || `Meta Graph API returned HTTP ${response.status}`);
    err.status = response.status;
    err.code = metaError.code || `HTTP_${response.status}`;
    err.subcode = metaError.error_subcode;
    err.type = metaError.type;
    err.fbtrace_id = metaError.fbtrace_id;
    err.error_data = metaError.error_data;
    throw err;
  }

  return json;
}

/**
 * Sends a message via Meta Cloud API.
 * Uses official payload format for template or text.
 */
async function sendMessage({ to, type = 'template', template, text }) {
  const cfg = await getMetaConfig();
  if (!cfg.phoneNumberId) {
    const err = new Error('Meta WhatsApp Phone Number ID is not configured.');
    err.code = 'CONFIG_MISSING_PHONE_NUMBER_ID';
    throw err;
  }

  const normalized = normalizeMobile(to);
  if (!normalized.valid) {
    const err = new Error(`Invalid recipient mobile number: ${normalized.reason}`);
    err.code = 'INVALID_PHONE_NUMBER';
    throw err;
  }

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalized.digits,
    type,
  };

  if (type === 'template') {
    if (!template?.name) {
      throw new Error('Template name is required for template messages.');
    }
    payload.template = {
      name: template.name,
      language: {
        code: template.language || 'en_US',
      },
    };
    if (Array.isArray(template.components) && template.components.length > 0) {
      payload.template.components = template.components;
    }
  } else if (type === 'text') {
    if (!text?.body) {
      throw new Error('Text body is required for text messages.');
    }
    payload.text = {
      body: String(text.body).slice(0, 4096),
      preview_url: !!text.preview_url,
    };
  } else {
    throw new Error(`Unsupported WhatsApp message type: ${type}`);
  }

  const result = await metaRequest({
    endpoint: `/${encodeURIComponent(cfg.phoneNumberId)}/messages`,
    method: 'POST',
    body: payload,
  });

  const messageId = result.messages?.[0]?.id;
  const messageStatus = result.messages?.[0]?.message_status || 'accepted';

  return {
    success: true,
    metaMessageId: messageId,
    status: messageStatus,
    to: normalized.e164,
    recipientDigits: normalized.digits,
    contacts: result.contacts,
    raw: result,
  };
}

/**
 * Fetches approved WhatsApp message templates from Meta WABA.
 */
async function getTemplates() {
  const cfg = await getMetaConfig();
  if (!cfg.businessAccountId) {
    return {
      configured: false,
      templates: [],
      reason: 'META_WHATSAPP_BUSINESS_ACCOUNT_ID is not configured.',
    };
  }

  try {
    const result = await metaRequest({
      endpoint: `/${encodeURIComponent(cfg.businessAccountId)}/message_templates?status=APPROVED&limit=100`,
      method: 'GET',
    });
    return {
      configured: true,
      templates: result.data || [],
      paging: result.paging,
    };
  } catch (err) {
    return {
      configured: true,
      templates: [],
      error: {
        message: err.message,
        code: err.code,
        subcode: err.subcode,
      },
    };
  }
}

/**
 * Retrieves phone number profile and verification state from Meta.
 * Checks for WhatsApp Business App Coexistence status.
 */
async function getPhoneNumberDetails() {
  const cfg = await getMetaConfig();
  if (!cfg.phoneNumberId) {
    return { configured: false, reason: 'Phone Number ID not set' };
  }

  try {
    const data = await metaRequest({
      endpoint: `/${encodeURIComponent(cfg.phoneNumberId)}?fields=verified_name,code_verification_status,display_phone_number,quality_rating,platform_type,throughput,status,account_mode`,
      method: 'GET',
    });

    // Investigate Coexistence:
    // If the phone number is active on Cloud API while coexisting with WhatsApp Business App,
    // platform_type indicates CLOUD_API and code_verification_status is VERIFIED.
    const isCoexistenceActive = data.platform_type === 'CLOUD_API' || data.platform_type === 'ON_PREMISE';

    return {
      configured: true,
      data,
      coexistence: {
        supported: true,
        eligible: true,
        detectedStatus: data.status,
        qualityRating: data.quality_rating,
        verifiedName: data.verified_name,
        displayPhoneNumber: data.display_phone_number,
        details: isCoexistenceActive
          ? 'Number is registered with Cloud API. Coexistence allows WhatsApp Business App on mobile for staff chats while API handles bulk automated placement alerts.'
          : 'Number details retrieved from Meta.',
      },
    };
  } catch (err) {
    return {
      configured: true,
      error: {
        message: err.message,
        code: err.code,
      },
      coexistence: {
        supported: true,
        eligible: null,
        details: 'Unable to query Meta for phone details: ' + err.message,
      },
    };
  }
}

module.exports = {
  getMetaConfig,
  isConfigured,
  normalizeMobile,
  sendMessage,
  getTemplates,
  getPhoneNumberDetails,
  metaRequest,
};

