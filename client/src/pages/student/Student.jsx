import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Card, Row, Col, Button, Tag, Space, Typography, Steps, List, Progress, Alert, Skeleton, Empty, Modal, Form, Input, Select, Checkbox, Tabs,
  Table, message, Segmented, Timeline, Upload, Divider, Badge, Tooltip, Descriptions, Radio,
} from 'antd';
import { CheckCircleTwoTone, CloseCircleTwoTone, ClockCircleOutlined, EnvironmentOutlined, CalendarOutlined, DownloadOutlined, InboxOutlined, StarFilled, StarOutlined, EditOutlined, DeleteOutlined, BellOutlined, QrcodeOutlined } from '@ant-design/icons';
import { QRCodeSVG } from 'qrcode.react';
import dayjs from 'dayjs';
import { api, showError, uploadFile, errMsg } from '../../api';
import { PageHeader, Kpi, KpiGrid, StatusTag, CompanyAvatar, Descr, FileField } from '../../components/ui';
import { FieldGrid, toForm, fromForm } from '../../components/FormFields';
import { projectFields, certFields, internFields } from '../../config/schemas';
import { fmtDate, fmtDateTime, fmtAgo, lpa, daysLeft, OPTIONS, opts } from '../../utils';

const ctcText = (d) => (d.ctcType === 'Range' ? `${lpa(d.minCtc)} – ${lpa(d.maxCtc)}` : d.recruitmentType === 'Internship' && d.stipend ? `₹${d.stipend.toLocaleString('en-IN')}/month` : lpa(d.ctc));

/** Page 45 */
export function StudentDashboard() {
  const nav = useNavigate();
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/me/dashboard').then((r) => setD(r.data)).catch(showError); }, []);
  if (!d) return <Skeleton active />;
  const k = d.kpis;
  const current = d.stages.findLastIndex((s) => s.done);
  return (
    <>
      <PageHeader title={`Hi ${d.student.name.split(' ')[0]} 👋`} subtitle={`${d.student.rollNumber} · ${d.student.department}`} />
      {d.profile.percent < 100 && (
        <Alert style={{ marginBottom: 16 }} type="info" showIcon message={<Space wrap>Profile {d.profile.percent}% complete<Progress percent={d.profile.percent} size="small" style={{ width: 120, margin: 0 }} showInfo={false} /></Space>}
          description={`Still missing: ${d.profile.missing.join(', ')}. A complete profile helps you register faster.`} action={<Button size="small" onClick={() => nav(d.profile.missing.includes('Resume') ? '/student/resumes' : '/student/profile')}>Complete now</Button>} />
      )}
      <KpiGrid>
        <Kpi title="Eligible drives" value={k.eligibleDrives} onClick={() => nav('/student/drives')} />
        <Kpi title="Registered" value={k.registeredDrives} onClick={() => nav('/student/registrations')} />
        <Kpi title="Upcoming" value={k.upcomingDrives} onClick={() => nav('/student/upcoming')} />
        <Kpi title="Attended" value={k.attendedDrives} />
        <Kpi title="Current round" value={k.currentRound} onClick={() => nav('/student/rounds')} />
        <Kpi title="Rounds cleared" value={k.qualifiedRounds} />
        <Kpi title="Offers" value={k.offersReceived} color="#2f9e44" onClick={() => nav('/student/offers')} />
        <Kpi title="Highest offer" value={k.highestOffer} suffix="LPA" />
      </KpiGrid>
      <Card size="small" title="My placement status" style={{ marginTop: 16 }}>
        <Steps size="small" current={current} items={d.stages.map((s) => ({ title: s.stage, status: s.done ? 'finish' : 'wait' }))} responsive />
      </Card>
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={14}>
          <Card size="small" title="Open drives for you" extra={<Button type="link" onClick={() => nav('/student/drives')}>See all</Button>}>
            <List dataSource={d.openDrives} locale={{ emptyText: 'No open drives right now. We will notify you.' }} renderItem={(x) => (
              <List.Item actions={[x.registration === 'Not Registered' ? <Button type="primary" size="small" onClick={() => nav(`/student/drives/${x._id}`)}>Register</Button> : <StatusTag value={x.registration} />]} onClick={() => nav(`/student/drives/${x._id}`)} style={{ cursor: 'pointer' }}>
                <List.Item.Meta avatar={<CompanyAvatar name={x.company} logo={x.logo} />} title={`${x.company} – ${x.role}`} description={<Space wrap size={4}><Tag color="green">{lpa(x.ctc)}</Tag><span>Drive {fmtDate(x.date)}</span><Tag color="orange">{daysLeft(x.deadline)}</Tag></Space>} />
              </List.Item>
            )} />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title="My current selection process">
            <List dataSource={d.process} locale={{ emptyText: 'No active selection process' }} renderItem={(p) => (
              <List.Item onClick={() => nav('/student/rounds')} style={{ cursor: 'pointer' }}><List.Item.Meta title={`${p.company} – ${p.role}`} description={<>Current: <b>{p.currentRound}</b> · Result: <StatusTag value={p.result} /><br />Next: {p.next}</>} /></List.Item>
            )} />
          </Card>
          <Card size="small" title="Latest notifications" style={{ marginTop: 16 }} extra={<Button type="link" onClick={() => nav('/student/notifications')}>All</Button>}>
            <List size="small" dataSource={d.notifications} locale={{ emptyText: 'No notifications yet' }} renderItem={(n) => <List.Item><List.Item.Meta title={<Space>{!n.readAt && <Badge status="processing" />}{n.title}</Space>} description={<><div>{n.message}</div><Typography.Text type="secondary">{fmtAgo(n.createdAt)}</Typography.Text></>} /></List.Item>} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

/** Page 46 */
export function MyProfile() {
  const [d, setD] = useState(null);
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const schema = { fields: [] };
  const load = () => api.get('/me/profile').then((r) => { setD(r.data); form.setFieldsValue(toForm({ fields: [{ name: 'projects', type: 'list', fields: projectFields() }, { name: 'certifications', type: 'list', fields: certFields() }, { name: 'internships', type: 'list', fields: internFields() }] }, r.data.student)); }).catch(showError);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Skeleton active />;
  const s = d.student;
  const save = async () => {
    try { await form.validateFields(); } catch { message.warning('Please fix the highlighted fields'); return; }
    setBusy(true);
    try {
      const v = fromForm({ fields: [{ name: 'projects', type: 'list', fields: projectFields() }, { name: 'certifications', type: 'list', fields: certFields() }, { name: 'internships', type: 'list', fields: internFields() }] }, form.getFieldsValue(true));
      await api.put('/me/profile', Object.fromEntries(d.editable.filter((k) => k in v).map((k) => [k, v[k]])));
      message.success('Profile saved'); load();
    } catch (e) { showError(e); }
    setBusy(false);
  };
  const edu = (k, label) => s[k] && (s[k].percentage != null || s[k].institution) && [label, `${s[k].percentage ?? '—'}% · ${[s[k].board, s[k].institution, s[k].passingYear].filter(Boolean).join(', ')}`];
  return (
    <>
      <PageHeader title="My Profile" subtitle={<Space>Profile completion <Progress percent={d.completion.percent} size="small" style={{ width: 140, margin: 0 }} /></Space>} extra={<Button type="primary" loading={busy} onClick={save}>Save changes</Button>} />
      <Form form={form} layout="vertical">
        <Card size="small" title="1. Personal details" style={{ marginBottom: 16 }}>
          <Descr items={[['Student ID', s.studentId], ['Roll Number', s.rollNumber], ['Registration No.', s.registrationNumber], ['Name', s.name], ['Date of birth', fmtDate(s.dob)], ['College email', s.collegeEmail]]} />
          <Divider plain orientation="left">You can update</Divider>
          <FieldGrid fields={[
            { name: 'photo', label: 'Profile photo', type: 'file', accept: '.png,.jpg,.jpeg' }, { name: 'gender', label: 'Gender', type: 'select', options: OPTIONS.gender },
            { name: 'personalEmail', label: 'Personal email', type: 'email' }, { name: 'mobile', label: 'Mobile', type: 'phone', required: true }, { name: 'alternateMobile', label: 'Alternate mobile', type: 'phone' },
            { name: 'city', label: 'City' }, { name: 'state', label: 'State' }, { name: 'pinCode', label: 'PIN code', rules: [{ pattern: /^\d{6}$/, message: '6 digits' }] }, { name: 'address', label: 'Address', type: 'textarea', rows: 2 },
          ]} />
        </Card>
        <Card size="small" title="2. Academic details" extra={<Typography.Text type="secondary">Maintained by the college. Contact the TPO office for corrections.</Typography.Text>} style={{ marginBottom: 16 }}>
          <Descr items={[['Department', s.department?.name], ['Program', s.program?.name], ['Degree', s.degree], ['Batch', s.batch?.name], ['Section', s.section], ['Admission year', s.admissionYear], ['Graduation year', s.graduationYear], ['Current semester', s.currentSemester], ['CGPA', s.cgpa], ['Percentage', s.percentage], ['Academic status', s.academicStatus]]} />
        </Card>
        <Card size="small" title="3. Academic performance" style={{ marginBottom: 16 }}><Descr columns={2} items={[edu('tenth', '10th'), edu('twelfth', '12th'), edu('diploma', 'Diploma'), edu('ug', 'UG'), edu('pg', 'PG')].filter(Boolean)} /></Card>
        <Card size="small" title="4. Backlogs" style={{ marginBottom: 16 }}><Descr items={[['Active backlogs', s.activeBacklogs], ['Total backlogs', s.totalBacklogs], ['Cleared', (s.totalBacklogs || 0) - (s.activeBacklogs || 0)]]} /></Card>
        <Card size="small" title="5. Skills" style={{ marginBottom: 16 }}>
          <FieldGrid fields={[{ name: 'skills.programmingLanguages', label: 'Programming languages', type: 'tags', options: ['Java', 'Python', 'C', 'C++', 'JavaScript', 'SQL', 'Go'] }, { name: 'skills.technical', label: 'Technical skills', type: 'tags' }, { name: 'skills.frameworks', label: 'Frameworks', type: 'tags', options: ['React', 'Node.js', 'Spring', 'Django'] }, { name: 'skills.databases', label: 'Databases', type: 'tags', options: ['MySQL', 'PostgreSQL', 'MongoDB'] }, { name: 'skills.tools', label: 'Tools', type: 'tags', options: ['Git', 'Docker', 'Excel', 'AutoCAD'] }, { name: 'skills.soft', label: 'Soft skills', type: 'tags', options: ['Communication', 'Teamwork', 'Leadership'] }]} />
        </Card>
        <Card size="small" title="6. Projects" style={{ marginBottom: 16 }}><FieldGrid fields={[{ name: 'projects', label: '', type: 'list', itemLabel: 'project', fields: projectFields() }]} /></Card>
        <Card size="small" title="7. Certifications" style={{ marginBottom: 16 }}><FieldGrid fields={[{ name: 'certifications', label: '', type: 'list', itemLabel: 'certification', fields: certFields() }]} /></Card>
        <Card size="small" title="8. Internship experience" style={{ marginBottom: 16 }}><FieldGrid fields={[{ name: 'internships', label: '', type: 'list', itemLabel: 'internship', fields: internFields() }]} /></Card>
      </Form>
      <div className="sticky-actions"><span /><Button type="primary" loading={busy} onClick={save}>Save changes</Button></div>
    </>
  );
}

/** Page 47 */
export function AvailableDrives() {
  const nav = useNavigate();
  const [rows, setRows] = useState(null);
  const [f, setF] = useState({ eligibility: 'Eligible', status: 'Open' });
  useEffect(() => { api.get('/me/drives').then((r) => setRows(r.data)).catch(showError); }, []);
  const shown = useMemo(() => (rows || []).filter((d) =>
    (!f.eligibility || (f.eligibility === 'Eligible' ? d.eligible : !d.eligible)) &&
    (!f.status || (f.status === 'Open' ? ['Registration Open', 'Published'].includes(d.status) : true)) &&
    (!f.recruitmentType || d.recruitmentType === f.recruitmentType) && (!f.workMode || d.workMode === f.workMode) &&
    (!f.registration || d.registration === f.registration) && (!f.minCtc || (d.ctc || 0) >= f.minCtc) &&
    (!f.q || `${d.company?.name} ${d.jobRole} ${d.jobLocation}`.toLowerCase().includes(f.q.toLowerCase()))), [rows, f]);
  return (
    <>
      <PageHeader title="Placement Drives" subtitle="Drives you can see and your eligibility for each one." />
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Input.Search allowClear placeholder="Company, role or location" onChange={(e) => setF({ ...f, q: e.target.value })} style={{ width: 240 }} />
          <Segmented value={f.status} onChange={(v) => setF({ ...f, status: v })} options={[{ label: 'Open now', value: 'Open' }, { label: 'All', value: '' }]} />
          <Select allowClear placeholder="Eligibility" value={f.eligibility || undefined} onChange={(v) => setF({ ...f, eligibility: v })} options={opts(['Eligible', 'Not Eligible'])} style={{ width: 140 }} />
          <Select allowClear placeholder="Type" value={f.recruitmentType} onChange={(v) => setF({ ...f, recruitmentType: v })} options={opts(OPTIONS.recruitmentType)} style={{ width: 140 }} />
          <Select allowClear placeholder="Work mode" value={f.workMode} onChange={(v) => setF({ ...f, workMode: v })} options={opts(OPTIONS.workMode)} style={{ width: 130 }} />
          <Select allowClear placeholder="Min package" value={f.minCtc} onChange={(v) => setF({ ...f, minCtc: v })} options={[3, 5, 8, 10, 15].map((x) => ({ label: `≥ ${x} LPA`, value: x }))} style={{ width: 130 }} />
          <Select allowClear placeholder="My registration" value={f.registration} onChange={(v) => setF({ ...f, registration: v })} options={opts(['Not Registered', 'Registered', 'Withdrawn'])} style={{ width: 160 }} />
        </Space>
      </Card>
      {!rows ? <Skeleton active /> : !shown.length ? <Empty description="No drives match. Try 'All' or clear filters." /> : (
        <Row gutter={[16, 16]}>
          {shown.map((d) => (
            <Col xs={24} md={12} xl={8} key={d._id}>
              <Card hoverable onClick={() => nav(`/student/drives/${d._id}`)} className="drive-card" size="small">
                <Space align="start" style={{ width: '100%', justifyContent: 'space-between' }}>
                  <Space><CompanyAvatar name={d.company?.name} logo={d.company?.logo} size={44} /><div><Typography.Text strong>{d.company?.name}</Typography.Text><div>{d.jobRole}</div></div></Space>
                  <StatusTag value={d.status} />
                </Space>
                <Space wrap size={4} style={{ margin: '12px 0' }}><Tag color="green">{ctcText(d)}</Tag><Tag>{d.recruitmentType}</Tag><Tag icon={<EnvironmentOutlined />}>{d.jobLocation}</Tag><Tag>{d.workMode}</Tag></Space>
                <div><CalendarOutlined /> Drive {fmtDate(d.driveDate)} · Register by {fmtDate(d.deadline)} {['Registration Open'].includes(d.status) && <Tag color="orange">{daysLeft(d.deadline)}</Tag>}</div>
                <Divider style={{ margin: '12px 0' }} />
                <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                  {d.eligible ? <Tag icon={<CheckCircleTwoTone twoToneColor="#2f9e44" />} color="success">You are eligible</Tag> : <Tooltip title={d.reasons?.join('; ')}><Tag icon={<CloseCircleTwoTone twoToneColor="#e03131" />} color="error">Not eligible</Tag></Tooltip>}
                  {d.registration !== 'Not Registered' ? <StatusTag value={d.registration} /> : d.eligible && d.status === 'Registration Open' ? <Button type="primary" size="small">Register</Button> : null}
                </Space>
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </>
  );
}

/** Page 48 */
export function StudentDriveDetails() {
  const { id } = useParams();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [reg, setReg] = useState(false);
  const load = () => api.get(`/me/drives/${id}`).then((r) => setD(r.data)).catch(showError);
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Skeleton active />;
  const { drive: v, rounds, registration, jd, eligibility: el } = d;
  const open = v.status === 'Registration Open';
  const registered = registration && registration.status !== 'Withdrawn';
  const withdraw = () => {
    let reason = '';
    Modal.confirm({ title: 'Withdraw your registration?', content: <Input placeholder="Reason (optional)" onChange={(e) => { reason = e.target.value; }} />, okType: 'danger', okText: 'Withdraw', onOk: async () => { try { await api.post(`/me/registrations/${registration._id}/withdraw`, { reason }); message.success('Withdrawn'); load(); } catch (e) { showError(e); } } });
  };
  return (
    <>
      <PageHeader crumbs={[{ label: 'Placement Drives', to: '/student/drives' }, { label: v.company?.name }]}
        title={<Space><CompanyAvatar name={v.company?.name} logo={v.company?.logo} size={44} />{v.company?.name} – {v.jobRole}</Space>}
        subtitle={<Space wrap><StatusTag value={v.status} />{registration && <>My registration: <StatusTag value={registration.status} /></>}</Space>}
        extra={<>
          {(jd?.document || v.documents?.jd) && <Button icon={<DownloadOutlined />} href={jd?.document || v.documents?.jd} target="_blank">Download JD</Button>}
          {registered && v.registration?.allowWithdrawal && ['Registration Open', 'Published', 'Registration Closed'].includes(v.status) && <Button danger onClick={withdraw}>Withdraw</Button>}
          {!registered && open && <Button type="primary" disabled={!el.eligible} onClick={() => setReg(true)}>Register</Button>}
        </>} />
      {!el.eligible && <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="You are not eligible for this drive" description={el.reasons?.join(' · ')} />}
      {el.eligible && !registered && open && <Alert type="success" showIcon style={{ marginBottom: 16 }} message={`You are eligible. Registration closes ${fmtDateTime(v.schedule?.registrationEnd)} (${daysLeft(v.schedule?.registrationEnd)}).`} />}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16}>
          <Card size="small" title="Job information" style={{ marginBottom: 16 }}>
            <Descr items={[['Drive', v.name], ['Role', v.jobRole], ['Designation', v.jobTitle], ['Category', v.jobCategory], ['Employment', v.employmentType], ['Location', v.jobLocation], ['Work mode', v.workMode], ['Vacancies', v.vacancies]]} />
            <Typography.Paragraph style={{ marginTop: 12 }}>{v.description}</Typography.Paragraph>
            {jd && <><Divider plain orientation="left">Job description</Divider><Typography.Paragraph>{jd.summary}</Typography.Paragraph><Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{jd.responsibilities}</Typography.Paragraph>{jd.requiredSkills?.length > 0 && <div>Skills: {[...jd.requiredSkills, ...(jd.technicalSkills || [])].map((x) => <Tag key={x}>{x}</Tag>)}</div>}</>}
          </Card>
          <Card size="small" title="Selection process" style={{ marginBottom: 16 }}>
            <Steps direction="vertical" size="small" current={-1} items={rounds.map((r) => ({ title: `Round ${r.number}: ${r.name}`, description: `${r.type}${r.date ? ' · ' + fmtDate(r.date) : ''}${r.startTime ? ' ' + r.startTime : ''} · ${r.mode}` }))} />
          </Card>
          <Card size="small" title="Company">
            <Descr items={[['Industry', v.company?.industry], ['Website', v.company?.website && <a href={v.company.website} target="_blank" rel="noreferrer">{v.company.website}</a>], ['Careers page', v.company?.careersPage && <a href={v.company.careersPage} target="_blank" rel="noreferrer">Open</a>]]} />
            <Typography.Paragraph style={{ marginTop: 8 }}>{v.company?.description || v.company?.profile?.overview}</Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card size="small" title="Package" style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: '#2f9e44' }}>{v.package?.ctcType === 'Range' ? `${lpa(v.package?.minCtc)} – ${lpa(v.package?.maxCtc)}` : lpa(v.package?.annualCtc)}</div>
            <Descr columns={2} items={[['Fixed', lpa(v.package?.fixed)], ['Variable', lpa(v.package?.variable)], ['Bonus', lpa(v.package?.bonus)], ['Joining bonus', lpa(v.package?.joiningBonus)], v.package?.stipend && ['Stipend', `₹${v.package.stipend}/month`], ['Bond', v.package?.bondApplicable ? `${v.package.bondDuration || ''} ₹${v.package.bondAmount || ''}` : 'No bond']].filter(Boolean)} />
          </Card>
          <Card size="small" title="Eligibility — your check" style={{ marginBottom: 16 }}>
            <List size="small" dataSource={el.rules} locale={{ emptyText: 'Open to all' }} renderItem={(r) => <List.Item>{r.ok ? <CheckCircleTwoTone twoToneColor="#2f9e44" /> : <CloseCircleTwoTone twoToneColor="#e03131" />} {r.rule}{r.mine !== undefined && <Typography.Text type="secondary"> (yours: {r.mine ?? '—'})</Typography.Text>}</List.Item>} />
          </Card>
          <Card size="small" title="Schedule" style={{ marginBottom: 16 }}>
            <Descr columns={1} items={[['Drive date', fmtDate(v.schedule?.driveDate)], ['Reporting time', v.schedule?.reportingTime], ['Venue', v.schedule?.mode === 'Online' ? <a href={v.schedule?.meetingLink}>Online link</a> : v.schedule?.venue], ['Register by', fmtDateTime(v.schedule?.registrationEnd)]]} />
          </Card>
          <Card size="small" title="Instructions & documents">
            <Descr columns={1} items={[['Instructions', v.instructions?.student], ['Dress code', v.instructions?.dressCode], ['Carry', v.instructions?.documentsToCarry], ['Brochure', v.documents?.brochure && <a href={v.documents.brochure} target="_blank" rel="noreferrer">Download</a>]]} />
          </Card>
        </Col>
      </Row>
      <RegisterModal open={reg} drive={v} onClose={() => setReg(false)} onDone={() => { setReg(false); load(); }} />
    </>
  );
}

function RegisterModal({ open, drive, onClose, onDone }) {
  const [resumes, setResumes] = useState([]);
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { if (open) { setErr(null); api.get('/me/resumes').then((r) => { setResumes(r.data); form.setFieldsValue({ resume: r.data.find((x) => x.isDefault)?._id }); }); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} onCancel={onClose} title={`Register for ${drive.company?.name}`} okText="Confirm registration" confirmLoading={busy} onOk={async () => {
      const v = await form.validateFields();
      setBusy(true); setErr(null);
      try { await api.post(`/me/drives/${drive._id}/register`, v); Modal.success({ title: 'You are registered!', content: drive.registration?.confirmationMessage || 'You will get updates on the portal and by email.' }); onDone(); } catch (e) { setErr(errMsg(e)); }
      setBusy(false);
    }}>
      {err && <Alert type="error" showIcon message={err} style={{ marginBottom: 12 }} />}
      {drive.registration?.instructions && <Alert type="info" message={drive.registration.instructions} style={{ marginBottom: 12 }} />}
      <Form form={form} layout="vertical">
        <Form.Item name="resume" label="Resume to submit" rules={[{ required: drive.registration?.resumeMandatory, message: 'Choose a resume' }]} extra={!resumes.length && <a href="/student/resumes">Upload a resume first →</a>}>
          <Radio.Group style={{ width: '100%' }}><Space direction="vertical">{resumes.map((r) => <Radio key={r._id} value={r._id}>{r.name} (v{r.version}){r.isDefault && <Tag style={{ marginLeft: 6 }}>Default</Tag>}</Radio>)}</Space></Radio.Group>
        </Form.Item>
        {drive.registration?.declarationRequired && <Form.Item name="declaration" valuePropName="checked" rules={[{ validator: (_, v) => (v ? Promise.resolve() : Promise.reject(new Error('Please accept'))) }]}><Checkbox>I declare that the information in my profile is true and complete.</Checkbox></Form.Item>}
        {drive.registration?.consentRequired && <Form.Item name="consent" valuePropName="checked" rules={[{ validator: (_, v) => (v ? Promise.resolve() : Promise.reject(new Error('Please accept'))) }]}><Checkbox>I agree to share my profile and resume with {drive.company?.name}.</Checkbox></Form.Item>}
      </Form>
      <Typography.Text type="secondary">A copy of the selected resume is saved with this application. Changing your resume later will not affect it.</Typography.Text>
    </Modal>
  );
}

/** Page 49 */
export function MyRegistrations() {
  const nav = useNavigate();
  const [rows, setRows] = useState(null);
  const [f, setF] = useState('All');
  const load = () => api.get('/me/registrations').then((r) => setRows(r.data)).catch(showError);
  useEffect(() => { load(); }, []);
  const shown = (rows || []).filter((r) => f === 'All' || r.status === f);
  return (
    <>
      <PageHeader title="My Registrations" />
      <Segmented value={f} onChange={setF} options={['All', 'Registered', 'Approved', 'Pending Approval', 'Withdrawn', 'Rejected']} style={{ marginBottom: 12 }} />
      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table size="middle" rowKey="_id" loading={!rows} dataSource={shown} scroll={{ x: 'max-content' }} onRow={(r) => ({ onClick: () => nav(`/student/drives/${r.drive?._id}`), style: { cursor: 'pointer' } })}
          columns={[{ title: 'Registration', dataIndex: 'regId' }, { title: 'Company', render: (_, r) => r.drive?.company?.name }, { title: 'Role', dataIndex: ['drive', 'jobRole'] }, { title: 'Package', render: (_, r) => lpa(r.drive?.package?.annualCtc) }, { title: 'Drive date', render: (_, r) => fmtDate(r.drive?.schedule?.driveDate) }, { title: 'Registered on', dataIndex: 'createdAt', render: fmtDate }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Eligibility', dataIndex: 'eligible', render: (v) => <StatusTag value={v ? 'Eligible' : 'Not Eligible'} /> }, { title: 'Attendance', dataIndex: 'attendance', render: (v) => <StatusTag value={v} /> }, { title: 'Current round', dataIndex: 'currentRound' }, { title: 'Latest result', dataIndex: 'latestResult', render: (v) => <StatusTag value={v} /> }, { title: 'Offer', dataIndex: 'offerStatus', render: (v) => <StatusTag value={v} /> },
            { title: '', render: (_, r) => r.status !== 'Withdrawn' && ['Registration Open', 'Published'].includes(r.drive?.status) && <Button size="small" danger onClick={(e) => { e.stopPropagation(); Modal.confirm({ title: 'Withdraw?', okType: 'danger', onOk: async () => { try { await api.post(`/me/registrations/${r._id}/withdraw`); message.success('Withdrawn'); load(); } catch (er) { showError(er); } } }); }}>Withdraw</Button> }]} />
      </Card>
    </>
  );
}

/** Page 50 — upcoming drives with QR check-in pass */
export function UpcomingDrives() {
  const [d, setD] = useState(null);
  const [qr, setQr] = useState(false);
  useEffect(() => { api.get('/me/upcoming').then((r) => setD(r.data)).catch(showError); }, []);
  const ics = (e) => {
    const dt = dayjs(e.date).format('YYYYMMDD');
    const t = (e.time || '09:00').replace(':', '');
    const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', `DTSTART:${dt}T${t}00`, `SUMMARY:${e.company} – ${e.kind}`, `LOCATION:${e.room || e.venue || ''}`, `DESCRIPTION:${e.instructions || ''}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' })); a.download = 'placement.ics'; a.click();
  };
  if (!d) return <Skeleton active />;
  return (
    <>
      <PageHeader title="Upcoming Drives" subtitle="Your registered drives and rounds, with room and seat." extra={<Button type="primary" icon={<QrcodeOutlined />} onClick={() => setQr(true)}>My check-in QR</Button>} />
      {!d.events.length ? <Empty description="Nothing upcoming. Register for a drive to see it here." /> : (
        <Row gutter={[16, 16]}>
          {d.events.map((e, i) => (
            <Col xs={24} lg={12} key={i}>
              <Card size="small" title={<Space><CompanyAvatar name={e.company} logo={e.logo} size={28} />{e.company} – {e.role}</Space>} extra={<Tag color="blue">{e.kind}</Tag>}
                actions={[<Button type="link" key="c" icon={<CalendarOutlined />} onClick={() => ics(e)}>Add to calendar</Button>, <Button type="link" key="q" icon={<QrcodeOutlined />} onClick={() => setQr(true)}>Check-in QR</Button>]}>
                <Descr columns={2} items={[['Date', fmtDate(e.date)], ['Reporting time', e.time], ['Venue', e.venue], ['Room', e.room || 'Not allocated yet'], ['Seat', e.seat], ['Package', lpa(e.ctc)], ['Documents', e.documents], ['Dress code', e.dressCode], ['Contact', [e.contactPerson, e.contactNumber].filter(Boolean).join(' · ')], ['Instructions', e.instructions]]} />
              </Card>
            </Col>
          ))}
        </Row>
      )}
      <Modal open={qr} onCancel={() => setQr(false)} footer={null} title="Your check-in QR" centered>
        <div style={{ textAlign: 'center' }}><QRCodeSVG value={d.qr} size={240} includeMargin /><Typography.Paragraph type="secondary">Show this at the venue. The TPO team scans it to mark you present.</Typography.Paragraph></div>
      </Modal>
    </>
  );
}

/** Page 51 */
export function MyAttendance() {
  const [rows, setRows] = useState(null);
  const [req, setReq] = useState(null);
  const [form] = Form.useForm();
  const load = () => api.get('/me/attendance').then((r) => setRows(r.data)).catch(showError);
  useEffect(() => { load(); }, []);
  return (
    <>
      <PageHeader title="My Attendance" subtitle="You can't change attendance yourself. If something is wrong, request a correction." />
      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table size="middle" rowKey="_id" loading={!rows} dataSource={rows || []} scroll={{ x: 'max-content' }}
          columns={[{ title: 'Company', render: (_, r) => r.drive?.company?.name }, { title: 'Drive', dataIndex: ['drive', 'code'] }, { title: 'Round', render: (_, r) => r.round?.name || 'Drive day' }, { title: 'Date', render: (_, r) => fmtDate(r.round?.date || r.drive?.schedule?.driveDate) }, { title: 'Time', render: (_, r) => r.round?.startTime || r.drive?.schedule?.reportingTime }, { title: 'Venue', dataIndex: 'venue' }, { title: 'Room', dataIndex: 'room' }, { title: 'Seat', dataIndex: 'seat' }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Check-in', dataIndex: 'checkInTime', render: (v) => (v ? dayjs(v).format('HH:mm') : '—') }, { title: 'Marked by', dataIndex: ['markedBy', 'fullName'] },
            { title: 'Correction', render: (_, r) => (r.correction ? <StatusTag value={r.correction.status} /> : <Button size="small" onClick={() => { form.resetFields(); setReq(r); }}>Request correction</Button>) }]} />
      </Card>
      <Modal open={!!req} title="Request attendance correction" okText="Submit request" onCancel={() => setReq(null)} onOk={async () => {
        const v = await form.validateFields();
        try { await api.post(`/me/attendance/${req._id}/correction`, v); message.success('Request sent to the TPO office'); setReq(null); load(); } catch (e) { showError(e); }
      }}>
        {req && <Descr columns={2} items={[['Drive', req.drive?.company?.name], ['Round', req.round?.name || 'Drive day'], ['Date', fmtDate(req.createdAt)], ['Current status', <StatusTag value={req.status} />]]} />}
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="requestedStatus" label="Correct status" rules={[{ required: true }]}><Select options={opts(['Present', 'Late', 'Excused'])} /></Form.Item>
          <Form.Item name="reason" label="Reason" rules={[{ required: true, message: 'Please explain' }]}><Input.TextArea rows={3} /></Form.Item>
          <Form.Item name="document" label="Supporting document (optional)"><FileField /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/** Page 52 */
export function MyRounds() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/me/rounds').then((r) => setRows(r.data)).catch(showError); }, []);
  const color = { Qualified: 'green', 'Not Qualified': 'red', 'On Hold': 'orange', 'Pending Result': 'blue', Scheduled: 'blue', Upcoming: 'gray', 'Not Reached': 'gray' };
  if (!rows) return <Skeleton active />;
  return (
    <>
      <PageHeader title="My Round Progress" />
      {!rows.length ? <Empty description="Register for a drive to track your rounds here." /> : (
        <Row gutter={[16, 16]}>
          {rows.map((d) => (
            <Col xs={24} lg={12} key={d.drive}>
              <Card size="small" title={<Space><CompanyAvatar name={d.company} logo={d.logo} size={28} />{d.company} – {d.role}</Space>} extra={<StatusTag value={d.status} />}>
                <Timeline items={d.timeline.map((r) => ({
                  color: color[r.status] || 'gray',
                  children: (
                    <div>
                      <Space wrap><b>Round {r.number}: {r.name}</b><Tag>{r.type}</Tag><Tag color={color[r.status]}>{r.status}</Tag>{r.isFinal && <Tag color="purple">Final</Tag>}</Space>
                      <div><Typography.Text type="secondary">{r.date ? fmtDate(r.date) : 'Date to be announced'}{r.time ? ` · ${r.time}` : ''}{r.venue ? ` · ${r.venue}` : ''}</Typography.Text></div>
                      {r.attendance && <div>Attendance: <StatusTag value={r.attendance} /></div>}
                      {r.score != null && <div>Score: <b>{r.score}</b> / {r.maxScore}</div>}
                      {r.remarks && <div>Remarks: {r.remarks}</div>}
                      {r.instructions && r.status === 'Scheduled' && <Alert type="info" message={r.instructions} style={{ marginTop: 4 }} />}
                    </div>
                  ),
                }))} />
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </>
  );
}

/** Page 53 */
export function MyResults() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/me/results').then((r) => setRows(r.data)).catch(showError); }, []);
  return (
    <>
      <PageHeader title="My Results" subtitle="Results appear here once the TPO office publishes them." />
      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table size="middle" rowKey="_id" loading={!rows} dataSource={rows || []} scroll={{ x: 'max-content' }}
          columns={[{ title: 'Company', render: (_, r) => r.drive?.company?.name, filters: [...new Set((rows || []).map((r) => r.drive?.company?.name))].map((x) => ({ text: x, value: x })), onFilter: (v, r) => r.drive?.company?.name === v }, { title: 'Drive', dataIndex: ['drive', 'code'] }, { title: 'Round', render: (_, r) => r.round?.name }, { title: 'Date', render: (_, r) => fmtDate(r.round?.date) }, { title: 'Attendance', dataIndex: 'attendance', render: (v) => <StatusTag value={v} /> }, { title: 'Score', dataIndex: 'score', render: (v) => v ?? '—' }, { title: 'Max', dataIndex: 'maxScore' }, { title: '%', dataIndex: 'percentage' }, { title: 'Result', dataIndex: 'result', render: (v) => <StatusTag value={v} /> }, { title: 'Remarks', dataIndex: 'remarks' }, { title: 'Next round', render: (_, r) => (r.result === 'Qualified' ? (r.nextRound ? 'Yes' : 'Final selection') : '—') }, { title: 'Published', dataIndex: 'publishedAt', render: fmtDate }]} />
      </Card>
    </>
  );
}

/** Page 54 */
export function MyOffers() {
  const [rows, setRows] = useState(null);
  const [view, setView] = useState(null);
  const [respond, setRespond] = useState(null);
  const [form] = Form.useForm();
  const load = () => api.get('/me/offers').then((r) => setRows(r.data)).catch(showError);
  useEffect(() => { load(); }, []);
  const response = Form.useWatch('response', form);
  if (!rows) return <Skeleton active />;
  return (
    <>
      <PageHeader title="My Offers" />
      {!rows.length ? <Empty description="No offers yet. Keep going!" /> : (
        <Row gutter={[16, 16]}>
          {rows.map((o) => (
            <Col xs={24} lg={12} key={o._id}>
              <Card size="small" title={<Space><CompanyAvatar name={o.company?.name} logo={o.company?.logo} size={32} />{o.company?.name}</Space>} extra={<StatusTag value={o.status} />}
                actions={[
                  <Button type="link" key="v" onClick={() => setView(o)}>View offer</Button>,
                  o.offerLetter && <Button type="link" key="d" icon={<DownloadOutlined />} href={o.offerLetter} target="_blank">Offer letter</Button>,
                  o.status === 'Pending Response' && <Button type="primary" key="r" onClick={() => { form.resetFields(); setRespond(o); }}>Respond</Button>,
                ].filter(Boolean)}>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#2f9e44' }}>{lpa(o.salary?.annualCtc)}</div>
                <Descr columns={2} items={[['Role', o.jobRole], ['Designation', o.designation], ['Location', o.location], ['Offer date', fmtDate(o.offerDate)], o.status === 'Pending Response' && ['Respond by', <b style={{ color: '#e8590c' }}>{fmtDate(o.responseDeadline)}</b>], ['Joining', <StatusTag value={o.joiningStatus} />]].filter(Boolean)} />
              </Card>
            </Col>
          ))}
        </Row>
      )}
      <Modal open={!!view} onCancel={() => setView(null)} footer={null} width={720} title={view && `${view.company?.name} — ${view.jobRole}`}>
        {view && <>
          <Divider orientation="left" plain>Salary</Divider>
          <Descr items={[['Annual CTC', lpa(view.salary?.annualCtc)], ['Fixed', lpa(view.salary?.fixed)], ['Variable', lpa(view.salary?.variable)], ['Monthly', view.salary?.monthly && `₹${Number(view.salary.monthly).toLocaleString('en-IN')}`], ['Bonus', lpa(view.salary?.bonus)], ['Joining bonus', lpa(view.salary?.joiningBonus)], ['Other benefits', view.salary?.otherBenefits]]} />
          <Divider orientation="left" plain>Job</Divider>
          <Descr items={[['Role', view.jobRole], ['Designation', view.designation], ['Location', view.location], ['Work mode', view.workMode], ['Employment type', view.employmentType || view.offerType]]} />
          <Divider orientation="left" plain>Offer</Divider>
          <Descr items={[['Offer date', fmtDate(view.offerDate)], ['Acceptance deadline', fmtDate(view.responseDeadline)], ['Joining date', fmtDate(view.joiningDate)], ['Probation', view.probation], ['Bond', view.bond], ['Offer letter', view.offerLetter && <a href={view.offerLetter} target="_blank" rel="noreferrer">Download</a>]]} />
        </>}
      </Modal>
      <Modal open={!!respond} title="Respond to offer" okText="Submit response" okButtonProps={{ danger: response === 'Decline' }} onCancel={() => setRespond(null)} onOk={async () => {
        const v = await form.validateFields();
        Modal.confirm({ title: `${v.response} this offer?`, content: 'This cannot be undone from the portal.', okType: v.response === 'Decline' ? 'danger' : 'primary', onOk: async () => {
          try { await api.post(`/me/offers/${respond._id}/respond`, v); message.success(v.response === 'Accept' ? 'Congratulations! Offer accepted.' : 'Response recorded'); setRespond(null); load(); } catch (e) { showError(e); }
        } });
      }}>
        {respond && <Alert type="info" showIcon style={{ marginBottom: 12 }} message={`${respond.company?.name} · ${respond.jobRole} · ${lpa(respond.salary?.annualCtc)}`} description={`Respond by ${fmtDate(respond.responseDeadline)}`} />}
        <Form form={form} layout="vertical">
          <Form.Item name="response" label="Your response" rules={[{ required: true }]}><Radio.Group optionType="button" buttonStyle="solid" options={['Accept', 'Decline']} /></Form.Item>
          {response === 'Decline' && <Form.Item name="declineReason" label="Reason for declining" rules={[{ required: true }]}><Select options={opts(['Accepted another offer', 'Higher studies', 'Location', 'Package', 'Role not suitable', 'Other'])} /></Form.Item>}
          <Form.Item name="remarks" label="Remarks (optional)"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="confirmation" valuePropName="checked" rules={[{ validator: (_, v) => (v ? Promise.resolve() : Promise.reject(new Error('Please confirm'))) }]}><Checkbox>I confirm this response is final.</Checkbox></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/** Page 55 */
export function MyNotifications() {
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [cat, setCat] = useState('All');
  const load = () => api.get('/me/notifications').then((r) => setD(r.data)).catch(showError);
  useEffect(() => { load(); }, []);
  const read = async (id) => { await api.post('/me/notifications/read', { id }); load(); };
  const items = (d?.items || []).filter((n) => cat === 'All' || (cat === 'Unread' ? !n.readAt : n.notification?.category?.includes(cat)));
  return (
    <>
      <PageHeader title="Notifications" subtitle={d ? `${d.unread} unread` : ''} extra={<Button onClick={() => read()}>Mark all as read</Button>} />
      <Segmented value={cat} onChange={setCat} options={['All', 'Unread', 'Drive', 'Registration', 'Room', 'Result', 'Shortlist', 'Selection', 'Offer']} style={{ marginBottom: 12 }} />
      <Card size="small">
        <List loading={!d} dataSource={items} locale={{ emptyText: 'No notifications' }} renderItem={(n) => (
          <List.Item className={n.readAt ? '' : 'unread'} actions={[!n.readAt && <Button size="small" type="link" onClick={() => read(n._id)}>Mark read</Button>, n.notification?.drive && <Button size="small" type="link" onClick={() => { read(n._id); nav(`/student/drives/${n.notification.drive._id}`); }}>View drive</Button>].filter(Boolean)}>
            <List.Item.Meta avatar={<Badge dot={!n.readAt}><BellOutlined style={{ fontSize: 20, color: '#1a56db' }} /></Badge>}
              title={<Space wrap>{n.title}<Tag>{n.notification?.category}</Tag></Space>}
              description={<><div style={{ color: '#333' }}>{n.message}</div><Typography.Text type="secondary">{fmtDateTime(n.createdAt)}{n.notification?.company ? ` · ${n.notification.company.name}` : ''}</Typography.Text></>} />
          </List.Item>
        )} />
      </Card>
    </>
  );
}

/** Page 56 */
export function Resumes() {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/me/resumes').then((r) => setRows(r.data)).catch(showError);
  useEffect(() => { load(); }, []);
  const rename = (r) => { let name = r.name; Modal.confirm({ title: 'Rename resume', content: <Input defaultValue={r.name} onChange={(e) => { name = e.target.value; }} />, onOk: async () => { await api.put(`/me/resumes/${r._id}`, { name }); load(); } }); };
  return (
    <>
      <PageHeader title="Resume Management" subtitle="Keep several versions and choose a default. Each application keeps the resume you submitted with it." />
      <Upload.Dragger accept=".pdf,.doc,.docx" showUploadList={false} disabled={busy} style={{ marginBottom: 16 }} customRequest={async ({ file }) => {
        if (file.size > 2 * 1024 * 1024) { message.error('Resume must be under 2 MB'); return; }
        setBusy(true);
        try { const u = await uploadFile(file); await api.post('/me/resumes', { name: file.name.replace(/\.[^.]+$/, ''), file: u.url, fileName: u.name, fileSize: u.size, fileType: u.type }); message.success('Resume uploaded'); load(); } catch (e) { showError(e); }
        setBusy(false);
      }}>
        <p className="ant-upload-drag-icon"><InboxOutlined /></p><p>Drop your resume here or click to upload</p><p className="ant-upload-hint">PDF preferred · up to 2 MB</p>
      </Upload.Dragger>
      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table rowKey="_id" loading={!rows} dataSource={rows || []} scroll={{ x: 'max-content' }} locale={{ emptyText: 'No resumes yet' }}
          columns={[{ title: 'Default', dataIndex: 'isDefault', width: 70, render: (v, r) => (v ? <StarFilled style={{ color: '#f59f00' }} /> : <Tooltip title="Set as default"><StarOutlined style={{ cursor: 'pointer' }} onClick={async () => { await api.put(`/me/resumes/${r._id}`, { isDefault: true }); load(); }} /></Tooltip>) },
            { title: 'Name', dataIndex: 'name' }, { title: 'Version', dataIndex: 'version' }, { title: 'File', dataIndex: 'fileName' }, { title: 'Type', dataIndex: 'fileType', render: (v) => String(v || '').toUpperCase() }, { title: 'Size', dataIndex: 'fileSize', render: (v) => (v ? `${Math.round(v / 1024)} KB` : '—') }, { title: 'Uploaded', dataIndex: 'createdAt', render: fmtDate }, { title: 'Updated', dataIndex: 'updatedAt', render: fmtDate },
            { title: '', render: (_, r) => <Space><Button size="small" href={r.file} target="_blank">Preview</Button><Button size="small" href={r.file} download>Download</Button><Button size="small" icon={<EditOutlined />} onClick={() => rename(r)} /><Button size="small" danger icon={<DeleteOutlined />} onClick={() => Modal.confirm({ title: 'Delete this resume?', content: 'Applications you already submitted keep their copy.', okType: 'danger', onOk: async () => { await api.delete(`/me/resumes/${r._id}`); load(); } })} /></Space> }]} />
      </Card>
    </>
  );
}
