import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Modal, Input, message, Card, Tabs, Space, Steps, Skeleton, Typography, Tag, Table, Dropdown } from 'antd';
import { PlusOutlined, EditOutlined, CopyOutlined, SendOutlined, StopOutlined, PauseCircleOutlined, CheckCircleOutlined, LockOutlined, UnlockOutlined, EyeOutlined, DownOutlined } from '@ant-design/icons';
import DataTable, { col } from '../../components/DataTable';
import { PageHeader, StatusTag, Descr, CompanyAvatar, Kpi, KpiGrid } from '../../components/ui';
import { api, R, showError } from '../../api';
import { OPTIONS, fmtDate, lpa, fmtDateTime } from '../../utils';
import { useAuth } from '../../auth';
import { EligiblePanel, RegistrationsPanel, RoomsPanel, AttendancePanel, RoundsPanel, ResultsPanel, ShortlistPanel, SelectionPanel, DriveOffersPanel, DriveNotificationsPanel, ActivityPanel } from '../tpo/Ops';

export function driveAction(id, action, onDone) {
  const needReason = ['postpone', 'cancel'].includes(action);
  let reason = '';
  const labels = { publish: 'Publish this drive and notify eligible students?', 'close-registration': 'Close registration? Round 1 candidates will be set from the registered list.', 'open-registration': 'Re-open registration?', complete: 'Mark this drive as completed?', postpone: 'Postpone this drive?', cancel: 'Cancel this drive?', start: 'Mark this drive as ongoing?', schedule: 'Mark as scheduled?' };
  Modal.confirm({
    title: labels[action], okType: action === 'cancel' ? 'danger' : 'primary',
    content: needReason ? <Input.TextArea autoFocus placeholder="Reason — registered students will be told" onChange={(e) => { reason = e.target.value; }} /> : undefined,
    onOk: async () => {
      try {
        if (action === 'publish') await api.post(`/tpo/drives/${id}/eligibility/generate`);
        await api.post(`/tpo/drives/${id}/status`, { action, reason });
        message.success('Drive updated'); onDone?.();
      } catch (e) { showError(e); throw e; }
    },
  });
}

const statusActions = (r) => ({
  Draft: ['publish'], 'Pending Approval': ['publish'], Published: ['open-registration', 'postpone', 'cancel'],
  'Registration Open': ['close-registration', 'postpone', 'cancel'], 'Registration Closed': ['open-registration', 'start', 'postpone', 'cancel'],
  Scheduled: ['start', 'postpone', 'cancel'], Ongoing: ['complete', 'postpone'], Postponed: ['open-registration', 'cancel'], Completed: [], Cancelled: [],
}[r.status] || []);
const ACTION_LABEL = { publish: 'Publish', 'open-registration': 'Open registration', 'close-registration': 'Close registration', start: 'Mark ongoing', complete: 'Complete drive', postpone: 'Postpone', cancel: 'Cancel drive', schedule: 'Mark scheduled' };
const ACTION_ICON = { publish: <SendOutlined />, 'close-registration': <LockOutlined />, 'open-registration': <UnlockOutlined />, complete: <CheckCircleOutlined />, postpone: <PauseCircleOutlined />, cancel: <StopOutlined /> };

/** Page 11 (Drive list) and Page 34 (Admin drives, view-only) */
export function DriveList({ portal = 'tpo' }) {
  const nav = useNavigate();
  const { can } = useAuth();
  const [k, setK] = useState(0);
  const [counts, setCounts] = useState({});
  const tpo = portal === 'tpo';
  useEffect(() => {
    api.get('/analytics/reports/drive-wise').then((r) => setCounts(Object.fromEntries(r.data.rows.map((x) => [x.code, x])))).catch(() => {});
  }, [k]);
  const c = (r, f) => counts[r.code]?.[f] ?? '—';
  return (
    <>
      <PageHeader title="Placement Drives" subtitle={tpo ? 'Every drive and where it stands. Click a drive to manage it.' : 'View-only. Click a drive to see its details and published results.'}
        extra={tpo && can('drives', 'create') && <Button type="primary" icon={<PlusOutlined />} onClick={() => nav('/tpo/drives/new')}>Create drive</Button>} />
      <DataTable
        resource="drives" refreshKey={k} exportTitle="Placement drives" searchPlaceholder="Search drive, code or role" defaultSort="-schedule.driveDate"
        onRowClick={(r) => nav(`/${portal}/drives/${r._id}`)}
        columns={[
          col('Drive Code', 'code', { fixed: 'left' }),
          col('Company', 'company.name', { render: (v, r) => <Space><CompanyAvatar name={v} logo={r.company?.logo} size={24} /><a>{v}</a></Space> }),
          tpo && col('Drive Name', 'name'), col('Job Role', 'jobRole'), col('Academic Year', 'academicYear.name'),
          col('Batch', 'graduationBatches', { render: (v) => (v || []).map((b) => b.code).join(', ') }),
          col('Drive Date', 'schedule.driveDate', { render: fmtDate, sorter: true }), col('Registration Deadline', 'schedule.registrationEnd', { render: fmtDate, sorter: true }),
          tpo && col('Location', 'jobLocation'), col('Package', 'package.annualCtc', { render: lpa, sorter: true }),
          col('Eligible', 'eligible', { export: false, render: (_, r) => c(r, 'eligible') }), col('Registered', 'registered', { export: false, render: (_, r) => c(r, 'registered') }),
          col('Appeared', 'appeared', { export: false, render: (_, r) => c(r, 'appeared') }), col('Final Selected', 'selected', { export: false, render: (_, r) => c(r, 'selected') }),
          tpo && col('Offers', 'offers', { export: false, render: (_, r) => c(r, 'offers') }),
          col('Status', 'status', { render: (v) => <StatusTag value={v} /> }),
        ].filter(Boolean)}
        filters={[
          { name: 'academicYear', label: 'Academic year', type: 'lookup', resource: 'academic-years' },
          { name: 'graduationBatches', label: 'Batch', type: 'lookup', resource: 'batches' },
          { name: 'company', label: 'Company', type: 'lookup', resource: 'companies' },
          { name: 'eligibility.departments', label: 'Department', type: 'lookup', resource: 'departments' },
          { name: 'driveType', label: 'Drive type', options: OPTIONS.driveType }, { name: 'recruitmentType', label: 'Recruitment', options: OPTIONS.recruitmentType },
          { name: 'package.annualCtc', label: 'Package', type: 'numRange' }, { name: 'schedule.driveDate', label: 'Date', type: 'dateRange' },
          { name: 'status', label: 'Status', options: OPTIONS.driveStatus, multiple: true },
        ]}
        rowActions={tpo ? (r, load) => [
          { key: 'view', label: 'View drive', icon: <EyeOutlined />, onClick: () => nav(`/tpo/drives/${r._id}`) },
          can('drives', 'edit') && !['Completed', 'Cancelled'].includes(r.status) && { key: 'edit', label: 'Edit drive', icon: <EditOutlined />, onClick: () => nav(`/tpo/drives/${r._id}/edit`) },
          can('drives', 'create') && { key: 'dup', label: 'Duplicate drive', icon: <CopyOutlined />, onClick: async () => { try { const d = (await api.post(`/tpo/drives/${r._id}/duplicate`)).data; message.success('Copy created as a draft'); nav(`/tpo/drives/${d._id}/edit`); } catch (e) { showError(e); } } },
          ...(can('drives', 'publish') ? statusActions(r).map((a) => ({ key: a, label: ACTION_LABEL[a], icon: ACTION_ICON[a], danger: a === 'cancel', onClick: () => driveAction(r._id, a, () => setK((x) => x + 1)) })) : []),
        ].filter(Boolean) : undefined}
      />
    </>
  );
}

/** Page 13: Drive details — the drive's control room (TPO) / view (Admin) */
export function DriveDetails({ portal = 'tpo' }) {
  const { id } = useParams();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { can } = useAuth();
  const [d, setD] = useState(null);
  const [sum, setSum] = useState(null);
  const [jd, setJd] = useState(null);
  const [k, setK] = useState(0);
  const [adminCounts, setAdminCounts] = useState({});
  const tpo = portal === 'tpo';
  const reload = () => setK((x) => x + 1);
  useEffect(() => {
    R.get('drives', id).then(setD).catch(showError);
    R.all('jds', { drive: id }, '-version').then((x) => setJd(x[0])).catch(() => {});
    if (tpo) api.get(`/tpo/drives/${id}/summary`).then((r) => setSum(r.data)).catch(() => {});
    else api.get('/analytics/reports/drive-wise', { params: { drive: id } }).then((r) => setAdminCounts(r.data.rows[0] || {})).catch(() => {});
  }, [id, k]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Skeleton active />;
  const tab = sp.get('tab') || 'overview';
  const setTab = (t) => setSp({ tab: t }, { replace: true });
  const counts = sum || adminCounts;
  const nextStep = sum?.steps?.find((s) => !s.done);
  const goto = { eligibility: 'eligible', publish: 'overview', registration: 'registrations', rooms: 'rooms', attendance: 'attendance', selection: 'selection', offers: 'offers' };
  const rd = (x) => x || '—';

  const tabs = [
    { key: 'overview', label: 'Overview', children: (
      <>
        <Descr items={[['Drive name', d.name], ['Company', d.company?.name], ['Academic year', d.academicYear?.name], ['Batches', (d.graduationBatches || []).map((b) => b.name).join(', ')], ['Drive type', d.driveType], ['Recruitment', d.recruitmentType], ['Job category', d.jobCategory], ['Employment', d.employmentType], ['Work mode', d.workMode], ['Location', d.jobLocation], ['Vacancies', d.vacancies],
          ['Package', d.package?.ctcType === 'Range' ? `${lpa(d.package?.minCtc)} – ${lpa(d.package?.maxCtc)}` : lpa(d.package?.annualCtc)], ['Fixed / Variable', `${lpa(d.package?.fixed)} / ${lpa(d.package?.variable)}`], ['Bond', d.package?.bondApplicable ? `${rd(d.package.bondDuration)} · ₹${rd(d.package.bondAmount)}` : 'No'],
          ['Drive date', fmtDate(d.schedule?.driveDate)], ['Reporting', `${fmtDate(d.schedule?.reportingDate || d.schedule?.driveDate)} ${d.schedule?.reportingTime || ''}`], ['Registration window', `${fmtDateTime(d.schedule?.registrationStart)} → ${fmtDateTime(d.schedule?.registrationEnd)}`],
          ['Mode / Venue', d.schedule?.mode === 'Online' ? d.schedule?.meetingLink : d.schedule?.venue], ['Contact', [d.schedule?.contactPerson, d.schedule?.contactNumber].filter(Boolean).join(' · ')], d.statusReason && ['Status reason', d.statusReason]]} />
        <Typography.Paragraph style={{ marginTop: 16 }}>{d.description}</Typography.Paragraph>
        <Descr columns={2} items={[['Student instructions', d.instructions?.student], ['Dress code', d.instructions?.dressCode], ['Documents to carry', d.instructions?.documentsToCarry], ['Reporting instructions', d.instructions?.reporting]]} />
      </>
    ) },
    { key: 'jd', label: 'Job description', children: jd ? (
      <Descr columns={2} items={[['Title', jd.title], ['Version', jd.version], ['Summary', jd.summary], ['Responsibilities', <span style={{ whiteSpace: 'pre-line' }}>{jd.responsibilities}</span>], ['Qualifications', jd.qualifications], ['Skills', [...(jd.requiredSkills || []), ...(jd.technicalSkills || [])].join(', ')], ['Selection process', jd.selectionProcess], ['JD document', jd.document && <a href={jd.document} target="_blank" rel="noreferrer">Download</a>]]} />
    ) : <Typography.Text type="secondary">No job description yet.</Typography.Text> },
    { key: 'eligibility', label: 'Eligibility', children: <Descr items={[['Departments', (d.eligibility?.departments || []).length ? `${d.eligibility.departments.length} selected` : 'All'], ['CGPA', d.eligibility?.minCgpa ? `${d.eligibility.cgpaOperator || '≥'} ${d.eligibility.minCgpa}` : '—'], ['10th', d.eligibility?.min10 && `≥ ${d.eligibility.min10}%`], ['12th', d.eligibility?.min12 && `≥ ${d.eligibility.min12}%`], ['Active backlogs', d.eligibility?.allowActiveBacklogs === false ? 'Not allowed' : `Up to ${d.eligibility?.maxActiveBacklogs ?? 'any'}`], ['Already placed', d.eligibility?.alreadyPlacedAllowed === false ? 'Not allowed' : 'Allowed'], ['Logic', d.eligibility?.logic], ['List generated', fmtDateTime(d.eligibilityGeneratedAt)], ['Remarks', d.eligibility?.remarks]]} /> },
    { key: 'eligible', label: 'Eligible students', children: <EligiblePanel driveId={id} readOnly={!tpo} /> },
    { key: 'registrations', label: 'Registrations', children: <RegistrationsPanel driveId={id} readOnly={!tpo} /> },
    { key: 'rooms', label: 'Room allocation', children: <RoomsPanel driveId={id} readOnly={!tpo} /> },
    { key: 'attendance', label: 'Attendance', children: <AttendancePanel driveId={id} readOnly={!tpo} /> },
    { key: 'rounds', label: 'Rounds', children: <RoundsPanel driveId={id} readOnly={!tpo} onChange={reload} /> },
    { key: 'results', label: 'Results', children: <ResultsPanel driveId={id} readOnly={!tpo} onChange={reload} /> },
    tpo && { key: 'shortlists', label: 'Shortlists', children: <ShortlistPanel driveId={id} /> },
    { key: 'selection', label: 'Final selection', children: <SelectionPanel driveId={id} readOnly={!tpo} /> },
    { key: 'offers', label: 'Offers', children: <DriveOffersPanel driveId={id} readOnly={!tpo} /> },
    { key: 'notifications', label: 'Notifications', children: <DriveNotificationsPanel driveId={id} /> },
    { key: 'reports', label: 'Reports', children: <DriveReports driveId={id} /> },
    tpo && { key: 'activity', label: 'Activity history', children: <ActivityPanel entityId={id} /> },
  ].filter(Boolean);

  const actions = tpo ? statusActions(d) : [];
  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Placement Drives', to: `/${portal}/drives` }, { label: d.code }]}
        title={<Space><CompanyAvatar name={d.company?.name} logo={d.company?.logo} size={44} /><span>{d.company?.name} – {d.jobRole}</span><StatusTag value={d.status} /></Space>}
        subtitle={`${d.code} · ${d.name} · ${lpa(d.package?.annualCtc)} · Drive on ${fmtDate(d.schedule?.driveDate)}`}
        extra={tpo && <>
          {can('drives', 'edit') && !['Completed', 'Cancelled'].includes(d.status) && <Button icon={<EditOutlined />} onClick={() => nav(`/tpo/drives/${id}/edit`)}>Edit drive</Button>}
          {can('drives', 'publish') && actions.length > 0 && (
            <Dropdown.Button type="primary" icon={<DownOutlined />} onClick={() => driveAction(id, actions[0], reload)} menu={{ items: actions.slice(1).map((a) => ({ key: a, label: ACTION_LABEL[a], danger: a === 'cancel' })), onClick: ({ key }) => driveAction(id, key, reload) }}>
              {ACTION_LABEL[actions[0]]}
            </Dropdown.Button>
          )}
        </>}
      />
      {tpo && sum && (
        <Card size="small" style={{ marginBottom: 16 }}>
          <div className="step-chips">
            {sum.steps.map((s, i) => (
              <span key={s.key} className={`step-chip ${s.done ? 'done' : s === nextStep ? 'next' : ''}`}>
                {s.done ? <CheckCircleOutlined /> : <span className="step-num">{i + 1}</span>} {s.label}
              </span>
            ))}
          </div>
          {nextStep && <div style={{ marginTop: 12 }}><Typography.Text type="secondary">Next action: </Typography.Text><Button size="small" type="link" onClick={() => setTab(nextStep.key.startsWith('round-') ? 'results' : (goto[nextStep.key] || 'overview'))}>{nextStep.label} →</Button></div>}
        </Card>
      )}
      <KpiGrid>
        <Kpi title="Eligible" value={counts.eligible} onClick={() => setTab('eligible')} />
        <Kpi title="Registered" value={counts.registered} onClick={() => setTab('registrations')} />
        <Kpi title="Appeared" value={counts.appeared} onClick={() => setTab('attendance')} />
        {tpo && <Kpi title="Shortlisted" value={counts.shortlisted} onClick={() => setTab('shortlists')} />}
        <Kpi title="Final Selected" value={counts.finalSelected ?? counts.selected} onClick={() => setTab('selection')} />
        <Kpi title="Offers" value={counts.offers} onClick={() => setTab('offers')} />
      </KpiGrid>
      <Card size="small" style={{ marginTop: 16 }}>
        <Tabs activeKey={tab} onChange={setTab} items={tabs} destroyInactiveTabPane />
      </Card>
    </>
  );
}

function DriveReports({ driveId }) {
  const [rows, setRows] = useState({});
  useEffect(() => {
    Promise.all(['round-conversion', 'department-wise', 'registration'].map((k) => api.get(`/analytics/reports/${k}`, { params: { drive: driveId } }).then((r) => [k, r.data]))).then((x) => setRows(Object.fromEntries(x))).catch(showError);
  }, [driveId]);
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {Object.values(rows).map((r) => (
        <Card key={r.key} size="small" title={r.title}>
          <Table size="small" rowKey={(x, i) => i} dataSource={r.rows} columns={r.columns.map((c) => ({ title: c.title, dataIndex: c.key.split('.') }))} pagination={{ pageSize: 10, hideOnSinglePage: true }} scroll={{ x: 'max-content' }} />
        </Card>
      ))}
    </Space>
  );
}

export { statusActions, ACTION_LABEL };
