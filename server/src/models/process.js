const mongoose = require('mongoose');
const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;
const { REG_STATUS, ATT_STATUS, RESULT_VALUES, SHORTLIST_STATUS, FINAL_STATUS, OFFER_STATUS } = require('../constants');

// Per-drive eligibility snapshot (one row per eligible / overridden student)
const EligibleSchema = new Schema({
  drive: { type: ObjectId, ref: 'Drive', required: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  eligible: { type: Boolean, default: true },
  reasons: [String],
  overridden: { type: Boolean, default: false },
  override: { originalEligible: Boolean, reason: String, remarks: String, approvedBy: { type: ObjectId, ref: 'User' }, date: Date },
}, { timestamps: true });
EligibleSchema.index({ drive: 1, student: 1 }, { unique: true });

const RegistrationSchema = new Schema({
  regId: { type: String, unique: true },
  drive: { type: ObjectId, ref: 'Drive', required: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  resume: { name: String, file: String, version: Number }, // snapshot
  eligible: Boolean,
  consent: Boolean,
  declaration: Boolean,
  status: { type: String, enum: REG_STATUS, default: 'Registered' },
  approvalStatus: { type: String, enum: ['Not Required', 'Pending', 'Approved', 'Rejected'], default: 'Not Required' },
  remarks: String,
  source: { type: String, enum: ['Student', 'TPO', 'Auto', 'Import'], default: 'Student' },
  withdrawnAt: Date,
}, { timestamps: true });
RegistrationSchema.index({ drive: 1, student: 1 }, { unique: true });

const AllocationSchema = new Schema({
  drive: { type: ObjectId, ref: 'Drive', required: true },
  round: { type: ObjectId, ref: 'Round' },
  room: { type: ObjectId, ref: 'Room', required: true },
  date: Date,
  startTime: String,
  endTime: String,
  facultyInCharge: String,
  invigilators: [String],
  mode: String,
  seats: [{ student: { type: ObjectId, ref: 'Student' }, seatNumber: String }],
  locked: { type: Boolean, default: false },
  published: { type: Boolean, default: false },
}, { timestamps: true });

const AttendanceSchema = new Schema({
  drive: { type: ObjectId, ref: 'Drive', required: true },
  round: { type: ObjectId, ref: 'Round' }, // null = drive-day attendance
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  status: { type: String, enum: ATT_STATUS, default: 'Not Verified' },
  checkInTime: Date,
  markedBy: { type: ObjectId, ref: 'User' },
  method: { type: String, enum: ['Manual', 'QR', 'Import', 'Bulk'], default: 'Manual' },
  remarks: String,
  locked: { type: Boolean, default: false },
}, { timestamps: true });
AttendanceSchema.index({ drive: 1, round: 1, student: 1 }, { unique: true });

const ResultSchema = new Schema({
  drive: { type: ObjectId, ref: 'Drive', required: true },
  round: { type: ObjectId, ref: 'Round', required: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  attendance: String,
  score: Number,
  maxScore: Number,
  percentage: Number,
  result: { type: String, enum: RESULT_VALUES, default: 'Pending' },
  manualResult: { type: Boolean, default: false },
  evaluation: String,
  remarks: String,
  evaluator: String,
  shortlistStatus: { type: String, enum: SHORTLIST_STATUS, default: 'Pending' },
  nextRound: { type: ObjectId, ref: 'Round' },
  notified: { type: Boolean, default: false },
  published: { type: Boolean, default: false },
  publishedAt: Date,
  locked: { type: Boolean, default: false },
}, { timestamps: true });
ResultSchema.index({ round: 1, student: 1 }, { unique: true });

const SelectionSchema = new Schema({
  drive: { type: ObjectId, ref: 'Drive', required: true },
  company: { type: ObjectId, ref: 'Company' },
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  finalRound: { type: ObjectId, ref: 'Round' },
  lastRoundResult: String,
  jobRole: String,
  selectionDate: Date,
  status: { type: String, enum: FINAL_STATUS, default: 'Selected' },
  finalized: { type: Boolean, default: false },
  ctc: Number, fixed: Number, variable: Number,
  location: String, offerReleaseDate: Date, joiningDate: Date,
  selectedBy: String,
  finalizedBy: { type: ObjectId, ref: 'User' },
  remarks: String,
}, { timestamps: true });
SelectionSchema.index({ drive: 1, student: 1 }, { unique: true });

const OfferSchema = new Schema({
  offerId: { type: String, unique: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  company: { type: ObjectId, ref: 'Company', required: true },
  drive: { type: ObjectId, ref: 'Drive' },
  selection: { type: ObjectId, ref: 'Selection' },
  jobRole: { type: String, required: true },
  designation: String,
  offerType: { type: String, enum: ['Full-time', 'Internship', 'PPO'], default: 'Full-time' },
  employmentType: String,
  salary: {
    annualCtc: { type: Number, required: true }, fixed: Number, variable: Number, monthly: Number,
    bonus: Number, joiningBonus: Number, otherBenefits: String, stipend: Number, currency: { type: String, default: 'INR' },
  },
  location: String, workMode: String, bond: String, probation: String, joiningDate: Date, reportingManager: String,
  offerLetter: String, appointmentLetter: String, supportingDocs: [String],
  offerDate: Date,
  responseDeadline: Date,
  status: { type: String, enum: OFFER_STATUS, default: 'Draft' },
  acceptedDate: Date, declinedDate: Date, declineReason: String, studentRemarks: String,
  joiningStatus: { type: String, enum: ['Pending', 'Joined', 'Not Joined'], default: 'Pending' },
  joinedDate: Date, notJoinedReason: String,
  revokeReason: String,
}, { timestamps: true });

const PlacementSchema = new Schema({
  placementId: { type: String, unique: true },
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  batch: { type: ObjectId, ref: 'Batch' },
  company: { type: ObjectId, ref: 'Company', required: true },
  drive: { type: ObjectId, ref: 'Drive' },
  offer: { type: ObjectId, ref: 'Offer' },
  academicYear: { type: ObjectId, ref: 'AcademicYear' },
  jobRole: { type: String, required: true },
  designation: String,
  placementType: { type: String, enum: ['On-campus', 'Off-campus'], default: 'On-campus' },
  category: { type: String, enum: ['Full-time', 'Internship', 'PPO'], default: 'Full-time' },
  annualCtc: { type: Number, required: true },
  fixed: Number, variable: Number, bonus: Number,
  location: String, workMode: String,
  offerDate: Date, acceptedDate: Date, joiningDate: Date,
  offerStatus: String,
  joiningStatus: { type: String, enum: ['Pending', 'Joined', 'Not Joined'], default: 'Pending' },
  proof: String,
  verified: { type: Boolean, default: false },
  verifiedBy: { type: ObjectId, ref: 'User' },
  remarks: String,
}, { timestamps: true });

module.exports = {
  EligibleStudent: mongoose.model('EligibleStudent', EligibleSchema),
  Registration: mongoose.model('Registration', RegistrationSchema),
  RoomAllocation: mongoose.model('RoomAllocation', AllocationSchema),
  Attendance: mongoose.model('Attendance', AttendanceSchema),
  RoundResult: mongoose.model('RoundResult', ResultSchema),
  Selection: mongoose.model('Selection', SelectionSchema),
  Offer: mongoose.model('Offer', OfferSchema),
  Placement: mongoose.model('Placement', PlacementSchema),
};
