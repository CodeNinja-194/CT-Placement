import { Navigate, Route, Routes } from 'react-router-dom';
import { Spin } from 'antd';
import {
  DashboardOutlined, CalendarOutlined, ApartmentOutlined, BookOutlined, TeamOutlined, UserOutlined, BankOutlined, ThunderboltOutlined, FileTextOutlined,
  FilterOutlined, FormOutlined, HomeOutlined, TableOutlined, CheckSquareOutlined, OrderedListOutlined, EditOutlined, StarOutlined, TrophyOutlined, GiftOutlined,
  SafetyCertificateOutlined, BellOutlined, BarChartOutlined, SettingOutlined, UsergroupAddOutlined, AuditOutlined, ScheduleOutlined, FundOutlined, DownloadOutlined,
  ProfileOutlined, RocketOutlined, FieldTimeOutlined, CarryOutOutlined, NodeIndexOutlined, FileDoneOutlined, FileProtectOutlined,
} from '@ant-design/icons';
import { useAuth } from './auth';
import PortalLayout, { NotFound } from './layouts/PortalLayout';
import Login from './pages/Login';
import Dashboard from './pages/shared/Dashboard';
import { StudentList, StudentProfile } from './pages/shared/Students';
import { CompanyList, CompanyForm, CompanyDetails } from './pages/shared/Companies';
import { DriveList, DriveDetails } from './pages/shared/Drives';
import DriveWizard from './pages/tpo/DriveWizard';
import { AcademicYears, Departments, Programs, Batches } from './pages/tpo/Academics';
import { DriveScopedPage, EligiblePanel, RegistrationsPanel, RoomsPanel, AttendancePanel, RoundsPanel, ResultsPanel, ShortlistPanel, SelectionPanel } from './pages/tpo/Ops';
import { OffersPage, PlacementsPage, JDPage, RoomMaster, EligibilityRules } from './pages/tpo/Offers';
import { NotificationCenter, Reports, Settings, Users, AuditLog } from './pages/tpo/System';
import { DepartmentAnalytics, DepartmentDetail, CompanyAnalytics, Schedule, RoundResultsView, OfferOverview, NotificationsView } from './pages/admin/Admin';
import * as S from './pages/student/Student';

const TPO_MENU = [
  { key: '/tpo', icon: <DashboardOutlined />, label: 'Dashboard' },
  { label: 'Academic & students', children: [
    { key: '/tpo/academic-years', icon: <CalendarOutlined />, label: 'Academic years' },
    { key: '/tpo/departments', icon: <ApartmentOutlined />, label: 'Departments' },
    { key: '/tpo/programs', icon: <BookOutlined />, label: 'Programs' },
    { key: '/tpo/batches', icon: <TeamOutlined />, label: 'Batches' },
    { key: '/tpo/students', icon: <UserOutlined />, label: 'Student master' },
  ] },
  { label: 'Companies & drives', children: [
    { key: '/tpo/companies', icon: <BankOutlined />, label: 'Companies' },
    { key: '/tpo/drives', icon: <ThunderboltOutlined />, label: 'Placement drives' },
    { key: '/tpo/jds', icon: <FileTextOutlined />, label: 'Job descriptions' },
  ] },
  { label: 'Eligibility & registration', children: [
    { key: '/tpo/eligibility-rules', icon: <FilterOutlined />, label: 'Eligibility builder' },
    { key: '/tpo/eligible', icon: <CheckSquareOutlined />, label: 'Eligible students' },
    { key: '/tpo/registrations', icon: <FormOutlined />, label: 'Registrations' },
  ] },
  { label: 'Drive day', children: [
    { key: '/tpo/rooms', icon: <HomeOutlined />, label: 'Room master' },
    { key: '/tpo/rooms/allocation', icon: <TableOutlined />, label: 'Room allocation' },
    { key: '/tpo/attendance', icon: <CarryOutOutlined />, label: 'Drive attendance' },
  ] },
  { label: 'Rounds & results', children: [
    { key: '/tpo/rounds', icon: <OrderedListOutlined />, label: 'Round management' },
    { key: '/tpo/round-attendance', icon: <FieldTimeOutlined />, label: 'Round attendance' },
    { key: '/tpo/results', icon: <EditOutlined />, label: 'Result entry' },
    { key: '/tpo/shortlists', icon: <StarOutlined />, label: 'Shortlists' },
    { key: '/tpo/selection', icon: <TrophyOutlined />, label: 'Final selection' },
  ] },
  { label: 'Offers & placements', children: [
    { key: '/tpo/offers', icon: <GiftOutlined />, label: 'Offers' },
    { key: '/tpo/placements', icon: <SafetyCertificateOutlined />, label: 'Placement records' },
  ] },
  { label: 'Communication & insight', children: [
    { key: '/tpo/notifications', icon: <BellOutlined />, label: 'Notification center' },
    { key: '/tpo/reports', icon: <BarChartOutlined />, label: 'Reports & analytics' },
    { key: '/tpo/schedule', icon: <ScheduleOutlined />, label: 'Schedule' },
  ] },
  { label: 'Administration', children: [
    { key: '/tpo/settings', icon: <SettingOutlined />, label: 'Placement settings' },
    { key: '/tpo/users', icon: <UsergroupAddOutlined />, label: 'Users' },
    { key: '/tpo/audit', icon: <AuditOutlined />, label: 'Audit log' },
  ] },
];

const ADMIN_MENU = [
  { key: '/admin', icon: <DashboardOutlined />, label: 'Dashboard' },
  { label: 'Placement data', children: [
    { key: '/admin/drives', icon: <ThunderboltOutlined />, label: 'Placement drives' },
    { key: '/admin/companies', icon: <BankOutlined />, label: 'Company directory' },
    { key: '/admin/students', icon: <UserOutlined />, label: 'Student directory' },
    { key: '/admin/schedule', icon: <ScheduleOutlined />, label: 'Placement schedule' },
    { key: '/admin/results', icon: <NodeIndexOutlined />, label: 'Round results' },
    { key: '/admin/offers', icon: <GiftOutlined />, label: 'Offers & placements' },
    { key: '/admin/notifications', icon: <BellOutlined />, label: 'Notifications' },
  ] },
  { label: 'Analytics & reports', children: [
    { key: '/admin/departments', icon: <ApartmentOutlined />, label: 'Department analytics' },
    { key: '/admin/company-analytics', icon: <FundOutlined />, label: 'Company analytics' },
    { key: '/admin/reports', icon: <BarChartOutlined />, label: 'Placement reports' },
    { key: '/admin/downloads', icon: <DownloadOutlined />, label: 'Download center' },
  ] },
];

const STUDENT_MENU = [
  { key: '/student', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/student/profile', icon: <ProfileOutlined />, label: 'My profile' },
  { key: '/student/resumes', icon: <FileProtectOutlined />, label: 'My resumes' },
  { label: 'Placements', children: [
    { key: '/student/drives', icon: <RocketOutlined />, label: 'Placement drives' },
    { key: '/student/registrations', icon: <FormOutlined />, label: 'My registrations' },
    { key: '/student/upcoming', icon: <CalendarOutlined />, label: 'Upcoming drives' },
    { key: '/student/attendance', icon: <CarryOutOutlined />, label: 'My attendance' },
    { key: '/student/rounds', icon: <NodeIndexOutlined />, label: 'Round progress' },
    { key: '/student/results', icon: <FileDoneOutlined />, label: 'My results' },
    { key: '/student/offers', icon: <GiftOutlined />, label: 'My offers' },
  ] },
  { key: '/student/notifications', icon: <BellOutlined />, label: 'Notifications' },
];

function Guard({ portal, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ display: 'grid', placeItems: 'center', height: '100vh' }}><Spin size="large" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.portal !== portal) return <Navigate to={`/${user.portal}`} replace />;
  return children;
}

const scoped = (title, subtitle, Panel, extra) => <DriveScopedPage title={title} subtitle={subtitle} Panel={Panel} extraParam={extra} />;

export default function App() {
  const { user, loading } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={loading ? null : <Navigate to={user ? `/${user.portal}` : '/login'} replace />} />

      {/* ---------- TPO Office: 32 pages ---------- */}
      <Route path="/tpo" element={<Guard portal="tpo"><PortalLayout menu={TPO_MENU} portal="tpo" /></Guard>}>
        <Route index element={<Dashboard portal="tpo" />} />
        <Route path="academic-years" element={<AcademicYears />} />
        <Route path="departments" element={<Departments />} />
        <Route path="programs" element={<Programs />} />
        <Route path="batches" element={<Batches />} />
        <Route path="students" element={<StudentList portal="tpo" />} />
        <Route path="students/:id" element={<StudentProfile portal="tpo" />} />
        <Route path="companies" element={<CompanyList portal="tpo" />} />
        <Route path="companies/new" element={<CompanyForm />} />
        <Route path="companies/:id/edit" element={<CompanyForm />} />
        <Route path="companies/:id" element={<CompanyDetails portal="tpo" />} />
        <Route path="drives" element={<DriveList portal="tpo" />} />
        <Route path="drives/new" element={<DriveWizard />} />
        <Route path="drives/:id/edit" element={<DriveWizard />} />
        <Route path="drives/:id" element={<DriveDetails portal="tpo" />} />
        <Route path="jds" element={<JDPage />} />
        <Route path="eligibility-rules" element={<EligibilityRules />} />
        <Route path="eligible" element={scoped('Eligible Students', 'Generate the list, override individual students and register them.', EligiblePanel)} />
        <Route path="registrations" element={scoped('Drive Registration Management', 'Approve, reject, withdraw or register students on their behalf.', RegistrationsPanel)} />
        <Route path="rooms" element={<RoomMaster />} />
        <Route path="rooms/allocation" element={scoped('Room Allocation', 'Seat students automatically, adjust by hand, then lock and publish.', RoomsPanel)} />
        <Route path="attendance" element={scoped('Drive Attendance', 'Mark attendance by tap, QR scan or roll number. Lock when done.', AttendancePanel)} />
        <Route path="rounds" element={scoped('Round Management', 'Rounds, candidates and progress for each drive.', RoundsPanel)} />
        <Route path="round-attendance" element={scoped('Round Attendance', 'Only students qualified for the round are listed.', AttendancePanel, { roundOnly: true })} />
        <Route path="results" element={scoped('Round Result Entry', 'Enter or upload scores, then publish — qualified students move on automatically.', ResultsPanel)} />
        <Route path="shortlists" element={scoped('Shortlist Management', 'Review and adjust who moves to the next round.', ShortlistPanel)} />
        <Route path="selection" element={scoped('Final Selection', 'Finalize selected students and create their offers.', SelectionPanel)} />
        <Route path="offers" element={<OffersPage />} />
        <Route path="placements" element={<PlacementsPage />} />
        <Route path="notifications" element={<NotificationCenter />} />
        <Route path="reports" element={<Reports portal="tpo" />} />
        <Route path="schedule" element={<Schedule portal="tpo" />} />
        <Route path="settings" element={<Settings />} />
        <Route path="users" element={<Users />} />
        <Route path="audit" element={<AuditLog />} />
        <Route path="departments/:id" element={<DepartmentDetail portal="tpo" />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      {/* ---------- Admin / Leadership: 12 read-only pages ---------- */}
      <Route path="/admin" element={<Guard portal="admin"><PortalLayout menu={ADMIN_MENU} portal="admin" /></Guard>}>
        <Route index element={<Dashboard portal="admin" />} />
        <Route path="drives" element={<DriveList portal="admin" />} />
        <Route path="drives/:id" element={<DriveDetails portal="admin" />} />
        <Route path="companies" element={<CompanyList portal="admin" />} />
        <Route path="companies/:id" element={<CompanyDetails portal="admin" />} />
        <Route path="students" element={<StudentList portal="admin" />} />
        <Route path="students/:id" element={<StudentProfile portal="admin" />} />
        <Route path="departments" element={<DepartmentAnalytics portal="admin" />} />
        <Route path="departments/:id" element={<DepartmentDetail portal="admin" />} />
        <Route path="company-analytics" element={<CompanyAnalytics portal="admin" />} />
        <Route path="reports" element={<Reports portal="admin" />} />
        <Route path="schedule" element={<Schedule portal="admin" />} />
        <Route path="results" element={<RoundResultsView />} />
        <Route path="offers" element={<OfferOverview />} />
        <Route path="notifications" element={<NotificationsView />} />
        <Route path="downloads" element={<Reports portal="admin" downloadCenter />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      {/* ---------- Student: 12 pages ---------- */}
      <Route path="/student" element={<Guard portal="student"><PortalLayout menu={STUDENT_MENU} portal="student" /></Guard>}>
        <Route index element={<S.StudentDashboard />} />
        <Route path="profile" element={<S.MyProfile />} />
        <Route path="drives" element={<S.AvailableDrives />} />
        <Route path="drives/:id" element={<S.StudentDriveDetails />} />
        <Route path="registrations" element={<S.MyRegistrations />} />
        <Route path="upcoming" element={<S.UpcomingDrives />} />
        <Route path="attendance" element={<S.MyAttendance />} />
        <Route path="rounds" element={<S.MyRounds />} />
        <Route path="results" element={<S.MyResults />} />
        <Route path="offers" element={<S.MyOffers />} />
        <Route path="notifications" element={<S.MyNotifications />} />
        <Route path="resumes" element={<S.Resumes />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
