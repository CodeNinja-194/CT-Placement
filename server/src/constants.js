// Roles and portals
const TPO_ROLES = ['TPO Head', 'Placement Officer', 'Placement Executive', 'TPO Placement Coordinator', 'System Administrator'];
const ADMIN_ROLES = ['Principal', 'Dean', 'Management', 'HOD', 'Department Placement Coordinator'];
const DEPT_SCOPED_ROLES = ['HOD', 'Department Placement Coordinator'];
const SUPER_ROLES = ['TPO Head', 'System Administrator'];
const STUDENT_ROLE = 'Student';

const portalOf = (role) => {
  if (TPO_ROLES.includes(role)) return 'tpo';
  if (ADMIN_ROLES.includes(role)) return 'admin';
  if (role === STUDENT_ROLE) return 'student';
  return null;
};

// Permission modules for TPO users
const MODULES = [
  'dashboard', 'academics', 'students', 'companies', 'drives', 'eligibility', 'registration',
  'rooms', 'attendance', 'rounds', 'results', 'selection', 'offers', 'placements',
  'notifications', 'reports', 'settings', 'users', 'audit',
];
const ACTIONS = ['view', 'create', 'edit', 'delete', 'publish'];

const DRIVE_STATUS = ['Draft', 'Pending Approval', 'Published', 'Registration Open', 'Registration Closed', 'Scheduled', 'Ongoing', 'Completed', 'Postponed', 'Cancelled'];
const REG_STATUS = ['Registered', 'Pending Approval', 'Approved', 'Rejected', 'Withdrawn'];
const ATT_STATUS = ['Not Verified', 'Present', 'Absent', 'Late', 'Excused'];
const ROUND_TYPES = ['Aptitude', 'Logical Reasoning', 'Verbal Ability', 'Technical MCQ', 'Coding', 'Group Discussion', 'Technical Interview', 'Managerial Interview', 'HR Interview', 'Communication', 'Presentation', 'Other'];
const RESULT_TYPES = ['Pass / Fail', 'Qualified / Not Qualified', 'Score Based', 'Rating Based', 'Shortlisted', 'Hold'];
const RESULT_VALUES = ['Pending', 'Qualified', 'Not Qualified', 'Absent', 'On Hold'];
const SHORTLIST_STATUS = ['Selected', 'Not Selected', 'Pending', 'On Hold', 'Withdrawn'];
const FINAL_STATUS = ['Selected', 'Rejected', 'Waitlisted', 'On Hold'];
const OFFER_STATUS = ['Draft', 'Released', 'Pending Response', 'Accepted', 'Declined', 'Revoked', 'Joined', 'Not Joined'];
const NOTIFY_CATEGORIES = ['Drive Announcement', 'Registration Confirmation', 'Registration Reminder', 'Registration Closing', 'Drive Reminder', 'Room Allocation', 'Attendance', 'Round Result', 'Shortlist', 'Next Round', 'Final Selection', 'Offer', 'Joining', 'Cancel / Postpone', 'General'];
const DELIVERY_STATUS = ['Queued', 'Sent', 'Delivered', 'Read', 'Failed', 'Retry'];

module.exports = {
  TPO_ROLES, ADMIN_ROLES, DEPT_SCOPED_ROLES, SUPER_ROLES, STUDENT_ROLE, portalOf,
  MODULES, ACTIONS, DRIVE_STATUS, REG_STATUS, ATT_STATUS, ROUND_TYPES, RESULT_TYPES,
  RESULT_VALUES, SHORTLIST_STATUS, FINAL_STATUS, OFFER_STATUS, NOTIFY_CATEGORIES, DELIVERY_STATUS,
};
