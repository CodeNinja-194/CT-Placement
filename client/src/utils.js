import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

export const fmtDate = (d) => (d ? dayjs(d).format('DD MMM YYYY') : '—');
export const fmtDateTime = (d) => (d ? dayjs(d).format('DD MMM YYYY, hh:mm A') : '—');
export const fmtAgo = (d) => (d ? dayjs(d).fromNow() : '');
export const lpa = (v) => (v || v === 0 ? `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })} LPA` : '—');
export const pct = (v) => (v || v === 0 ? `${v}%` : '—');
export const get = (obj, path) => String(path).split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
export const studentName = (s) => (s ? s.name || [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') : '—');
export const daysLeft = (d) => {
  if (!d) return null;
  const diff = dayjs(d).diff(dayjs(), 'hour');
  if (diff < 0) return 'Closed';
  if (diff < 24) return `Closes in ${diff} h`;
  return `Closes in ${Math.ceil(diff / 24)} days`;
};

// Status colours used everywhere (grey draft, blue open, amber pending, green done, red rejected)
const COLORS = {
  default: ['Draft', 'Not Verified', 'Not Registered', 'Not Started', 'Inactive', 'Archived', 'Upcoming', 'Not Reached', 'Queued', '—'],
  blue: ['Published', 'Registration Open', 'Scheduled', 'Registered', 'Released', 'Active', 'Ongoing', 'Sent', 'Available', 'Studying', 'In Process'],
  orange: ['Pending Approval', 'Pending', 'Pending Response', 'Registration Closed', 'On Hold', 'Late', 'Waitlisted', 'Postponed', 'Pending Result', 'Retry', 'Excused', 'Scheduled ', 'Partially Failed', 'Under Maintenance'],
  green: ['Completed', 'Approved', 'Present', 'Qualified', 'Selected', 'Accepted', 'Joined', 'Placed', 'Delivered', 'Read', 'Results Published', 'Eligible', 'Yes', 'Verified'],
  red: ['Cancelled', 'Rejected', 'Absent', 'Not Qualified', 'Not Selected', 'Declined', 'Revoked', 'Not Joined', 'Withdrawn', 'Failed', 'Not Eligible', 'Disabled', 'Blacklisted', 'Unplaced', 'No'],
};
export const statusColor = (s) => {
  for (const [c, list] of Object.entries(COLORS)) if (list.includes(s)) return c;
  return 'default';
};

export const OPTIONS = {
  driveStatus: ['Draft', 'Pending Approval', 'Published', 'Registration Open', 'Registration Closed', 'Scheduled', 'Ongoing', 'Completed', 'Postponed', 'Cancelled'],
  driveType: ['On-campus', 'Off-campus', 'Pool'],
  recruitmentType: ['Full-time', 'Internship', 'PPO', 'Apprenticeship', 'Contract'],
  jobCategory: ['IT', 'Core', 'Non-IT', 'Sales', 'Business'],
  employmentType: ['Full-time', 'Part-time', 'Internship'],
  workMode: ['On-site', 'Hybrid', 'Remote'],
  companyType: ['MNC', 'Startup', 'Private', 'Public', 'Government'],
  industry: ['IT Services', 'Software Products', 'Consulting', 'Banking', 'Fintech', 'Automotive', 'Engineering', 'Manufacturing', 'FMCG', 'E-commerce', 'Healthcare', 'Telecom', 'Education', 'Government', 'Other'],
  relationshipStatus: ['New', 'Active', 'Dormant', 'Blacklisted'],
  employeeSize: ['1–50', '51–200', '201–1,000', '1,001–10,000', '10,000+'],
  degree: ['B.Tech', 'B.E.', 'M.Tech', 'MBA', 'MCA', 'B.Sc.', 'M.Sc.', 'BCA', 'B.Com', 'Other'],
  roomType: ['Classroom', 'Computer Lab', 'Seminar Hall', 'Auditorium', 'Interview Room', 'Conference Room'],
  roundType: ['Aptitude', 'Logical Reasoning', 'Verbal Ability', 'Technical MCQ', 'Coding', 'Group Discussion', 'Technical Interview', 'Managerial Interview', 'HR Interview', 'Communication', 'Presentation', 'Other'],
  resultType: ['Pass / Fail', 'Qualified / Not Qualified', 'Score Based', 'Rating Based', 'Shortlisted', 'Hold'],
  attendance: ['Present', 'Absent', 'Late', 'Excused', 'Not Verified'],
  regStatus: ['Registered', 'Pending Approval', 'Approved', 'Rejected', 'Withdrawn'],
  offerStatus: ['Draft', 'Released', 'Pending Response', 'Accepted', 'Declined', 'Revoked', 'Joined', 'Not Joined'],
  placementStatus: ['Unplaced', 'In Process', 'Placed', 'Opted Out', 'Higher Studies'],
  gender: ['Female', 'Male', 'Other', 'Prefer not to say'],
  allocationMode: ['Roll Number-wise', 'Alphabetical', 'Department-wise', 'Random', 'Automatic'],
  notifyCategory: ['Drive Announcement', 'Registration Confirmation', 'Registration Reminder', 'Registration Closing', 'Drive Reminder', 'Room Allocation', 'Attendance', 'Round Result', 'Shortlist', 'Next Round', 'Final Selection', 'Offer', 'Joining', 'Cancel / Postpone', 'General'],
  recipientGroups: ['All Students', 'Eligible Students', 'Registered Students', 'Appeared Students', 'Qualified Students', 'Rejected Students', 'Selected Students', 'Department', 'Batch', 'Custom Student List'],
};
export const opts = (arr) => arr.map((v) => ({ label: v, value: v }));
