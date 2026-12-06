import { OPTIONS } from '../utils';
import { studentLabel, driveLabel } from '../components/ui';

const O = OPTIONS;

export const academicYearSchema = { fields: [
  { name: 'name', label: 'Academic Year Name', required: true, placeholder: 'e.g. 2026–27' },
  { name: 'code', label: 'Academic Year Code', required: true, placeholder: 'e.g. AY2627' },
  { name: 'graduationYear', label: 'Graduation Year', type: 'number', required: true, min: 2000, max: 2100 },
  { name: 'startDate', label: 'Start Date', type: 'date', required: true },
  { name: 'endDate', label: 'End Date', type: 'date', required: true, rules: [({ getFieldValue }) => ({ validator: (_, v) => (!v || !getFieldValue('startDate') || v.isAfter(getFieldValue('startDate')) ? Promise.resolve() : Promise.reject(new Error('End date must be after start date'))) })] },
  { name: 'placementBatch', label: 'Placement Batch', type: 'lookup', resource: 'batches' },
  { name: 'eligibleDepartments', label: 'Eligible Departments', type: 'multilookup', resource: 'departments' },
  { name: 'eligiblePrograms', label: 'Eligible Programs', type: 'multilookup', resource: 'programs' },
  { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive', 'Archived'], required: true },
  { name: 'description', label: 'Description', type: 'textarea' },
] };

export const departmentSchema = { fields: [
  { name: 'code', label: 'Department Code', required: true, placeholder: 'e.g. CSE' },
  { name: 'name', label: 'Department Name', required: true },
  { name: 'shortName', label: 'Short Name' },
  { name: 'hod', label: 'HOD', type: 'lookup', resource: 'users-hod', help: 'Pick the HOD user — name, ID, email and mobile fill in automatically.' },
  { name: 'coordinator', label: 'Placement Coordinator', type: 'lookup', resource: 'users-coord' },
  { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'], required: true },
] };

export const programSchema = { fields: [
  { name: 'code', label: 'Program Code', required: true },
  { name: 'name', label: 'Program Name', required: true },
  { name: 'degreeType', label: 'Degree Type', type: 'select', options: O.degree, required: true },
  { name: 'department', label: 'Department', type: 'lookup', resource: 'departments', required: true },
  { name: 'durationYears', label: 'Duration (years)', type: 'number', min: 1, max: 6, required: true },
  { name: 'startYear', label: 'Program Start Year', type: 'number' },
  { name: 'endYear', label: 'Program End Year', type: 'number' },
  { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'], required: true },
] };

export const batchSchema = { fields: [
  { name: 'code', label: 'Batch Code', required: true, placeholder: 'e.g. CSE-2027' },
  { name: 'name', label: 'Batch Name', required: true },
  { name: 'program', label: 'Program', type: 'lookup', resource: 'programs', required: true, help: 'Department and degree are filled from the program.' },
  { name: 'admissionYear', label: 'Admission Year', type: 'number', required: true },
  { name: 'graduationYear', label: 'Graduation Year', type: 'number', required: true },
  { name: 'academicYear', label: 'Academic Year', type: 'lookup', resource: 'academic-years' },
  { name: 'sections', label: 'Sections', type: 'tags', options: ['A', 'B', 'C', 'D'] },
  { name: 'placementStatus', label: 'Placement Status', type: 'select', options: ['Not Started', 'Ongoing', 'Closed'] },
  { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'], required: true },
] };

const edu = (key, label, board = 'Board') => [
  { type: 'divider', label },
  { name: `${key}.board`, label: board },
  { name: `${key}.institution`, label: 'Institution' },
  { name: `${key}.passingYear`, label: 'Passing Year', type: 'number' },
  { name: `${key}.cgpa`, label: 'CGPA', type: 'number', min: 0, max: 10, step: 0.01 },
  { name: `${key}.percentage`, label: 'Percentage', type: 'percent' },
];

export const studentSchema = { sections: [
  { title: 'Personal', fields: [
    { name: 'rollNumber', label: 'Roll Number', required: true },
    { name: 'registrationNumber', label: 'Registration Number' },
    { name: 'studentId', label: 'Student ID', readOnly: true, help: 'Generated automatically' },
    { name: 'firstName', label: 'First Name', required: true },
    { name: 'middleName', label: 'Middle Name' },
    { name: 'lastName', label: 'Last Name' },
    { name: 'fatherName', label: 'Father Name' },
    { name: 'aadhaarNumber', label: 'Aadhar Card No.' },
    { name: 'panNumber', label: 'PAN Card No.' },
    { name: 'dob', label: 'Date of Birth', type: 'date' },
    { name: 'gender', label: 'Gender', type: 'select', options: O.gender },
    { name: 'personalEmail', label: 'Personal Email', type: 'email' },
    { name: 'collegeEmail', label: 'College Email', type: 'email' },
    { name: 'mobile', label: 'Mobile Number', type: 'phone' },
    { name: 'alternateMobile', label: 'Alternate Mobile', type: 'phone' },
    { name: 'address', label: 'Address', type: 'textarea', rows: 2 },
    { name: 'presentAddress', label: 'Present Address', type: 'textarea', rows: 2 },
    { name: 'permanentAddress', label: 'Permanent Address', type: 'textarea', rows: 2 },
    { name: 'city', label: 'City' }, { name: 'state', label: 'State' },
    { name: 'pinCode', label: 'PIN Code', rules: [{ pattern: /^\d{6}$/, message: 'PIN code must be 6 digits' }] },
    { name: 'photo', label: 'Profile Photo', type: 'file', accept: '.png,.jpg,.jpeg' },
  ] },
  { title: 'Academic', fields: [
    { name: 'batch', label: 'Batch', type: 'lookup', resource: 'batches', required: true, help: 'Department, program, degree and years are filled from the batch.' },
    { name: 'department', label: 'Department', type: 'lookup', resource: 'departments' },
    { name: 'program', label: 'Program', type: 'lookup', resource: 'programs' },
    { name: 'section', label: 'Section' },
    { name: 'admissionYear', label: 'Admission Year', type: 'number' },
    { name: 'graduationYear', label: 'Graduation Year', type: 'number' },
    { name: 'eamcetEcetRank', label: 'EAMCET/ECET Rank' },
    { name: 'currentSemester', label: 'Current Semester', type: 'number', min: 1, max: 12 },
    { name: 'cgpa', label: 'CGPA', type: 'number', min: 0, max: 10, step: 0.01 },
    { name: 'percentage', label: 'Percentage', type: 'percent' },
    { name: 'attendancePercentage', label: 'Class Attendance', type: 'percent' },
    { name: 'academicStatus', label: 'Academic Status', type: 'select', options: ['Studying', 'Completed', 'Discontinued'] },
  ] },
  { title: 'Academic History', fields: [...edu('tenth', '10th'), ...edu('twelfth', '12th'), ...edu('diploma', 'Diploma', 'Board / University'), ...edu('ug', 'UG', 'University'), ...edu('pg', 'PG', 'University')] },
  { title: 'Backlogs', fields: [
    { name: 'activeBacklogs', label: 'Active Backlogs', type: 'number', min: 0 },
    { name: 'totalBacklogs', label: 'Total Backlogs', type: 'number', min: 0 },
    { name: 'backlogHistory', label: 'Backlog History', type: 'list', itemLabel: 'backlog', fields: [
      { name: 'subject', label: 'Subject' }, { name: 'semester', label: 'Semester', type: 'number' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Cleared'] }, { name: 'clearedOn', label: 'Cleared On', type: 'date' },
    ] },
  ] },
  { title: 'Skills', fields: [
    { name: 'skills.programmingLanguages', label: 'Programming Languages', type: 'tags' },
    { name: 'skills.technical', label: 'Technical Skills', type: 'tags' },
    { name: 'skills.frameworks', label: 'Frameworks', type: 'tags' },
    { name: 'skills.databases', label: 'Databases', type: 'tags' },
    { name: 'skills.tools', label: 'Tools', type: 'tags' },
    { name: 'skills.soft', label: 'Soft Skills', type: 'tags' },
    { name: 'achievements', label: 'Achievements', type: 'tags', span: 24 },
    { name: 'projects', label: 'Projects', type: 'list', itemLabel: 'project', fields: projectFields() },
    { name: 'certifications', label: 'Certifications', type: 'list', itemLabel: 'certification', fields: certFields() },
    { name: 'internships', label: 'Internships', type: 'list', itemLabel: 'internship', fields: internFields() },
  ] },
  { title: 'Placement', fields: [
    { name: 'placementEligible', label: 'Placement Eligible', type: 'toggle' },
    { name: 'eligibilityRemarks', label: 'Eligibility Remarks' },
    { name: 'placementStatus', label: 'Placement Status', type: 'select', options: O.placementStatus },
    { name: 'status', label: 'Account Status', type: 'select', options: ['Active', 'Inactive'] },
  ] },
  { title: 'Documents', fields: [
    { name: 'documents', label: 'Documents', type: 'list', itemLabel: 'document', fields: [
      { name: 'type', label: 'Type', type: 'select', options: ['Mark Sheet', 'Certificate', 'ID Proof', 'Other'] },
      { name: 'name', label: 'Name' }, { name: 'file', label: 'File', type: 'file' },
    ] },
  ] },
] };

export function projectFields() { return [
  { name: 'name', label: 'Project Name', required: true }, { name: 'role', label: 'Role' }, { name: 'duration', label: 'Duration' },
  { name: 'technologies', label: 'Technologies', type: 'tags' }, { name: 'link', label: 'Project Link', type: 'url' },
  { name: 'description', label: 'Description', type: 'textarea', rows: 2 },
]; }
export function certFields() { return [
  { name: 'name', label: 'Certification Name', required: true }, { name: 'provider', label: 'Provider' }, { name: 'credentialId', label: 'Credential ID' },
  { name: 'issueDate', label: 'Issue Date', type: 'date' }, { name: 'expiryDate', label: 'Expiry Date', type: 'date' }, { name: 'file', label: 'Certificate', type: 'file' },
]; }
export function internFields() { return [
  { name: 'company', label: 'Company', required: true }, { name: 'role', label: 'Role' },
  { name: 'startDate', label: 'Start Date', type: 'date' }, { name: 'endDate', label: 'End Date', type: 'date' },
  { name: 'certificate', label: 'Certificate', type: 'file' }, { name: 'description', label: 'Description', type: 'textarea', rows: 2 },
]; }

export const companySchema = { sections: [
  { title: '1. Company details', fields: [
    { name: 'name', label: 'Company Name', required: true },
    { name: 'code', label: 'Company Code', help: 'Leave blank to generate automatically' },
    { name: 'industry', label: 'Industry', type: 'select', options: O.industry, required: true },
    { name: 'companyType', label: 'Company Type', type: 'select', options: O.companyType, required: true },
    { name: 'website', label: 'Website', type: 'url' },
    { name: 'careersPage', label: 'Careers Page', type: 'url' },
    { name: 'logo', label: 'Logo', type: 'file', accept: '.png,.jpg,.jpeg,.webp' },
    { name: 'description', label: 'Company Description', type: 'textarea' },
  ] },
  { title: '2. Address', fields: [
    { name: 'address.country', label: 'Country' }, { name: 'address.state', label: 'State' }, { name: 'address.city', label: 'City' },
    { name: 'address.pinCode', label: 'PIN Code' }, { name: 'address.line', label: 'Address', type: 'textarea', rows: 2 },
  ] },
  { title: '3. Recruitment contact', fields: [
    { name: 'hr.name', label: 'HR Name', required: true }, { name: 'hr.designation', label: 'HR Designation' },
    { name: 'hr.email', label: 'HR Email', type: 'email', required: true }, { name: 'hr.mobile', label: 'HR Mobile', type: 'phone', required: true },
    { name: 'hr.altName', label: 'Alternate Contact' }, { name: 'hr.altEmail', label: 'Alternate Email', type: 'email' }, { name: 'hr.altMobile', label: 'Alternate Mobile', type: 'phone' },
  ] },
  { title: '4. Company profile', fields: [
    { name: 'profile.sector', label: 'Sector' }, { name: 'profile.employeeSize', label: 'Employee Size', type: 'select', options: O.employeeSize },
    { name: 'profile.establishedYear', label: 'Established Year', type: 'number' }, { name: 'profile.linkedin', label: 'LinkedIn URL', type: 'url' },
    { name: 'profile.brochure', label: 'Company Brochure', type: 'file' }, { name: 'profile.overview', label: 'Company Overview', type: 'textarea' },
  ] },
  { title: '5. Internal TPO details (not visible to leadership or students)', fields: [
    { name: 'internal.relationshipManager', label: 'Relationship Manager' },
    { name: 'internal.assignedTpo', label: 'Assigned TPO', type: 'lookup', resource: 'users-tpo' },
    { name: 'internal.relationshipStatus', label: 'Relationship Status', type: 'select', options: O.relationshipStatus },
    { name: 'internal.preferredDepartments', label: 'Preferred Departments', type: 'multilookup', resource: 'departments' },
    { name: 'internal.notes', label: 'Internal Notes', type: 'textarea' },
  ] },
] };

export const jdSchema = { sections: [
  { title: 'Basics', fields: [
    { name: 'company', label: 'Company', type: 'lookup', resource: 'companies', required: true },
    { name: 'drive', label: 'Drive', type: 'lookup', resource: 'drives', render: driveLabel },
    { name: 'title', label: 'Job Title', required: true }, { name: 'jobRole', label: 'Job Role' },
    { name: 'status', label: 'Status', type: 'select', options: ['Draft', 'Published'] },
    { name: 'summary', label: 'Job Summary', type: 'textarea' },
    { name: 'responsibilities', label: 'Job Responsibilities', type: 'textarea', rows: 4 },
  ] },
  { title: 'Requirements', fields: [
    { name: 'qualifications', label: 'Qualification', type: 'textarea', rows: 2 }, { name: 'degrees', label: 'Degree', type: 'multiselect', options: O.degree },
    { name: 'departments', label: 'Departments', type: 'multilookup', resource: 'departments' },
    { name: 'requiredSkills', label: 'Required Skills', type: 'tags' }, { name: 'preferredSkills', label: 'Preferred Skills', type: 'tags' },
    { name: 'technicalSkills', label: 'Technical Skills', type: 'tags' }, { name: 'softSkills', label: 'Soft Skills', type: 'tags' },
    { name: 'certifications', label: 'Certifications', type: 'tags' }, { name: 'experience', label: 'Experience' },
  ] },
  { title: 'Package & location', fields: [
    { name: 'jobLocation', label: 'Job Location' }, { name: 'workMode', label: 'Work Mode', type: 'select', options: O.workMode },
    { name: 'ctc', label: 'CTC', type: 'money' }, { name: 'fixed', label: 'Fixed Salary', type: 'money' }, { name: 'variable', label: 'Variable Salary', type: 'money' },
    { name: 'bonus', label: 'Bonus', type: 'money' }, { name: 'bond', label: 'Bond' }, { name: 'probation', label: 'Probation' }, { name: 'joiningDate', label: 'Joining Date', type: 'date' },
  ] },
  { title: 'Process & documents', fields: [
    { name: 'selectionProcess', label: 'Selection Process', type: 'textarea', rows: 2 }, { name: 'careerGrowth', label: 'Career Growth', type: 'textarea', rows: 2 },
    { name: 'instructions', label: 'Instructions', type: 'textarea', rows: 2 }, { name: 'document', label: 'JD Document (PDF)', type: 'file', accept: '.pdf' }, { name: 'brochure', label: 'Brochure', type: 'file' },
  ] },
] };

export const roomSchema = { fields: [
  { name: 'roomNumber', label: 'Room Number', required: true }, { name: 'name', label: 'Room Name' },
  { name: 'building', label: 'Building', required: true }, { name: 'block', label: 'Block' }, { name: 'floor', label: 'Floor' },
  { name: 'type', label: 'Room Type', type: 'select', options: O.roomType, required: true },
  { name: 'capacity', label: 'Seating Capacity', type: 'number', min: 1, required: true },
  { name: 'computerCount', label: 'Computer Count', type: 'number', min: 0, showIf: (v) => v.type === 'Computer Lab', help: 'Labs seat as many students as working computers.' },
  { name: 'inChargeName', label: 'Room In-charge' },
  { name: 'availableFrom', label: 'Available From', type: 'time' }, { name: 'availableTo', label: 'Available To', type: 'time' },
  { name: 'status', label: 'Room Status', type: 'select', options: ['Available', 'Under Maintenance', 'Disabled'], required: true },
  { type: 'divider', label: 'Facilities' },
  { name: 'projector', label: 'Projector', type: 'toggle', span: 4 }, { name: 'internet', label: 'Internet', type: 'toggle', span: 4 }, { name: 'ac', label: 'AC', type: 'toggle', span: 4 },
  { name: 'smartBoard', label: 'Smart Board', type: 'toggle', span: 4 }, { name: 'powerBackup', label: 'Power Backup', type: 'toggle', span: 4 },
  { name: 'remarks', label: 'Remarks', type: 'textarea', rows: 2 },
] };

export const offerSchema = { sections: [
  { title: 'Offer details', fields: [
    { name: 'student', label: 'Student', type: 'lookup', resource: 'students', render: studentLabel, required: true },
    { name: 'company', label: 'Company', type: 'lookup', resource: 'companies', required: true },
    { name: 'drive', label: 'Drive', type: 'lookup', resource: 'drives', render: driveLabel },
    { name: 'jobRole', label: 'Job Role', required: true }, { name: 'designation', label: 'Designation' },
    { name: 'offerType', label: 'Offer Type', type: 'select', options: ['Full-time', 'Internship', 'PPO'] },
    { name: 'employmentType', label: 'Employment Type', type: 'select', options: O.employmentType },
    { name: 'offerDate', label: 'Offer Date', type: 'date' }, { name: 'responseDeadline', label: 'Response Deadline', type: 'date' },
  ] },
  { title: 'Salary', fields: [
    { name: 'salary.annualCtc', label: 'Annual CTC', type: 'money', required: true }, { name: 'salary.fixed', label: 'Fixed Salary', type: 'money' },
    { name: 'salary.variable', label: 'Variable Salary', type: 'money' }, { name: 'salary.monthly', label: 'Monthly Salary', type: 'number', help: 'In rupees per month' },
    { name: 'salary.bonus', label: 'Bonus', type: 'money' }, { name: 'salary.joiningBonus', label: 'Joining Bonus', type: 'money' },
    { name: 'salary.stipend', label: 'Stipend (₹/month)', type: 'number' }, { name: 'salary.currency', label: 'Currency', type: 'select', options: ['INR', 'USD', 'EUR'] },
    { name: 'salary.otherBenefits', label: 'Other Benefits', type: 'textarea', rows: 2 },
  ] },
  { title: 'Employment', fields: [
    { name: 'location', label: 'Location' }, { name: 'workMode', label: 'Work Mode', type: 'select', options: O.workMode },
    { name: 'bond', label: 'Bond' }, { name: 'probation', label: 'Probation' }, { name: 'joiningDate', label: 'Joining Date', type: 'date' }, { name: 'reportingManager', label: 'Reporting Manager' },
  ] },
  { title: 'Documents', fields: [
    { name: 'offerLetter', label: 'Offer Letter (PDF)', type: 'file', accept: '.pdf' }, { name: 'appointmentLetter', label: 'Appointment Letter', type: 'file', accept: '.pdf' },
  ] },
] };

export const placementSchema = { sections: [
  { title: 'Placement', fields: [
    { name: 'student', label: 'Student', type: 'lookup', resource: 'students', render: studentLabel, required: true },
    { name: 'company', label: 'Company', type: 'lookup', resource: 'companies', required: true },
    { name: 'drive', label: 'Drive (blank for off-campus)', type: 'lookup', resource: 'drives', render: driveLabel },
    { name: 'jobRole', label: 'Job Role', required: true }, { name: 'designation', label: 'Designation' },
    { name: 'placementType', label: 'Placement Type', type: 'select', options: ['On-campus', 'Off-campus'], required: true },
    { name: 'category', label: 'Category', type: 'select', options: ['Full-time', 'Internship', 'PPO'], required: true },
    { name: 'academicYear', label: 'Academic Year', type: 'lookup', resource: 'academic-years' },
  ] },
  { title: 'Package & dates', fields: [
    { name: 'annualCtc', label: 'Annual CTC', type: 'money', required: true }, { name: 'fixed', label: 'Fixed', type: 'money' }, { name: 'variable', label: 'Variable', type: 'money' }, { name: 'bonus', label: 'Bonus', type: 'money' },
    { name: 'location', label: 'Location' }, { name: 'workMode', label: 'Work Mode', type: 'select', options: O.workMode },
    { name: 'offerDate', label: 'Offer Date', type: 'date' }, { name: 'acceptedDate', label: 'Offer Accepted Date', type: 'date' }, { name: 'joiningDate', label: 'Joining Date', type: 'date' },
    { name: 'joiningStatus', label: 'Joining Status', type: 'select', options: ['Pending', 'Joined', 'Not Joined'] },
    { name: 'proof', label: 'Proof Document', type: 'file' }, { name: 'remarks', label: 'Remarks', type: 'textarea', rows: 2 },
  ] },
] };

export const ruleCriteriaFields = (prefix = 'criteria') => [
  { type: 'divider', label: 'Who can apply' },
  { name: `${prefix}.academicYear`, label: 'Academic Year', type: 'lookup', resource: 'academic-years' },
  { name: `${prefix}.departments`, label: 'Departments', type: 'multilookup', resource: 'departments' },
  { name: `${prefix}.programs`, label: 'Programs', type: 'multilookup', resource: 'programs' },
  { name: `${prefix}.batches`, label: 'Batches', type: 'multilookup', resource: 'batches' },
  { name: `${prefix}.degrees`, label: 'Degrees', type: 'multiselect', options: O.degree },
  { name: `${prefix}.graduationYears`, label: 'Graduation Years', type: 'tags' },
  { name: `${prefix}.sections`, label: 'Sections', type: 'tags' },
  { type: 'divider', label: 'Marks' },
  { name: `${prefix}.cgpaOperator`, label: 'CGPA Condition', type: 'select', options: [{ label: 'At least (≥)', value: '>=' }, { label: 'Exactly (=)', value: '=' }, { label: 'At most (≤)', value: '<=' }] },
  { name: `${prefix}.minCgpa`, label: 'Minimum CGPA', type: 'number', min: 0, max: 10, step: 0.1 },
  { name: `${prefix}.maxCgpa`, label: 'Maximum CGPA', type: 'number', min: 0, max: 10, step: 0.1 },
  { name: `${prefix}.min10`, label: '10th Minimum', type: 'percent' }, { name: `${prefix}.min12`, label: '12th Minimum', type: 'percent' },
  { name: `${prefix}.minDiploma`, label: 'Diploma Minimum', type: 'percent' }, { name: `${prefix}.minUG`, label: 'UG Minimum', type: 'percent' }, { name: `${prefix}.minPG`, label: 'PG Minimum', type: 'percent' },
  { type: 'divider', label: 'Backlogs' },
  { name: `${prefix}.allowActiveBacklogs`, label: 'Allow Active Backlogs', type: 'toggle' },
  { name: `${prefix}.maxActiveBacklogs`, label: 'Max Active Backlogs', type: 'number', min: 0 },
  { name: `${prefix}.maxTotalBacklogs`, label: 'Max Total Backlogs', type: 'number', min: 0 },
  { name: `${prefix}.backlogHistoryAllowed`, label: 'Backlog History Allowed', type: 'toggle' },
  { type: 'divider', label: 'Other conditions' },
  { name: `${prefix}.minAttendance`, label: 'Minimum Attendance', type: 'percent' },
  { name: `${prefix}.requireActiveAccount`, label: 'Student Account Active', type: 'toggle' },
  { name: `${prefix}.alreadyPlacedAllowed`, label: 'Already Placed Allowed', type: 'toggle' },
  { name: `${prefix}.maxExistingOffers`, label: 'Maximum Existing Offers', type: 'number', min: 0 },
  { name: `${prefix}.resumeMandatory`, label: 'Resume Mandatory', type: 'toggle' },
  { name: `${prefix}.requiredSkills`, label: 'Skills Required', type: 'tags' },
  { name: `${prefix}.requiredCertifications`, label: 'Certifications Required', type: 'tags' },
  { name: `${prefix}.logic`, label: 'Rule Logic', type: 'select', options: [{ label: 'All conditions (AND)', value: 'AND' }, { label: 'Any condition (OR)', value: 'OR' }], help: 'Department / batch filters always apply. AND/OR combines the marks, backlog and other conditions.' },
  { name: `${prefix}.otherRules`, label: 'Other Eligibility Rules', type: 'textarea', rows: 2 },
  { name: `${prefix}.remarks`, label: 'Eligibility Remarks', type: 'textarea', rows: 2 },
];
