require('dotenv').config();

module.exports = {
  port: Number(process.env.PORT || 5001),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/placement',
  jwtSecret: process.env.JWT_SECRET || 'change-this-secret-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  uploadDir: process.env.UPLOAD_DIR || require('path').join(__dirname, '..', 'uploads'),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  // Official Meta WhatsApp Cloud API credentials and settings
  metaWhatsappAccessToken: process.env.META_WHATSAPP_ACCESS_TOKEN || '',
  metaWhatsappPhoneNumberId: process.env.META_WHATSAPP_PHONE_NUMBER_ID || '',
  metaWhatsappBusinessAccountId: process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID || '',
  metaWhatsappAppSecret: process.env.META_WHATSAPP_APP_SECRET || '',
  metaWhatsappVerifyToken: process.env.META_WHATSAPP_VERIFY_TOKEN || '',
  metaGraphApiVersion: process.env.META_GRAPH_API_VERSION || 'v22.0',
  metaWhatsappEnabled: process.env.META_WHATSAPP_ENABLED === 'true',
};

