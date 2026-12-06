const mongoose = require('mongoose');
const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

const AcademicYearSchema = new Schema({
  name: { type: String, required: true },
  code: { type: String, required: true, unique: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  graduationYear: { type: Number, required: true },
  placementBatch: { type: ObjectId, ref: 'Batch' },
  eligibleDepartments: [{ type: ObjectId, ref: 'Department' }],
  eligiblePrograms: [{ type: ObjectId, ref: 'Program' }],
  status: { type: String, enum: ['Active', 'Inactive', 'Archived'], default: 'Active' },
  description: String,
}, { timestamps: true });

const DepartmentSchema = new Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  shortName: String,
  hod: { type: ObjectId, ref: 'User' },
  hodName: String,
  hodEmployeeId: String,
  hodEmail: String,
  hodMobile: String,
  coordinator: { type: ObjectId, ref: 'User' },
  coordinatorName: String,
  coordinatorEmail: String,
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
}, { timestamps: true });

const ProgramSchema = new Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  degreeType: { type: String, required: true },
  department: { type: ObjectId, ref: 'Department', required: true },
  durationYears: { type: Number, required: true },
  startYear: Number,
  endYear: Number,
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
}, { timestamps: true });

const BatchSchema = new Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  program: { type: ObjectId, ref: 'Program', required: true },
  department: { type: ObjectId, ref: 'Department' },
  degree: String,
  admissionYear: { type: Number, required: true },
  graduationYear: { type: Number, required: true },
  academicYear: { type: ObjectId, ref: 'AcademicYear' },
  sections: [String],
  placementStatus: { type: String, enum: ['Not Started', 'Ongoing', 'Closed'], default: 'Not Started' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
}, { timestamps: true });

const RoomSchema = new Schema({
  roomNumber: { type: String, required: true, unique: true },
  name: String,
  building: { type: String, required: true },
  block: String,
  floor: String,
  type: { type: String, enum: ['Classroom', 'Computer Lab', 'Seminar Hall', 'Auditorium', 'Interview Room', 'Conference Room'], required: true },
  capacity: { type: Number, required: true },
  computerCount: Number,
  projector: Boolean, internet: Boolean, ac: Boolean, smartBoard: Boolean, powerBackup: Boolean,
  inCharge: { type: ObjectId, ref: 'User' },
  inChargeName: String,
  availableFrom: String,
  availableTo: String,
  status: { type: String, enum: ['Available', 'Under Maintenance', 'Disabled'], default: 'Available' },
  remarks: String,
}, { timestamps: true });

module.exports = {
  AcademicYear: mongoose.model('AcademicYear', AcademicYearSchema),
  Department: mongoose.model('Department', DepartmentSchema),
  Program: mongoose.model('Program', ProgramSchema),
  Batch: mongoose.model('Batch', BatchSchema),
  Room: mongoose.model('Room', RoomSchema),
};
