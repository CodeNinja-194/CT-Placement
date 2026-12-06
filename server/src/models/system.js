const mongoose = require('mongoose');
const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

const UserSchema = new Schema({
  fullName: { type: String, required: true, trim: true },
  employeeId: { type: String, trim: true },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  email: { type: String, lowercase: true, trim: true },
  mobile: String,
  department: { type: ObjectId, ref: 'Department' },
  designation: String,
  role: { type: String, required: true },
  passwordHash: { type: String, required: true, select: false },
  mustChangePassword: { type: Boolean, default: false },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  // { students: ['view','create',...], ... } — empty means full access for TPO roles
  permissions: { type: Schema.Types.Mixed, default: {} },
  student: { type: ObjectId, ref: 'Student' },
  failedLogins: { type: Number, default: 0 },
  lockedUntil: Date,
  lastLogin: Date,
}, { timestamps: true });

const SettingSchema = new Schema({
  key: { type: String, default: 'main', unique: true },
  general: {
    collegeName: { type: String, default: 'Your College Name' },
    collegeLogo: String,
    placementOfficeName: { type: String, default: 'Training & Placement Office' },
    placementYear: String,
    defaultGraduationBatch: String,
    defaultDriveType: { type: String, default: 'On-campus' },
    currency: { type: String, default: 'INR' },
    packageDisplayFormat: { type: String, default: 'LPA' },
    timeZone: { type: String, default: 'Asia/Kolkata' },
    countingMethod: { type: String, enum: ['Unique students', 'All offers'], default: 'Unique students' },
  },
  studentRules: {
    maxDrivesPerStudent: { type: Number, default: 0 }, // 0 = unlimited
    multipleRegistrationAllowed: { type: Boolean, default: true },
    multipleOffersAllowed: { type: Boolean, default: true },
    alreadyPlacedCanRegister: { type: Boolean, default: true },
    withdrawalAllowed: { type: Boolean, default: true },
    withdrawalDeadlineHours: { type: Number, default: 24 },
    resumeMandatory: { type: Boolean, default: true },
    consentRequired: { type: Boolean, default: true },
    minProfileCompletion: { type: Number, default: 60 },
    autoEligibility: { type: Boolean, default: true },
    dreamRuleEnabled: { type: Boolean, default: false },
    dreamRuleMultiplier: { type: Number, default: 1.5 },
  },
  resultRules: {
    resultEditingAllowed: { type: Boolean, default: true },
    resultApprovalRequired: { type: Boolean, default: false },
    resultImportAllowed: { type: Boolean, default: true },
    autoShortlisting: { type: Boolean, default: true },
    shortlistPublicationRequired: { type: Boolean, default: true },
    finalSelectionApproval: { type: Boolean, default: false },
  },
  offerRules: {
    offerAcceptanceRequired: { type: Boolean, default: true },
    offerResponseDeadlineDays: { type: Number, default: 7 },
    joiningConfirmation: { type: Boolean, default: true },
    proofRequired: { type: Boolean, default: false },
    countPlacementOn: { type: String, enum: ['Offer Accepted', 'Joined'], default: 'Offer Accepted' },
  },
  notificationRules: {
    smtp: { host: String, port: Number, user: String, password: String, from: String, secure: Boolean },
    whatsapp: {
      provider: { type: String, default: 'Meta Cloud API' },
      apiKey: String,
      sender: String,
      apiVersion: { type: String, default: 'v22.0' },
      businessAccountId: String,
      lastSuccessfulTestAt: Date,
      lastTestRecipient: String,
      lastError: String,
      coexistenceStatus: { type: String, enum: ['Not Checked', 'Eligible', 'Active', 'Unavailable', 'Incompatible'], default: 'Not Checked' },
      coexistenceNotes: String,
    },
    sms: { provider: { type: String, default: 'Simulated' }, apiKey: String, sender: String },
    retryLimit: { type: Number, default: 3 },
    autoNotifications: { type: Boolean, default: true },
    scheduledNotifications: { type: Boolean, default: true },
    defaultChannels: { type: [String], default: ['portal', 'email'] },
  },
  uploads: {
    maxResumeMb: { type: Number, default: 2 },
    resumeTypes: { type: [String], default: ['pdf'] },
  },
}, { timestamps: true });

const AuditSchema = new Schema({
  user: { type: ObjectId, ref: 'User' },
  userName: String,
  role: String,
  action: String,
  module: String,
  entity: String,
  entityId: String,
  ip: String,
  status: { type: String, default: 'Success' },
  previousData: Schema.Types.Mixed,
  updatedData: Schema.Types.Mixed,
  reason: String,
}, { timestamps: true });

const CounterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });

module.exports = {
  User: mongoose.model('User', UserSchema),
  Setting: mongoose.model('Setting', SettingSchema),
  AuditLog: mongoose.model('AuditLog', AuditSchema),
  Counter: mongoose.model('Counter', CounterSchema),
};
