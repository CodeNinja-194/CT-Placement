const mongoose = require('mongoose');
const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

const EduSchema = new Schema({ board: String, institution: String, passingYear: Number, cgpa: Number, percentage: Number }, { _id: false });

const StudentSchema = new Schema({
  studentId: { type: String, unique: true },
  rollNumber: { type: String, required: true, unique: true, trim: true },
  registrationNumber: String,
  firstName: { type: String, required: true, trim: true },
  middleName: String,
  lastName: { type: String, trim: true },
  dob: Date,
  gender: String,
  fatherName: String,
  aadhaarNumber: String,
  panNumber: String,
  personalEmail: { type: String, lowercase: true, trim: true },
  collegeEmail: { type: String, lowercase: true, trim: true },
  mobile: String,
  alternateMobile: String,
  address: String, city: String, state: String, pinCode: String,
  presentAddress: String,
  permanentAddress: String,
  photo: String,

  department: { type: ObjectId, ref: 'Department', required: true },
  program: { type: ObjectId, ref: 'Program', required: true },
  batch: { type: ObjectId, ref: 'Batch', required: true },
  degree: String,
  section: String,
  admissionYear: Number,
  graduationYear: Number,
  eamcetEcetRank: String,
  currentSemester: Number,
  cgpa: { type: Number, min: 0, max: 10 },
  percentage: Number,
  academicStatus: { type: String, enum: ['Studying', 'Completed', 'Discontinued'], default: 'Studying' },
  attendancePercentage: Number,

  tenth: EduSchema,
  twelfth: EduSchema,
  diploma: EduSchema,
  ug: EduSchema,
  pg: EduSchema,

  activeBacklogs: { type: Number, default: 0 },
  totalBacklogs: { type: Number, default: 0 },
  backlogHistory: [{ subject: String, semester: Number, status: { type: String, enum: ['Active', 'Cleared'] }, clearedOn: Date }],

  skills: {
    programmingLanguages: [String], technical: [String], frameworks: [String],
    databases: [String], tools: [String], soft: [String],
  },
  projects: [{ name: String, description: String, technologies: [String], role: String, duration: String, link: String }],
  certifications: [{ name: String, provider: String, issueDate: Date, expiryDate: Date, credentialId: String, file: String }],
  internships: [{ company: String, role: String, startDate: Date, endDate: Date, description: String, certificate: String }],
  achievements: [String],
  documents: [{ type: { type: String }, name: String, file: String, uploadedAt: Date }],

  placementEligible: { type: Boolean, default: true },
  eligibilityRemarks: String,
  placementStatus: { type: String, enum: ['Unplaced', 'In Process', 'Placed', 'Opted Out', 'Higher Studies'], default: 'Unplaced' },
  whatsappConsent: {
    status: { type: String, enum: ['Opted In', 'Opted Out', 'Not Specified'], default: 'Opted In' },
    consentTimestamp: { type: Date, default: Date.now },
    consentSource: { type: String, enum: ['Portal Profile', 'Registration Form', 'Admin Import', 'WhatsApp Inbound', 'Manual', 'Default'], default: 'Default' },
    optOutTimestamp: Date,
    optOutReason: String,
  },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  user: { type: ObjectId, ref: 'User' },
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

StudentSchema.index({ 'whatsappConsent.status': 1 });

StudentSchema.virtual('name').get(function () {
  return [this.firstName, this.middleName, this.lastName].filter(Boolean).join(' ');
});

const ResumeSchema = new Schema({
  student: { type: ObjectId, ref: 'Student', required: true },
  name: { type: String, required: true },
  version: { type: Number, default: 1 },
  fileName: String,
  file: String,
  fileType: String,
  fileSize: Number,
  isDefault: { type: Boolean, default: false },
  status: { type: String, enum: ['Active', 'Archived'], default: 'Active' },
}, { timestamps: true });

const CorrectionSchema = new Schema({
  student: { type: ObjectId, ref: 'Student', required: true },
  department: { type: ObjectId, ref: 'Department' },
  attendance: { type: ObjectId, ref: 'Attendance', required: true },
  drive: { type: ObjectId, ref: 'Drive' },
  round: { type: ObjectId, ref: 'Round' },
  currentStatus: String,
  requestedStatus: { type: String, required: true },
  reason: { type: String, required: true },
  document: String,
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
  reviewedBy: { type: ObjectId, ref: 'User' },
  reviewRemarks: String,
}, { timestamps: true });

module.exports = {
  Student: mongoose.model('Student', StudentSchema),
  Resume: mongoose.model('Resume', ResumeSchema),
  AttendanceCorrection: mongoose.model('AttendanceCorrection', CorrectionSchema),
};
