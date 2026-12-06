import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Modal, Tabs, Tag, Progress, Space, Table, Typography, Skeleton, Row, Col, Card, Avatar, message, Empty } from 'antd';
import { UploadOutlined, KeyOutlined, EditOutlined, CheckCircleTwoTone, CloseCircleTwoTone } from '@ant-design/icons';
import CrudPage from '../../components/CrudPage';
import ResourceDrawer from '../../components/ResourceDrawer';
import ImportWizard from '../../components/ImportWizard';
import { StatusTag, PageHeader, Descr, Section } from '../../components/ui';
import { col } from '../../components/DataTable';
import { studentSchema } from '../../config/schemas';
import { api, R, showError } from '../../api';
import { OPTIONS, fmtDate, lpa, studentName } from '../../utils';
import { useAuth } from '../../auth';

const profileCompletion = (s) => {
  const checks = [s.photo, s.mobile, s.collegeEmail || s.personalEmail, s.city, s.tenth?.percentage != null, s.twelfth?.percentage != null || s.diploma?.percentage != null, Object.values(s.skills || {}).flat().length, (s.projects || []).length];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
};

/** Page 6 (TPO Student Master) and Page 36 (Admin Student Directory) */
export function StudentList({ portal = 'tpo' }) {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [imp, setImp] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const tpo = portal === 'tpo';
  const fixed = sp.get('department') ? { department: sp.get('department') } : undefined;
  const columns = [
    col('Student ID', 'studentId'), col('Roll No.', 'rollNumber', { sorter: true, fixed: 'left' }), tpo && col('Reg. No.', 'registrationNumber'),
    col('Name', 'firstName', { sorter: true, render: (_, r) => <a>{studentName(r)}</a>, exportKey: 'name' }),
    col('Department', 'department.code'), col('Program', 'program.name'), col('Batch', 'batch.name'), col('Section', 'section'),
    tpo && col('Gender', 'gender'), tpo && col('Email', 'collegeEmail'), tpo && col('Mobile', 'mobile'),
    col('CGPA', 'cgpa', { sorter: true }), col('10th %', 'tenth.percentage'), col('12th %', 'twelfth.percentage'), tpo && col('Diploma %', 'diploma.percentage'),
    col('Active Backlogs', 'activeBacklogs', { sorter: true }), tpo && col('Total Backlogs', 'totalBacklogs'),
    col('Eligible', 'placementEligible', { render: (v) => <StatusTag value={v === false ? 'No' : 'Yes'} /> }),
    col('Placement Status', 'placementStatus', { render: (v) => <StatusTag value={v} /> }),
    tpo && col('Profile', 'profile', { export: false, render: (_, r) => <Progress percent={profileCompletion(r)} size="small" style={{ width: 90 }} /> }),
  ].filter(Boolean);
  const filters = [
    { name: 'department', label: 'Department', type: 'lookup', resource: 'departments' },
    { name: 'program', label: 'Program', type: 'lookup', resource: 'programs' },
    { name: 'batch', label: 'Batch', type: 'lookup', resource: 'batches' },
    { name: 'section', label: 'Section', options: ['A', 'B', 'C', 'D'] },
    { name: 'placementStatus', label: 'Placement status', options: OPTIONS.placementStatus },
    { name: 'cgpa', label: 'CGPA', type: 'numRange' },
    { name: 'activeBacklogs', label: 'Active backlogs', type: 'numRange' },
  ];
  return (
    <>
      <CrudPage
        key={refresh}
        title={tpo ? 'Student Master' : 'Student Directory'} subtitle={tpo ? 'Every student, their eligibility and placement progress. Click a row to open the full profile.' : 'View-only. Click a student to see their full placement journey.'}
        resource="students" module="students" schema={tpo ? studentSchema : undefined} layout="tabs" drawerWidth={960} readOnly={!tpo} addLabel="Add student" fixed={fixed}
        defaults={{ status: 'Active', placementEligible: true, academicStatus: 'Studying', activeBacklogs: 0, totalBacklogs: 0 }}
        columns={columns} filters={filters} searchPlaceholder="Search name, roll no., email, mobile" defaultSort="rollNumber"
        onRowClick={(r) => nav(`/${portal}/students/${r._id}`)}
        toolbar={tpo && <Button icon={<UploadOutlined />} onClick={() => setImp(true)}>Import Excel</Button>}
        rowActions={tpo ? (r) => [{ key: 'reset', label: 'Reset login', icon: <KeyOutlined />, onClick: () => resetLogin(r) }] : undefined}
        bulkActions={tpo ? (rows, done) => [
          { label: 'Mark placement eligible', onClick: async () => { for (const r of rows) await R.update('students', r._id, { placementEligible: true }); message.success('Updated'); done(); } },
          { label: 'Mark NOT eligible', onClick: async () => { for (const r of rows) await R.update('students', r._id, { placementEligible: false }); message.success('Updated'); done(); } },
          { label: 'Deactivate accounts', danger: true, onClick: async () => { for (const r of rows) await R.update('students', r._id, { status: 'Inactive' }); message.success('Deactivated'); done(); } },
        ] : undefined}
      />
      <ImportWizard open={imp} onClose={() => setImp(false)} title="Import students" endpoint="/tpo/import/students" templateUrl="/tpo/import/students/template" onDone={() => setRefresh((x) => x + 1)} />
    </>
  );
}

async function resetLogin(r) {
  try {
    const { data } = await api.post(`/tpo/students/${r._id}/reset-login`);
    Modal.success({ title: 'Login reset', content: <>Username: <b>{data.username}</b><br />Temporary password: <b>{data.temporaryPassword}</b><br /><Typography.Text type="secondary">The student will be asked to set a new password at first sign-in.</Typography.Text></> });
  } catch (e) { showError(e); }
}

/** Page 7 (TPO Student Profile) and Admin Student Detail View */
export function StudentProfile({ portal = 'tpo' }) {
  const { id } = useParams();
  const { can } = useAuth();
  const [d, setD] = useState(null);
  const [edit, setEdit] = useState(false);
  const tpo = portal === 'tpo';
  const load = () => api.get(`/analytics/students/${id}/360`).then((r) => setD(r.data)).catch(showError);
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Skeleton active />;
  const s = d.student;
  const skills = Object.entries(s.skills || {}).filter(([, v]) => v?.length);
  const personalItems = [
    ['Student ID', s.studentId], ['Roll Number', s.rollNumber], ['Registration No.', s.registrationNumber],
    ['Father Name', s.fatherName], ...(tpo ? [['Aadhar Card No.', s.aadhaarNumber], ['PAN Card No.', s.panNumber]] : []),
    ['Date of Birth', fmtDate(s.dob)], ['Gender', s.gender], ['College Email', s.collegeEmail],
    ['Personal Email', s.personalEmail], ['Mobile', s.mobile], ['Alternate Mobile', s.alternateMobile],
    ['Present Address', [s.presentAddress || s.address, s.city, s.state, s.pinCode].filter(Boolean).join(', ')],
    ['Permanent Address', s.permanentAddress],
  ];
  const tab = (label, children) => ({ key: label, label, children });
  const T = (rows, columns) => <Table size="small" rowKey={(r) => r._id} dataSource={rows} columns={columns} pagination={false} scroll={{ x: 'max-content' }} locale={{ emptyText: 'Nothing yet' }} />;
  return (
    <>
      <PageHeader
        crumbs={[{ label: tpo ? 'Student Master' : 'Student Directory', to: `/${portal}/students` }, { label: studentName(s) }]}
        title={<Space><Avatar size={48} src={s.photo}>{s.firstName?.[0]}</Avatar><span>{studentName(s)}</span><StatusTag value={s.placementStatus} /></Space>}
        subtitle={`${s.rollNumber} · ${s.department?.name || ''} · ${s.batch?.name || ''}`}
        extra={tpo && can('students', 'edit') && <><Button icon={<KeyOutlined />} onClick={() => resetLogin(s)}>Reset login</Button><Button type="primary" icon={<EditOutlined />} onClick={() => setEdit(true)}>Edit profile</Button></>}
      />
      <Row gutter={16} style={{ marginBottom: 16 }}>
        {[['CGPA', s.cgpa], ['Drives registered', d.registrations.filter((r) => r.status !== 'Withdrawn').length], ['Shortlisted', d.results.filter((r) => r.result === 'Qualified').length], ['Offers', d.offers.filter((o) => !['Draft', 'Revoked'].includes(o.status)).length], ['Highest offer', d.offers.length ? lpa(Math.max(...d.offers.map((o) => o.salary?.annualCtc || 0))) : '—']].map(([k, v]) => (
          <Col key={k} xs={12} md={4}><Card size="small"><Typography.Text type="secondary">{k}</Typography.Text><div style={{ fontSize: 20, fontWeight: 600 }}>{v ?? '—'}</div></Card></Col>
        ))}
      </Row>
      <Card size="small">
        <Tabs items={[
          tab('Personal', <Descr items={personalItems} />),
          tab('Academic', <Descr items={[['Department', s.department?.name], ['Program', s.program?.name], ['Degree', s.degree], ['Batch', s.batch?.name], ['Section', s.section], ['Admission Year', s.admissionYear], ['Graduation Year', s.graduationYear], ['Current Semester', s.currentSemester], ['CGPA', s.cgpa], ['Percentage', s.percentage], ['Class attendance', s.attendancePercentage && `${s.attendancePercentage}%`], ['Academic Status', s.academicStatus]]} />),
          tab('Academic history', T(['tenth', 'twelfth', 'diploma', 'ug', 'pg'].filter((k) => s[k]?.percentage != null || s[k]?.cgpa != null || s[k]?.institution).map((k) => ({ _id: k, level: { tenth: '10th', twelfth: 'Intermediate', diploma: 'Diploma', ug: 'UG', pg: 'PG' }[k], ...s[k] })), [{ title: 'Level', dataIndex: 'level' }, { title: 'Board / University', dataIndex: 'board' }, { title: 'Institution', dataIndex: 'institution' }, { title: 'Year', dataIndex: 'passingYear' }, { title: 'CGPA', dataIndex: 'cgpa' }, { title: '%', dataIndex: 'percentage' }])),
          tab('Backlogs', <><Descr items={[['Active backlogs', s.activeBacklogs], ['Total backlogs', s.totalBacklogs], ['Cleared', (s.totalBacklogs || 0) - (s.activeBacklogs || 0)]]} />{T((s.backlogHistory || []).map((b, i) => ({ _id: i, ...b })), [{ title: 'Subject', dataIndex: 'subject' }, { title: 'Semester', dataIndex: 'semester' }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Cleared on', dataIndex: 'clearedOn', render: fmtDate }])}</>),
          tab('Skills', <Space direction="vertical" style={{ width: '100%' }}>
            {skills.length ? skills.map(([k, v]) => <div key={k}><Typography.Text type="secondary" style={{ textTransform: 'capitalize' }}>{k.replace(/([A-Z])/g, ' $1')}: </Typography.Text>{v.map((x) => <Tag key={x}>{x}</Tag>)}</div>) : <Typography.Text type="secondary">No skills added</Typography.Text>}
            <Section title="Projects">{T((s.projects || []).map((p, i) => ({ _id: i, ...p })), [{ title: 'Project', dataIndex: 'name' }, { title: 'Role', dataIndex: 'role' }, { title: 'Technologies', dataIndex: 'technologies', render: (v) => (v || []).join(', ') }, { title: 'Duration', dataIndex: 'duration' }])}</Section>
            <Section title="Certifications">{T((s.certifications || []).map((p, i) => ({ _id: i, ...p })), [{ title: 'Name', dataIndex: 'name' }, { title: 'Provider', dataIndex: 'provider' }, { title: 'Issued', dataIndex: 'issueDate', render: fmtDate }])}</Section>
            <Section title="Internships">{T((s.internships || []).map((p, i) => ({ _id: i, ...p })), [{ title: 'Company', dataIndex: 'company' }, { title: 'Role', dataIndex: 'role' }, { title: 'From', dataIndex: 'startDate', render: fmtDate }, { title: 'To', dataIndex: 'endDate', render: fmtDate }])}</Section>
          </Space>),
          tab('Resume', T(d.resumes, [{ title: 'Name', dataIndex: 'name', render: (v, r) => <a href={r.file} target="_blank" rel="noreferrer">{v}</a> }, { title: 'Version', dataIndex: 'version' }, { title: 'Default', dataIndex: 'isDefault', render: (v) => (v ? <Tag color="blue">Default</Tag> : null) }, { title: 'Status', dataIndex: 'status' }, { title: 'Uploaded', dataIndex: 'createdAt', render: fmtDate }])),
          tab('Eligibility', <>
            <Descr items={[['Placement eligible', s.placementEligible === false ? <Tag color="red">No</Tag> : <Tag color="green">Yes</Tag>], ['Remarks', s.eligibilityRemarks]]} />
            {T(d.eligible, [{ title: 'Drive', render: (_, r) => `${r.drive?.company?.name} – ${r.drive?.jobRole}` }, { title: 'Eligible', dataIndex: 'eligible', render: (v) => (v ? <CheckCircleTwoTone twoToneColor="#2f9e44" /> : <CloseCircleTwoTone twoToneColor="#e03131" />) }, { title: 'Override', dataIndex: 'overridden', render: (v, r) => (v ? `Yes – ${r.override?.reason}` : '') }])}
          </>),
          tab('Registrations', T(d.registrations, [{ title: 'Drive', render: (_, r) => `${r.drive?.company?.name} – ${r.drive?.jobRole}` }, { title: 'Registered on', dataIndex: 'createdAt', render: fmtDate }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Resume used', dataIndex: ['resume', 'name'] }])),
          tab('Attendance', T(d.attendance, [{ title: 'Drive', render: (_, r) => r.drive?.company?.name }, { title: 'Round', render: (_, r) => r.round?.name || 'Drive day' }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Check-in', dataIndex: 'checkInTime', render: fmtDate }])),
          tab('Round progress & results', T(d.results, [{ title: 'Drive', render: (_, r) => r.drive?.company?.name }, { title: 'Round', render: (_, r) => r.round?.name }, { title: 'Score', render: (_, r) => (r.score != null ? `${r.score} / ${r.maxScore}` : '—') }, { title: 'Result', dataIndex: 'result', render: (v) => <StatusTag value={v} /> }, { title: 'Published', dataIndex: 'published', render: (v) => (v ? 'Yes' : 'Draft') }])),
          tab('Offers', T(d.offers, [{ title: 'Offer', dataIndex: 'offerId' }, { title: 'Company', render: (_, r) => r.company?.name }, { title: 'Role', dataIndex: 'jobRole' }, { title: 'CTC', render: (_, r) => lpa(r.salary?.annualCtc) }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Joining', dataIndex: 'joiningStatus', render: (v) => <StatusTag value={v} /> }])),
          tab('Placement record', d.placements.length ? T(d.placements, [{ title: 'Company', render: (_, r) => r.company?.name }, { title: 'Role', dataIndex: 'jobRole' }, { title: 'CTC', dataIndex: 'annualCtc', render: lpa }, { title: 'Type', dataIndex: 'placementType' }, { title: 'Joining', dataIndex: 'joiningStatus', render: (v) => <StatusTag value={v} /> }]) : <Empty description="Not placed yet" />),
          ...(tpo ? [tab('Documents', T((s.documents || []).map((x, i) => ({ _id: i, ...x })), [{ title: 'Type', dataIndex: 'type' }, { title: 'Name', dataIndex: 'name', render: (v, r) => <a href={r.file} target="_blank" rel="noreferrer">{v || 'File'}</a> }]))] : []),
        ]} />
      </Card>
      {tpo && <ResourceDrawer open={edit} onClose={() => setEdit(false)} resource="students" schema={studentSchema} layout="tabs" width={960} record={s} onSaved={load} title={`Edit ${studentName(s)}`} />}
    </>
  );
}
