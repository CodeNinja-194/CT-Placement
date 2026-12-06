const mongoose = require('mongoose');
const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

const CompanySchema = new Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, unique: true },
  logo: String,
  industry: { type: String, required: true },
  companyType: { type: String, enum: ['MNC', 'Startup', 'Private', 'Public', 'Government'], required: true },
  website: String,
  careersPage: String,
  description: String,
  address: { country: String, state: String, city: String, line: String, pinCode: String },
  hr: {
    name: { type: String, required: true }, designation: String,
    email: { type: String, required: true }, mobile: { type: String, required: true },
    altName: String, altEmail: String, altMobile: String,
  },
  profile: { overview: String, sector: String, employeeSize: String, establishedYear: Number, linkedin: String, brochure: String },
  internal: {
    relationshipManager: String,
    assignedTpo: { type: ObjectId, ref: 'User' },
    lastVisitDate: Date,
    relationshipStatus: { type: String, enum: ['New', 'Active', 'Dormant', 'Blacklisted'], default: 'New' },
    preferredDepartments: [{ type: ObjectId, ref: 'Department' }],
    notes: String, // private to TPO — hidden from admin portal
  },
  documents: [{ name: String, file: String, uploadedAt: Date }],
  status: { type: String, enum: ['Active', 'Archived'], default: 'Active' },
}, { timestamps: true });

module.exports = { Company: mongoose.model('Company', CompanySchema) };
