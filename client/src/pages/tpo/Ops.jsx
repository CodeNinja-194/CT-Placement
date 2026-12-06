import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Button, Space, Card, Table, Select, Modal, Form, Input, InputNumber, message, Alert, Tag, Segmented, Row, Col, Statistic, Typography,
  DatePicker, TimePicker, Popconfirm, Tooltip, Empty, Drawer, Badge, Upload, Radio, Divider,
} from 'antd';
import {
  ThunderboltOutlined, UserAddOutlined, CheckOutlined, CloseOutlined, LockOutlined, UnlockOutlined, SendOutlined, QrcodeOutlined,
  UploadOutlined, DownloadOutlined, SaveOutlined, TeamOutlined, ReloadOutlined, SwapOutlined, CameraOutlined, PlayCircleOutlined, GiftOutlined, EditOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import DataTable, { col } from '../../components/DataTable';
import ResourceDrawer from '../../components/ResourceDrawer';
import ImportWizard from '../../components/ImportWizard';
import { StatusTag, LookupSelect, studentLabel, DrivePicker, PageHeader, Kpi, KpiGrid } from '../../components/ui';
import { api, R, showError, errMsg, download } from '../../api';
import { OPTIONS, opts, fmtDate, fmtDateTime, lpa, studentName } from '../../utils';
import { useAuth } from '../../auth';
import { OffersTable } from './Offers';

// ---------- helpers ----------
function useRounds(driveId, k) {
  const [rounds, setRounds] = useState([]);
  useEffect(() => { if (driveId) R.all('rounds', { drive: driveId }, 'number').then(setRounds).catch(showError); }, [driveId, k]);
  return rounds;
}

function RoundSelect({ rounds, value, onChange, allowDriveDay }) {
  const options = [...(allowDriveDay ? [{ label: 'Drive day (reporting)', value: '' }] : []), ...rounds.map((r) => ({ label: `Round ${r.number}: ${r.name}${r.resultsPublished ? ' ✓' : ''}`, value: r._id }))];
  return <Select value={value ?? (allowDriveDay ? '' : undefined)} onChange={onChange} options={options} style={{ minWidth: 280 }} placeholder="Choose a round" />;
}

function csv(name, header, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob(['﻿' + [header.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.csv`; a.click();
}

/** Wraps a drive-scoped panel as a standalone page with a drive picker (?drive=) */
export function DriveScopedPage({ title, subtitle, Panel, filter, extraParam }) {
  const [sp, setSp] = useSearchParams();
  const driveId = sp.get('drive');
  useEffect(() => {
    if (driveId) return;
    // Open on the drive that is happening now, else the most recent one
    (async () => {
      const pick = async (status) => (await R.list('drives', { pageSize: 1, sort: '-schedule.driveDate', f: { status } })).items[0];
      const d = (await pick(['Ongoing', 'Registration Closed', 'Scheduled'])) || (await pick(['Registration Open', 'Published', 'Completed']));
      if (d) setSp({ drive: d._id }, { replace: true });
    })().catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} extra={<DrivePicker value={driveId} onChange={(v) => setSp({ drive: v })} />} />
      {driveId ? <Panel driveId={driveId} initialRound={sp.get('round') || undefined} {...(extraParam || {})} /> : <Card><Empty description="Choose a drive to begin" /></Card>}
    </>
  );
}

// ================= Page 16: Eligible students =================
export function EligiblePanel({ driveId, readOnly }) {
  const { can } = useAuth();
  const [k, setK] = useState(0);
  const [override, setOverride] = useState(null);
  const [summary, setSummary] = useState(null);
  const [regs, setRegs] = useState({});
  const ro = readOnly || !can('eligibility', 'edit');
  const load = () => setK((x) => x + 1);
  useEffect(() => {
    (async () => {
      const [el, rg] = await Promise.all([R.all('eligible-students', { drive: driveId }), R.all('registrations', { drive: driveId })]);
      const regMap = Object.fromEntries(rg.map((r) => [r.student?._id, r.status]));
      setRegs(regMap);
      const byDept = {};
      el.filter((e) => e.eligible).forEach((e) => { const d = e.student?.department?.code || '—'; byDept[d] = (byDept[d] || 0) + 1; });
      const eligibleIds = el.filter((e) => e.eligible).map((e) => e.student?._id);
      setSummary({ total: eligibleIds.length, registered: eligibleIds.filter((i) => regMap[i] && regMap[i] !== 'Withdrawn').length, overrides: el.filter((e) => e.overridden).length, byDept });
    })().catch(showError);
  }, [driveId, k]);
  const generate = async () => {
    try { const r = await api.post(`/tpo/drives/${driveId}/eligibility/generate`); message.success(`${r.data.eligibleCount} students eligible (overrides kept: ${r.data.overrides})`); load(); } catch (e) { showError(e); }
  };
  const register = async (ids) => {
    try { const r = await api.post(`/tpo/drives/${driveId}/registrations`, { students: ids, force: true }); message.success(`${r.data.ok} registered${r.data.failed.length ? `, ${r.data.failed.length} skipped (${r.data.failed[0].reason})` : ''}`); load(); } catch (e) { showError(e); }
  };
  return (
    <>
      {summary && (
        <KpiGrid>
          <Kpi title="Total eligible" value={summary.total} /><Kpi title="Registered" value={summary.registered} color="#2f9e44" /><Kpi title="Not registered" value={summary.total - summary.registered} color="#e8590c" />
          <Kpi title="Eligibility overrides" value={summary.overrides} /><Kpi title="By department" value={Object.entries(summary.byDept).map(([d, n]) => `${d} ${n}`).join(' · ') || '—'} />
        </KpiGrid>
      )}
      <div style={{ height: 12 }} />
      <DataTable
        resource="eligible-students" fixed={{ drive: driveId }} refreshKey={k} exportTitle="Eligible students" storageKey="eligible"
        columns={[
          col('Student ID', 'student.studentId'), col('Roll No.', 'student.rollNumber'), col('Name', 'student.firstName', { render: (_, r) => studentName(r.student), exportKey: 'student.name' }),
          col('Department', 'student.department.code'), col('Program', 'student.program.name'), col('Batch', 'student.batch.name'), col('Section', 'student.section'),
          col('CGPA', 'student.cgpa'), col('10th %', 'student.tenth.percentage'), col('12th %', 'student.twelfth.percentage'), col('Backlogs', 'student.activeBacklogs'),
          col('Mobile', 'student.mobile'), col('Email', 'student.collegeEmail'),
          col('Eligibility', 'eligible', { render: (v, r) => <Space size={4}><StatusTag value={v ? 'Eligible' : 'Not Eligible'} />{r.overridden && <Tooltip title={`${r.override?.reason}`}><Tag color="purple">Override</Tag></Tooltip>}</Space> }),
          col('Registration', 'reg', { export: false, render: (_, r) => <StatusTag value={regs[r.student?._id] || 'Not Registered'} /> }),
          col('Remarks', 'override.remarks'),
        ]}
        filters={[{ name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }, { name: 'eligible', label: 'Eligible', type: 'boolean' }, { name: 'overridden', label: 'Override', type: 'boolean' }]}
        toolbar={!ro && <><Button icon={<UserAddOutlined />} onClick={() => setOverride({})}>Add / override student</Button><Button type="primary" icon={<ReloadOutlined />} onClick={generate}>Generate / recalculate</Button></>}
        rowActions={!ro ? (r) => [
          { key: 'ov', label: 'Override eligibility', onClick: () => setOverride({ student: r.student?._id, eligible: !r.eligible }) },
          r.eligible && !regs[r.student?._id] && { key: 'reg', label: 'Register student', onClick: () => register([r.student._id]) },
          { key: 'rm', label: 'Remove from list', danger: true, onClick: () => setOverride({ student: r.student?._id, eligible: false }) },
        ].filter(Boolean) : undefined}
        bulkActions={!ro ? (rows, done) => [{ label: 'Register selected', onClick: async () => { await register(rows.filter((r) => r.eligible).map((r) => r.student._id)); done(); } }] : undefined}
      />
      <OverrideModal driveId={driveId} value={override} onClose={() => setOverride(null)} onDone={load} />
    </>
  );
}

function OverrideModal({ driveId, value, onClose, onDone }) {
  const [form] = Form.useForm();
  const [check, setCheck] = useState(null);
  useEffect(() => { if (value) { form.resetFields(); form.setFieldsValue({ eligible: true, ...value }); setCheck(null); } }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const student = Form.useWatch('student', form);
  useEffect(() => { if (student) api.get(`/tpo/drives/${driveId}/eligibility/check/${student}`).then((r) => setCheck(r.data)).catch(() => {}); }, [student, driveId]);
  return (
    <Modal open={!!value} onCancel={onClose} title="Eligibility override" okText="Save override" onOk={async () => {
      const v = await form.validateFields();
      try { await api.post(`/tpo/drives/${driveId}/eligibility/override`, v); message.success('Override saved and recorded in the audit log'); onClose(); onDone(); } catch (e) { showError(e); }
    }}>
      <Form form={form} layout="vertical">
        <Form.Item name="student" label="Student" rules={[{ required: true }]}><LookupSelect resource="students" render={studentLabel} /></Form.Item>
        {check && <Alert style={{ marginBottom: 12 }} type={check.eligible ? 'success' : 'warning'} showIcon message={`Original eligibility: ${check.eligible ? 'Eligible' : 'Not eligible'}`} description={check.reasons?.join('; ')} />}
        <Form.Item name="eligible" label="Override status" rules={[{ required: true }]}><Radio.Group options={[{ label: 'Make eligible', value: true }, { label: 'Make not eligible', value: false }]} /></Form.Item>
        <Form.Item name="reason" label="Reason" rules={[{ required: true, message: 'A reason is required' }]}><Input.TextArea rows={2} placeholder="e.g. Approved by Principal — backlog cleared in revaluation" /></Form.Item>
        <Form.Item name="remarks" label="Remarks"><Input /></Form.Item>
      </Form>
    </Modal>
  );
}

// ================= Page 17: Registrations =================
export function RegistrationsPanel({ driveId, readOnly }) {
  const { can } = useAuth();
  const [k, setK] = useState(0);
  const [add, setAdd] = useState(false);
  const [imp, setImp] = useState(false);
  const ro = readOnly || !can('registration', 'edit');
  const reload = () => setK((x) => x + 1);
  const decide = async (id, decision, remarks) => { try { await api.post(`/tpo/registrations/${id}/decision`, { decision, remarks }); message.success('Updated'); reload(); } catch (e) { showError(e); } };
  return (
    <>
      <DataTable
        resource="registrations" fixed={{ drive: driveId }} refreshKey={k} exportTitle="Drive registrations" storageKey="regs"
        columns={[
          col('Registration ID', 'regId'), col('Student ID', 'student.studentId'), col('Roll No.', 'student.rollNumber'), col('Student', 'student.firstName', { render: (_, r) => studentName(r.student), exportKey: 'student.name' }),
          col('Department', 'student.department.code'), col('Batch', 'student.batch.name'), col('Registered on', 'createdAt', { render: fmtDateTime, sorter: true }),
          col('Resume', 'resume.name', { render: (v, r) => (r.resume?.file ? <a href={r.resume.file} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{v || 'Resume'}</a> : '—') }),
          col('Eligibility', 'eligible', { render: (v) => <StatusTag value={v ? 'Eligible' : 'Not Eligible'} /> }), col('Consent', 'consent', { render: (v) => (v ? 'Yes' : 'No') }),
          col('Status', 'status', { render: (v) => <StatusTag value={v} /> }), col('Approval', 'approvalStatus', { render: (v) => <StatusTag value={v} /> }), col('Source', 'source'), col('Remarks', 'remarks'),
        ]}
        filters={[{ name: 'status', label: 'Status', options: OPTIONS.regStatus }, { name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }, { name: 'source', label: 'Source', options: ['Student', 'TPO', 'Auto', 'Import'] }]}
        toolbar={!ro && <><Button icon={<UploadOutlined />} onClick={() => setImp(true)}>Import</Button><Button type="primary" icon={<UserAddOutlined />} onClick={() => setAdd(true)}>Register students</Button></>}
        rowActions={!ro ? (r) => [
          r.status === 'Pending Approval' && { key: 'a', label: 'Approve', icon: <CheckOutlined />, onClick: () => decide(r._id, 'Approve') },
          r.status === 'Pending Approval' && { key: 'r', label: 'Reject', icon: <CloseOutlined />, danger: true, onClick: () => decide(r._id, 'Reject') },
          r.status !== 'Withdrawn' && { key: 'w', label: 'Withdraw', danger: true, onClick: () => decide(r._id, 'Withdraw', 'Withdrawn by TPO') },
          { key: 'n', label: 'Send confirmation', icon: <SendOutlined />, onClick: async () => { try { await api.post('/tpo/notifications/send', { title: 'Registration confirmed', category: 'Registration Confirmation', drive: driveId, recipientGroup: 'Custom Student List', students: [r.student._id], channels: ['portal', 'email'], message: 'Hi {name}, your registration is confirmed.' }); message.success('Sent'); } catch (e) { showError(e); } } },
        ].filter(Boolean) : undefined}
        bulkActions={!ro ? (rows, done) => [
          { label: 'Approve selected', onClick: async () => { for (const r of rows) if (r.status === 'Pending Approval') await api.post(`/tpo/registrations/${r._id}/decision`, { decision: 'Approve' }); message.success('Approved'); done(); } },
          { label: 'Reject selected', danger: true, onClick: async () => { for (const r of rows) if (r.status === 'Pending Approval') await api.post(`/tpo/registrations/${r._id}/decision`, { decision: 'Reject' }); done(); } },
        ] : undefined}
      />
      <ManualRegister open={add} driveId={driveId} onClose={() => setAdd(false)} onDone={reload} />
      <BulkRegisterImport open={imp} driveId={driveId} onClose={() => setImp(false)} onDone={reload} />
    </>
  );
}

function ManualRegister({ open, driveId, onClose, onDone }) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  return (
    <Modal open={open} title="Register students" onCancel={() => { setResult(null); onClose(); }} okText="Register" confirmLoading={busy} onOk={async () => {
      const v = await form.validateFields();
      setBusy(true);
      try { const r = await api.post(`/tpo/drives/${driveId}/registrations`, v); setResult(r.data); message.success(`${r.data.ok} registered`); onDone(); form.resetFields(); } catch (e) { showError(e); }
      setBusy(false);
    }}>
      <Form form={form} layout="vertical" initialValues={{ consent: true, force: false }}>
        <Form.Item name="students" label="Students" rules={[{ required: true }]}><LookupSelect resource="students" render={studentLabel} mode="multiple" /></Form.Item>
        <Form.Item name="force" label="Register even if not eligible" valuePropName="checked" extra="Use only with approval. The registration is still marked as not eligible."><input type="checkbox" /></Form.Item>
        <Form.Item name="remarks" label="TPO remarks"><Input /></Form.Item>
      </Form>
      {result?.failed?.length > 0 && <Alert type="warning" showIcon message={`${result.failed.length} could not be registered`} description={result.failed.slice(0, 5).map((f) => f.reason).join('; ')} />}
    </Modal>
  );
}

function BulkRegisterImport({ open, driveId, onClose, onDone }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onCancel={onClose} title="Bulk register by roll number" okText="Register" confirmLoading={busy} onOk={async () => {
      const rolls = text.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      if (!rolls.length) return;
      setBusy(true);
      try {
        const students = await R.all('students', { rollNumber: rolls });
        const r = await api.post(`/tpo/drives/${driveId}/registrations`, { students: students.map((s) => s._id) });
        message.success(`${r.data.ok} registered · ${rolls.length - students.length} unknown roll numbers · ${r.data.failed.length} skipped`);
        onDone(); onClose(); setText('');
      } catch (e) { showError(e); }
      setBusy(false);
    }}>
      <Typography.Paragraph type="secondary">Paste roll numbers from Excel (one per line or comma-separated).</Typography.Paragraph>
      <Input.TextArea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'27CSE001\n27CSE002'} />
    </Modal>
  );
}

// ================= Page 19: Room allocation =================
export function RoomsPanel({ driveId, readOnly, initialRound }) {
  const { can } = useAuth();
  const rounds = useRounds(driveId);
  const [round, setRound] = useState(initialRound || '');
  const [data, setData] = useState(null);
  const [auto, setAuto] = useState(false);
  const [move, setMove] = useState(null);
  const ro = readOnly || !can('rooms', 'edit');
  const load = useCallback(() => api.get(`/tpo/drives/${driveId}/allocations`, { params: { round: round || undefined } }).then((r) => setData(r.data)).catch((e) => (readOnly ? setData({ allocations: [], unseated: [], poolSize: 0 }) : showError(e))), [driveId, round, readOnly]);
  useEffect(() => { if (!readOnly) load(); else setData({ allocations: [], unseated: [], poolSize: 0 }); }, [load, readOnly]);
  const allocs = data?.allocations || [];
  const locked = allocs.some((a) => a.locked);
  const published = allocs.some((a) => a.published);
  const state = async (body, msg) => { try { await api.post(`/tpo/drives/${driveId}/allocations/state`, { round: round || null, ...body }); message.success(msg); load(); } catch (e) { showError(e); } };
  if (readOnly) return <Alert type="info" showIcon message="Room allocation details are managed by the TPO Office. Students see their room and seat on their portal once published." />;
  const exportRooms = () => csv('room-list', ['Room', 'Building', 'Floor', 'Capacity', 'Assigned', 'Date', 'Start', 'End', 'Faculty', 'Invigilators'], allocs.map((a) => [a.room.roomNumber, a.room.building, a.room.floor, a.room.capacity, a.seats.length, fmtDate(a.date), a.startTime, a.endTime, a.facultyInCharge, (a.invigilators || []).join('; ')]));
  const exportSeats = () => csv('seating-list', ['Roll No.', 'Name', 'Department', 'Batch', 'Room', 'Seat'], allocs.flatMap((a) => a.seats.map((s) => [s.student?.rollNumber, studentName(s.student), s.student?.department?.code, s.student?.batch?.name, a.room.roomNumber, s.seatNumber])));
  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <RoundSelect rounds={rounds} value={round} onChange={setRound} allowDriveDay />
        {!ro && !locked && <Button type="primary" icon={<ThunderboltOutlined />} onClick={() => setAuto(true)}>{allocs.length ? 'Reallocate' : 'Allocate rooms'}</Button>}
        {!ro && allocs.length > 0 && (locked ? <Button icon={<UnlockOutlined />} onClick={() => state({ locked: false }, 'Allocation reopened')}>Reopen</Button> : <Button icon={<LockOutlined />} onClick={() => state({ locked: true }, 'Allocation locked')}>Lock</Button>)}
        {!ro && allocs.length > 0 && <Popconfirm title="Publish rooms and notify students with their room and seat?" onConfirm={() => state({ published: true, locked: true }, 'Published and students notified')}><Button icon={<SendOutlined />} type={published ? 'default' : 'primary'} ghost={!published}>{published ? 'Re-send to students' : 'Publish & notify'}</Button></Popconfirm>}
        {allocs.length > 0 && <><Button icon={<DownloadOutlined />} onClick={exportRooms}>Room list</Button><Button icon={<DownloadOutlined />} onClick={exportSeats}>Seating list</Button></>}
      </Space>
      {data && (
        <Row gutter={12} style={{ marginBottom: 12 }}>
          <Col><Statistic title="Students to seat" value={data.poolSize} /></Col>
          <Col><Statistic title="Seated" value={data.poolSize - data.unseated.length} valueStyle={{ color: '#2f9e44' }} /></Col>
          <Col><Statistic title="Not seated" value={data.unseated.length} valueStyle={{ color: data.unseated.length ? '#e8590c' : undefined }} /></Col>
          <Col><Statistic title="Rooms" value={allocs.length} /></Col>
          <Col><Space style={{ marginTop: 28 }}>{locked && <Tag icon={<LockOutlined />} color="gold">Locked</Tag>}{published && <Tag color="green">Published</Tag>}</Space></Col>
        </Row>
      )}
      {!allocs.length ? <Card><Empty description={data?.poolSize ? 'No rooms allocated yet. Click "Allocate rooms".' : 'No students to seat yet. Close registration (drive day) or publish the previous round first.'} /></Card> : (
        <Row gutter={[12, 12]}>
          {allocs.map((a) => (
            <Col xs={24} lg={12} key={a._id}>
              <Card size="small" title={<Space>{a.room.roomNumber} · {a.room.name}<Tag>{a.room.type}</Tag></Space>} extra={<Badge count={`${a.seats.length}/${a.room.type === 'Computer Lab' ? a.room.computerCount || a.room.capacity : a.room.capacity}`} color={a.seats.length >= a.room.capacity ? '#e8590c' : '#1a56db'} />}>
                <Typography.Text type="secondary">{a.room.building}, floor {a.room.floor} · {fmtDate(a.date)} {a.startTime}–{a.endTime}{a.facultyInCharge ? ` · In-charge: ${a.facultyInCharge}` : ''}</Typography.Text>
                <Table size="small" style={{ marginTop: 8 }} rowKey={(s) => s.student?._id} dataSource={a.seats} pagination={{ pageSize: 8, hideOnSinglePage: true, size: 'small' }}
                  columns={[{ title: 'Seat', dataIndex: 'seatNumber', width: 90 }, { title: 'Roll No.', dataIndex: ['student', 'rollNumber'] }, { title: 'Name', render: (_, s) => studentName(s.student) }, { title: 'Dept', dataIndex: ['student', 'department', 'code'] },
                    !ro && !locked && { title: '', width: 40, render: (_, s) => <Tooltip title="Move to another room"><Button size="small" type="text" icon={<SwapOutlined />} onClick={() => setMove({ from: a._id, student: s.student?._id, name: studentName(s.student) })} /></Tooltip> }].filter(Boolean)} />
              </Card>
            </Col>
          ))}
        </Row>
      )}
      <AutoAllocate open={auto} onClose={() => setAuto(false)} driveId={driveId} round={round} rounds={rounds} onDone={load} poolSize={data?.poolSize} />
      <Modal open={!!move} title={`Move ${move?.name}`} onCancel={() => setMove(null)} footer={null}>
        <Space direction="vertical" style={{ width: '100%' }}>
          {allocs.filter((a) => a._id !== move?.from).map((a) => (
            <Button key={a._id} block onClick={async () => { try { await api.post(`/tpo/allocations/${move.from}/move`, { student: move.student, toAllocationId: a._id }); message.success('Moved'); setMove(null); load(); } catch (e) { showError(e); } }}>
              {a.room.roomNumber} – {a.seats.length}/{a.room.capacity} seated
            </Button>
          ))}
        </Space>
      </Modal>
    </>
  );
}

function AutoAllocate({ open, onClose, driveId, round, rounds, onDone, poolSize }) {
  const [form] = Form.useForm();
  const [rooms, setRooms] = useState([]);
  const [busy, setBusy] = useState(false);
  const date = Form.useWatch('date', form); const st = Form.useWatch('startTime', form); const et = Form.useWatch('endTime', form); const chosen = Form.useWatch('rooms', form) || [];
  useEffect(() => {
    if (!open) return;
    (async () => {
      const r = round ? rounds.find((x) => x._id === round) : null;
      const d = await R.get('drives', driveId);
      form.setFieldsValue({ mode: 'Roll Number-wise', date: dayjs(r?.date || d.schedule?.driveDate), startTime: dayjs(r?.startTime || d.schedule?.startTime || d.schedule?.reportingTime || '09:30', 'HH:mm'), endTime: dayjs(r?.endTime || d.schedule?.endTime || '12:00', 'HH:mm') });
    })();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || !date) return;
    api.get('/tpo/rooms/availability', { params: { date: date.toISOString(), startTime: st?.format('HH:mm'), endTime: et?.format('HH:mm') } }).then((r) => setRooms(r.data)).catch(showError);
  }, [open, date, st, et]);
  const cap = rooms.filter((r) => chosen.includes(r._id)).reduce((s, r) => s + (r.type === 'Computer Lab' ? r.computerCount || r.capacity : r.capacity), 0);
  return (
    <Modal open={open} onCancel={onClose} title="Allocate rooms" width={720} okText="Allocate" confirmLoading={busy} onOk={async () => {
      const v = await form.validateFields();
      setBusy(true);
      try {
        await api.post(`/tpo/drives/${driveId}/allocations/auto`, { round: round || null, rooms: v.rooms, mode: v.mode, date: v.date.toISOString(), startTime: v.startTime.format('HH:mm'), endTime: v.endTime.format('HH:mm'), facultyInCharge: v.facultyInCharge, invigilators: v.invigilators });
        message.success('Rooms allocated. Review, then lock and publish.'); onClose(); onDone();
      } catch (e) { Modal.error({ title: 'Could not allocate', content: errMsg(e) }); }
      setBusy(false);
    }}>
      <Form form={form} layout="vertical">
        <Row gutter={12}>
          <Col span={8}><Form.Item name="date" label="Date" rules={[{ required: true }]}><DatePicker format="DD MMM YYYY" style={{ width: '100%' }} /></Form.Item></Col>
          <Col span={8}><Form.Item name="startTime" label="Start" rules={[{ required: true }]}><TimePicker format="HH:mm" minuteStep={5} style={{ width: '100%' }} /></Form.Item></Col>
          <Col span={8}><Form.Item name="endTime" label="End" rules={[{ required: true }]}><TimePicker format="HH:mm" minuteStep={5} style={{ width: '100%' }} /></Form.Item></Col>
        </Row>
        <Form.Item name="mode" label="Allocation mode"><Select options={opts(OPTIONS.allocationMode)} /></Form.Item>
        <Form.Item name="rooms" label="Rooms" rules={[{ required: true, message: 'Choose rooms' }]} extra={<span>Seats chosen: <b style={{ color: cap >= (poolSize || 0) ? '#2f9e44' : '#e03131' }}>{cap}</b> for <b>{poolSize || 0}</b> students</span>}>
          <Select mode="multiple" placeholder="Choose free rooms" options={rooms.map((r) => ({ value: r._id, disabled: r.conflicts.length > 0, label: `${r.roomNumber} · ${r.name || r.type} · ${r.type === 'Computer Lab' ? r.computerCount || r.capacity : r.capacity} seats${r.conflicts.length ? ` — booked (${r.conflicts.join(', ')})` : ''}` }))} />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}><Form.Item name="facultyInCharge" label="Faculty in-charge"><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="invigilators" label="Invigilators"><Select mode="tags" tokenSeparators={[',']} /></Form.Item></Col>
        </Row>
      </Form>
    </Modal>
  );
}

// ================= Pages 20 & 22: Attendance (drive day + per round) =================
export function AttendancePanel({ driveId, readOnly, initialRound, roundOnly }) {
  const { can } = useAuth();
  const rounds = useRounds(driveId);
  const [round, setRound] = useState(initialRound || (roundOnly ? undefined : ''));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [changes, setChanges] = useState({});
  const [filter, setFilter] = useState('All');
  const [qr, setQr] = useState(false);
  const [imp, setImp] = useState(false);
  const ro = readOnly || !can('attendance', 'edit');
  useEffect(() => { if (roundOnly && !round && rounds.length) setRound((rounds.find((r) => !r.resultsPublished) || rounds[0])._id); }, [rounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    if (round === undefined || readOnly) return;
    setLoading(true);
    try { setRows((await api.get(`/tpo/drives/${driveId}/attendance`, { params: { round: round || undefined } })).data); setChanges({}); } catch (e) { showError(e); }
    setLoading(false);
  }, [driveId, round, readOnly]);
  useEffect(() => { load(); }, [load]);
  const [adminRows, setAdminRows] = useState([]);
  useEffect(() => { if (readOnly) R.all('attendance', { drive: driveId, ...(round ? { round } : {}) }).then(setAdminRows).catch(showError); }, [readOnly, driveId, round]);
  if (readOnly) {
    return (
      <>
        <RoundSelect rounds={rounds} value={round} onChange={setRound} allowDriveDay />
        <Table style={{ marginTop: 12 }} size="small" rowKey="_id" dataSource={adminRows.filter((a) => String(a.round?._id || '') === String(round || ''))} columns={[{ title: 'Roll No.', dataIndex: ['student', 'rollNumber'] }, { title: 'Student', render: (_, r) => studentName(r.student) }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Check-in', dataIndex: 'checkInTime', render: fmtDateTime }]} />
      </>
    );
  }
  const locked = rows.some((r) => r.locked);
  const statusOf = (r) => changes[r.student._id] ?? r.status;
  const counts = OPTIONS.attendance.reduce((m, s) => ({ ...m, [s]: rows.filter((r) => statusOf(r) === s).length }), {});
  const shown = filter === 'All' ? rows : rows.filter((r) => statusOf(r) === filter);
  const save = async (all) => {
    const list = all ? all : Object.entries(changes).map(([student, status]) => ({ student, status }));
    if (!list.length) return message.info('No changes to save');
    try { await api.post(`/tpo/drives/${driveId}/attendance`, { round: round || null, rows: list, method: all ? 'Bulk' : 'Manual' }); message.success(`Saved ${list.length}`); load(); } catch (e) { showError(e); }
  };
  const present = counts.Present + counts.Late;
  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <RoundSelect rounds={rounds} value={round} onChange={setRound} allowDriveDay={!roundOnly} />
        {!ro && !locked && <><Button icon={<QrcodeOutlined />} onClick={() => setQr(true)}>QR / roll no. check-in</Button>
          <Button onClick={() => save(rows.map((r) => ({ student: r.student._id, status: 'Present' })))}>Mark all present</Button>
          <Popconfirm title="Mark everyone not yet verified as absent?" onConfirm={() => save(rows.filter((r) => statusOf(r) === 'Not Verified').map((r) => ({ student: r.student._id, status: 'Absent' })))}><Button>Unmarked → absent</Button></Popconfirm>
          <Button icon={<UploadOutlined />} onClick={() => setImp(true)}>Import</Button>
          <Button type="primary" icon={<SaveOutlined />} disabled={!Object.keys(changes).length} onClick={() => save()}>Save {Object.keys(changes).length || ''} changes</Button></>}
        {!ro && rows.length > 0 && (locked
          ? <Popconfirm title="Reopen attendance for corrections?" onConfirm={async () => { await api.post(`/tpo/drives/${driveId}/attendance/lock`, { round: round || null, locked: false }); load(); }}><Button icon={<UnlockOutlined />}>Reopen</Button></Popconfirm>
          : <Popconfirm title="Lock attendance? It cannot be edited until reopened." onConfirm={async () => { await save(); await api.post(`/tpo/drives/${driveId}/attendance/lock`, { round: round || null }); message.success('Locked'); load(); }}><Button icon={<LockOutlined />}>Lock</Button></Popconfirm>)}
        <Button icon={<DownloadOutlined />} onClick={() => csv('attendance', ['Roll No.', 'Name', 'Department', 'Room', 'Seat', 'Status', 'Check-in', 'Marked by'], rows.map((r) => [r.student.rollNumber, r.student.name, r.student.department?.code, r.room, r.seat, statusOf(r), fmtDateTime(r.checkInTime), r.markedBy]))}>Export</Button>
        {locked && <Tag icon={<LockOutlined />} color="gold">Locked</Tag>}
      </Space>
      <Row gutter={12} style={{ marginBottom: 12 }}>
        {[['Registered', rows.length], ['Present', counts.Present, '#2f9e44'], ['Absent', counts.Absent, '#e03131'], ['Late', counts.Late, '#e8590c'], ['Excused', counts.Excused], ['Not verified', counts['Not Verified']], ['Attendance %', rows.length ? Math.round((present / rows.length) * 100) : 0]].map(([t, v, c]) => <Col key={t}><Statistic title={t} value={v} valueStyle={{ color: c }} suffix={t === 'Attendance %' ? '%' : undefined} /></Col>)}
      </Row>
      <Segmented value={filter} onChange={setFilter} options={['All', ...OPTIONS.attendance]} style={{ marginBottom: 8 }} />
      <Table
        size="small" rowKey={(r) => r.student._id} loading={loading} dataSource={shown} pagination={{ pageSize: 50, showSizeChanger: true }} scroll={{ x: 'max-content' }}
        locale={{ emptyText: round ? 'No candidates in this round yet. Publish the previous round first.' : 'No registered students yet.' }}
        columns={[
          { title: 'Roll No.', dataIndex: ['student', 'rollNumber'], fixed: 'left' }, { title: 'Student', render: (_, r) => r.student.name },
          { title: 'Department', dataIndex: ['student', 'department', 'code'] }, { title: 'Room', dataIndex: 'room' }, { title: 'Seat', dataIndex: 'seat' },
          { title: 'Attendance', width: 360, render: (_, r) => (ro || locked ? <StatusTag value={statusOf(r)} /> : (
            <Segmented size="small" value={statusOf(r)} onChange={(v) => setChanges((c) => ({ ...c, [r.student._id]: v }))} options={['Present', 'Absent', 'Late', 'Excused'].map((s) => ({ label: s, value: s }))} />
          )) },
          { title: 'Check-in', dataIndex: 'checkInTime', render: (v) => (v ? dayjs(v).format('HH:mm') : '—') }, { title: 'Method', dataIndex: 'method' }, { title: 'Marked by', dataIndex: 'markedBy' },
        ]}
        rowClassName={(r) => (changes[r.student._id] ? 'row-changed' : '')}
      />
      <QrCheckIn open={qr} onClose={() => { setQr(false); load(); }} driveId={driveId} round={round} />
      <ImportWizard open={imp} onClose={() => setImp(false)} title="Import attendance (columns: Roll Number, Status, Remarks)" endpoint={`/tpo/drives/${driveId}/attendance/import`} extra={{ round }} onDone={load} />
      {!round && <CorrectionsList driveId={driveId} onChange={load} />}
    </>
  );
}

function QrCheckIn({ open, onClose, driveId, round }) {
  const [code, setCode] = useState('');
  const [log, setLog] = useState([]);
  const [camera, setCamera] = useState(false);
  const scanner = useRef(null);
  const lastCode = useRef({ code: '', t: 0 });
  const submit = async (c) => {
    const value = (c ?? code).trim();
    if (!value) return;
    if (lastCode.current.code === value && Date.now() - lastCode.current.t < 4000) return;
    lastCode.current = { code: value, t: Date.now() };
    try {
      const r = await api.post(`/tpo/drives/${driveId}/attendance/qr`, { round: round || null, code: value });
      setLog((l) => [{ ok: true, text: `${r.data.student.rollNumber} · ${r.data.student.name} — ${r.data.status}`, t: new Date() }, ...l].slice(0, 20));
    } catch (e) { setLog((l) => [{ ok: false, text: `${value}: ${errMsg(e)}`, t: new Date() }, ...l].slice(0, 20)); }
    setCode('');
  };
  useEffect(() => {
    if (!open || !camera) return undefined;
    let s;
    import('html5-qrcode').then(({ Html5Qrcode }) => {
      s = new Html5Qrcode('qr-reader');
      scanner.current = s;
      s.start({ facingMode: 'environment' }, { fps: 10, qrbox: 220 }, (text) => submit(text)).catch((e) => { message.error(`Camera: ${e}`); setCamera(false); });
    });
    return () => { s?.stop().catch(() => {}); };
  }, [open, camera]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} onCancel={() => { setCamera(false); onClose(); }} footer={null} title="Check-in" width={560} destroyOnClose>
      <Typography.Paragraph type="secondary">Scan the QR on the student's portal, or type / scan the roll number. Arrivals more than 15 minutes after start are marked Late.</Typography.Paragraph>
      <Space.Compact style={{ width: '100%' }}>
        <Input autoFocus size="large" value={code} onChange={(e) => setCode(e.target.value)} onPressEnter={() => submit()} placeholder="Roll number or QR code" />
        <Button size="large" type="primary" onClick={() => submit()}>Check in</Button>
      </Space.Compact>
      <Button icon={<CameraOutlined />} style={{ marginTop: 12 }} onClick={() => setCamera((c) => !c)}>{camera ? 'Stop camera' : 'Use camera'}</Button>
      {camera && <div id="qr-reader" style={{ width: '100%', marginTop: 12 }} />}
      <Divider plain>Recent</Divider>
      {log.map((l, i) => <Alert key={i} type={l.ok ? 'success' : 'error'} message={l.text} style={{ marginBottom: 4 }} showIcon />)}
    </Modal>
  );
}

function CorrectionsList({ driveId, onChange }) {
  const [k, setK] = useState(0);
  const review = (id, decision) => {
    let remarks = '';
    Modal.confirm({ title: `${decision} this correction?`, content: <Input placeholder="Remarks (optional)" onChange={(e) => { remarks = e.target.value; }} />, onOk: async () => { try { await api.post(`/tpo/corrections/${id}/review`, { decision, remarks }); message.success('Done'); setK((x) => x + 1); onChange(); } catch (e) { showError(e); } } });
  };
  return (
    <div style={{ marginTop: 24 }}>
      <Typography.Title level={5}>Attendance correction requests</Typography.Title>
      <DataTable resource="corrections" fixed={{ drive: driveId }} refreshKey={k} noExport storageKey="corr"
        columns={[col('Student', 'student.rollNumber', { render: (_, r) => `${r.student?.rollNumber} · ${studentName(r.student)}` }), col('Round', 'round.name', { render: (v) => v || 'Drive day' }), col('Current', 'currentStatus', { render: (v) => <StatusTag value={v} /> }), col('Requested', 'requestedStatus', { render: (v) => <StatusTag value={v} /> }), col('Reason', 'reason'), col('Document', 'document', { render: (v) => v && <a href={v} target="_blank" rel="noreferrer">View</a> }), col('Requested on', 'createdAt', { render: fmtDate }), col('Status', 'status', { render: (v) => <StatusTag value={v} /> })]}
        rowActions={(r) => (r.status === 'Pending' ? [{ key: 'a', label: 'Approve', icon: <CheckOutlined />, onClick: () => review(r._id, 'Approve') }, { key: 'r', label: 'Reject', danger: true, icon: <CloseOutlined />, onClick: () => review(r._id, 'Reject') }] : [])}
      />
    </div>
  );
}

// ================= Page 21: Rounds =================
const roundSchema = { fields: [
  { name: 'number', label: 'Round Number', type: 'number', readOnly: true }, { name: 'name', label: 'Round Name', required: true }, { name: 'type', label: 'Round Type', type: 'select', options: OPTIONS.roundType, required: true },
  { name: 'description', label: 'Round Description', type: 'textarea', rows: 2 },
  { name: 'date', label: 'Date', type: 'date' }, { name: 'startTime', label: 'Start Time', type: 'time' }, { name: 'endTime', label: 'End Time', type: 'time' }, { name: 'durationMins', label: 'Duration (mins)', type: 'number' },
  { name: 'mode', label: 'Physical / Online', type: 'select', options: ['Physical', 'Online'] }, { name: 'venue', label: 'Venue' }, { name: 'meetingLink', label: 'Meeting Link', type: 'url' },
  { name: 'evaluator', label: 'Evaluator' }, { name: 'companyEvaluator', label: 'Company Evaluator' },
  { name: 'resultType', label: 'Result Type', type: 'select', options: OPTIONS.resultType }, { name: 'maxScore', label: 'Maximum Score', type: 'number', min: 1 }, { name: 'cutoffScore', label: 'Cutoff Score', type: 'number', min: 0 },
  { name: 'resultEntryMode', label: 'Result Entry Mode', type: 'select', options: ['Manual', 'Excel'] }, { name: 'shortlistMethod', label: 'Shortlisting', type: 'select', options: ['Auto', 'Manual'] }, { name: 'isFinal', label: 'Is Final Round', type: 'toggle' },
  { name: 'status', label: 'Round Status', type: 'select', options: ['Scheduled', 'Ongoing', 'Completed', 'Results Published', 'Cancelled'] },
  { name: 'instructions', label: 'Student Instructions', type: 'textarea', rows: 2 },
] };

export function RoundsPanel({ driveId, readOnly, onChange }) {
  const { can } = useAuth();
  const nav = useNavigate();
  const [k, setK] = useState(0);
  const rounds = useRounds(driveId, k);
  const [edit, setEdit] = useState(null);
  const [counts, setCounts] = useState({});
  const ro = readOnly || !can('rounds', 'edit');
  const reload = () => { setK((x) => x + 1); onChange?.(); };
  useEffect(() => {
    if (!rounds.length) return;
    R.all('results', { drive: driveId }).then((res) => {
      const m = {};
      for (const r of res) { const id = r.round?._id || r.round; m[id] = m[id] || { appeared: 0, qualified: 0, rejected: 0 }; if (['Qualified', 'Not Qualified', 'On Hold'].includes(r.result)) m[id].appeared++; if (r.result === 'Qualified') m[id].qualified++; if (['Not Qualified', 'Absent'].includes(r.result)) m[id].rejected++; }
      setCounts(m);
    }).catch(() => {});
  }, [rounds, driveId]);
  const act = async (url, body, msg) => { try { await api.post(url, body); message.success(msg); reload(); } catch (e) { showError(e); } };
  return (
    <>
      {!ro && <Space style={{ marginBottom: 12 }}><Button type="primary" icon={<EditOutlined />} onClick={() => nav(`/tpo/drives/${driveId}/edit`)}>Add / reorder rounds (drive wizard step 7)</Button></Space>}
      <Table
        size="small" rowKey="_id" dataSource={rounds} pagination={false} scroll={{ x: 'max-content' }}
        columns={[
          { title: '#', dataIndex: 'number', width: 40 }, { title: 'Code', dataIndex: 'code' }, { title: 'Round', dataIndex: 'name', render: (v, r) => <Space>{v}{r.isFinal && <Tag color="green">Final</Tag>}</Space> }, { title: 'Type', dataIndex: 'type' },
          { title: 'Date', dataIndex: 'date', render: fmtDate }, { title: 'Time', render: (_, r) => [r.startTime, r.endTime].filter(Boolean).join('–') }, { title: 'Mode', dataIndex: 'mode' }, { title: 'Venue', render: (_, r) => r.venue || r.meetingLink },
          { title: 'Candidates', render: (_, r) => r.candidates?.length || 0 }, { title: 'Appeared', render: (_, r) => counts[r._id]?.appeared ?? '—' }, { title: 'Qualified', render: (_, r) => counts[r._id]?.qualified ?? '—' }, { title: 'Rejected', render: (_, r) => counts[r._id]?.rejected ?? '—' },
          { title: 'Cutoff', render: (_, r) => (r.cutoffScore != null ? `${r.cutoffScore}/${r.maxScore}` : '—') }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
          !ro && { title: 'Actions', fixed: 'right', render: (_, r) => (
            <Space size={4} wrap>
              <Button size="small" onClick={() => setEdit(r)}>Edit</Button>
              <Button size="small" icon={<TeamOutlined />} onClick={() => act(`/tpo/rounds/${r._id}/assign-candidates`, {}, 'Candidates refreshed')}>Assign candidates</Button>
              {r.status === 'Scheduled' && <Button size="small" icon={<PlayCircleOutlined />} onClick={() => act(`/tpo/rounds/${r._id}/status`, { status: 'Ongoing' }, 'Round started')}>Start</Button>}
              <Button size="small" type="primary" ghost onClick={() => nav(`/tpo/results?drive=${driveId}&round=${r._id}`)}>Results</Button>
              <Button size="small" onClick={() => nav(`/tpo/rooms/allocation?drive=${driveId}&round=${r._id}`)}>Rooms</Button>
            </Space>
          ) },
        ].filter(Boolean)}
      />
      <ResourceDrawer open={!!edit} onClose={() => setEdit(null)} resource="rounds" schema={roundSchema} record={edit} onSaved={reload} title={`Edit round ${edit?.number}`} width={760} />
    </>
  );
}

// ================= Page 23: Result entry =================
export function ResultsPanel({ driveId, readOnly, initialRound, onChange }) {
  const { can } = useAuth();
  const [k, setK] = useState(0);
  const rounds = useRounds(driveId, k);
  const [round, setRound] = useState(initialRound);
  const [grid, setGrid] = useState(null);
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const [imp, setImp] = useState(false);
  const ro = readOnly || !can('results', 'edit');
  useEffect(() => { if (!round && rounds.length) setRound((rounds.find((r) => !r.resultsPublished && r.candidates?.length) || rounds.find((r) => !r.resultsPublished) || rounds[0])._id); }, [rounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    if (!round) return;
    if (readOnly) {
      const res = await R.all('results', { round });
      setGrid({ round: rounds.find((r) => r._id === round), rows: res.map((x) => ({ student: x.student, attendance: x.attendance, result: x })) });
      return;
    }
    try { setGrid((await api.get(`/tpo/rounds/${round}/results`)).data); setEdits({}); } catch (e) { showError(e); }
  }, [round, readOnly, rounds]);
  useEffect(() => { load(); }, [load, k]);
  if (!rounds.length) return <Empty description="No rounds configured for this drive." />;
  const rd = grid?.round;
  const locked = rd?.resultsLocked;
  const valueOf = (r, key) => (edits[r.student._id]?.[key] !== undefined ? edits[r.student._id][key] : r.result?.[key]);
  const setVal = (r, key, v) => setEdits((e) => ({ ...e, [r.student._id]: { ...e[r.student._id], [key]: v, ...(key === 'result' ? { manual: true } : key === 'score' ? { manual: false } : {}) } }));
  const autoRes = (r) => {
    if (r.attendance === 'Absent') return 'Absent';
    const edit = edits[r.student._id] || {};
    const manual = edit.manual ?? r.result?.manualResult;
    if (manual) return edit.result || r.result?.result || 'Pending';
    const s = valueOf(r, 'score');
    if (s != null && s !== '' && rd?.cutoffScore != null) return Number(s) >= rd.cutoffScore ? 'Qualified' : 'Not Qualified';
    return r.result?.result || 'Pending';
  };
  const rows = grid?.rows || [];
  const stats = rows.reduce((m, r) => { const x = autoRes(r); m[x] = (m[x] || 0) + 1; return m; }, {});
  const saveDraft = async () => {
    const list = Object.entries(edits).map(([student, v]) => ({ student, ...v }));
    if (!list.length) { message.info('Nothing changed'); return true; }
    setBusy(true);
    try { await api.put(`/tpo/rounds/${round}/results`, { rows: list }); message.success('Saved'); await load(); setBusy(false); return true; } catch (e) { showError(e); setBusy(false); return false; }
  };
  const publish = async () => {
    if (!(await saveDraft())) return;
    Modal.confirm({
      title: `Publish ${rd.name} results?`, okText: 'Publish & notify', width: 520,
      content: <>Qualified: <b>{stats.Qualified || 0}</b> · Not qualified: <b>{(stats['Not Qualified'] || 0) + (stats.Absent || 0)}</b><br />{rd.isFinal || rounds.at(-1)?._id === rd._id ? 'This is the final round — qualified students move to Final Selection.' : 'Qualified students move to the next round automatically and everyone is notified.'}</>,
      onOk: async () => {
        try { const r = (await api.post(`/tpo/rounds/${round}/publish`)).data; message.success(`Published. ${r.qualified} qualified${r.nextRound ? ` → ${r.nextRound.name}` : ' → final selection'}`); setK((x) => x + 1); onChange?.(); } catch (e) { Modal.error({ title: 'Cannot publish yet', content: errMsg(e) }); }
      },
    });
  };
  const bulk = (result) => setEdits((e) => { const n = { ...e }; rows.filter((r) => r.attendance !== 'Absent').forEach((r) => { n[r.student._id] = { ...n[r.student._id], result, manual: true }; }); return n; });
  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <RoundSelect rounds={rounds} value={round} onChange={setRound} />
        {!ro && !locked && <>
          <Button icon={<SaveOutlined />} loading={busy} onClick={saveDraft}>Save draft {Object.keys(edits).length ? `(${Object.keys(edits).length})` : ''}</Button>
          <Button icon={<DownloadOutlined />} onClick={() => download(`/tpo/rounds/${round}/results/template`)}>Excel template</Button>
          <Button icon={<UploadOutlined />} onClick={() => setImp(true)}>Upload Excel</Button>
          <Button onClick={() => bulk('Qualified')}>Bulk qualified</Button><Button onClick={() => bulk('Not Qualified')}>Bulk rejected</Button>
          <Button type="primary" icon={<SendOutlined />} onClick={publish}>{rd?.resultsPublished ? 'Re-publish' : 'Publish results'}</Button>
        </>}
        {!ro && rd && (locked
          ? <Popconfirm title="Reopen results for editing?" onConfirm={async () => { await api.post(`/tpo/rounds/${round}/lock`, { locked: false }); setK((x) => x + 1); }}><Button icon={<UnlockOutlined />}>Reopen</Button></Popconfirm>
          : rd.resultsPublished && <Popconfirm title="Lock results permanently (until reopened)?" onConfirm={async () => { await api.post(`/tpo/rounds/${round}/lock`, { locked: true }); setK((x) => x + 1); }}><Button icon={<LockOutlined />}>Lock results</Button></Popconfirm>)}
        {rd?.resultsPublished && <Tag color="green">Published</Tag>}{locked && <Tag icon={<LockOutlined />} color="gold">Locked</Tag>}
      </Space>
      {rd && (
        <Card size="small" style={{ marginBottom: 12 }}>
          <Row gutter={16}>
            <Col><Statistic title="Round" value={`${rd.number}. ${rd.name}`} valueStyle={{ fontSize: 16 }} /></Col>
            <Col><Statistic title="Type" value={rd.type} valueStyle={{ fontSize: 16 }} /></Col>
            <Col><Statistic title="Max / Cutoff" value={`${rd.maxScore} / ${rd.cutoffScore ?? '—'}`} valueStyle={{ fontSize: 16 }} /></Col>
            <Col><Statistic title="Candidates" value={rows.length} valueStyle={{ fontSize: 16 }} /></Col>
            <Col><Statistic title="Qualified" value={stats.Qualified || 0} valueStyle={{ fontSize: 16, color: '#2f9e44' }} /></Col>
            <Col><Statistic title="Not qualified" value={stats['Not Qualified'] || 0} valueStyle={{ fontSize: 16, color: '#e03131' }} /></Col>
            <Col><Statistic title="Absent" value={stats.Absent || 0} valueStyle={{ fontSize: 16 }} /></Col>
            <Col><Statistic title="Pending" value={stats.Pending || 0} valueStyle={{ fontSize: 16, color: stats.Pending ? '#e8590c' : undefined }} /></Col>
          </Row>
          {!ro && !rd.resultsPublished && <Typography.Text type="secondary">Tip: type a score and press Enter to jump to the next student. Results are set from the cutoff automatically; change one by hand if needed.</Typography.Text>}
        </Card>
      )}
      {rows.length === 0 && grid ? <Alert type="info" showIcon message="No candidates in this round yet." description="Round 1 candidates are set when registration closes. Later rounds fill automatically when the previous round's results are published." action={!ro && <Button onClick={async () => { await api.post(`/tpo/rounds/${round}/assign-candidates`); setK((x) => x + 1); }}>Assign candidates now</Button>} /> : (
        <Table
          size="small" rowKey={(r) => r.student._id} dataSource={rows} pagination={{ pageSize: 100, hideOnSinglePage: true }} scroll={{ x: 'max-content' }}
          rowClassName={(r) => (edits[r.student._id] ? 'row-changed' : '')}
          columns={[
            { title: 'Student ID', dataIndex: ['student', 'studentId'] }, { title: 'Roll No.', dataIndex: ['student', 'rollNumber'] }, { title: 'Name', render: (_, r) => studentName(r.student) },
            { title: 'Dept', dataIndex: ['student', 'department', 'code'] }, { title: 'Attendance', dataIndex: 'attendance', render: (v) => <StatusTag value={v} /> },
            { title: `Score (/${rd?.maxScore})`, width: 120, render: (_, r) => (ro || locked ? (valueOf(r, 'score') ?? '—') : (
              <InputNumber className="score-input" size="small" min={0} max={rd?.maxScore} value={valueOf(r, 'score')} disabled={r.attendance === 'Absent'} onChange={(v) => setVal(r, 'score', v)}
                onPressEnter={(e) => { const all = [...document.querySelectorAll('.score-input input')]; const i = all.indexOf(e.target); all[i + 1]?.focus(); }} />
            )) },
            { title: '%', render: (_, r) => { const s = valueOf(r, 'score'); return s != null && s !== '' ? `${Math.round((s / (rd?.maxScore || 100)) * 100)}%` : '—'; } },
            { title: 'Result', width: 170, render: (_, r) => (ro || locked ? <StatusTag value={r.result?.result} /> : (
              <Select size="small" style={{ width: 150 }} value={autoRes(r)} onChange={(v) => setVal(r, 'result', v)} options={opts(['Pending', 'Qualified', 'Not Qualified', 'On Hold', 'Absent'])} />
            )) },
            { title: 'Remarks', render: (_, r) => (ro || locked ? valueOf(r, 'remarks') : <Input size="small" value={valueOf(r, 'remarks')} onChange={(e) => setVal(r, 'remarks', e.target.value)} style={{ width: 180 }} />) },
            { title: 'Evaluator', render: (_, r) => r.result?.evaluator || rd?.evaluator || '—' },
          ]}
        />
      )}
      <ImportWizard open={imp} onClose={() => setImp(false)} title="Upload round results" endpoint={`/tpo/rounds/${round}/results/import`} templateUrl={`/tpo/rounds/${round}/results/template`} onDone={() => setK((x) => x + 1)} />
    </>
  );
}

// ================= Page 24: Shortlist management =================
export function ShortlistPanel({ driveId, initialRound }) {
  const { can } = useAuth();
  const [k, setK] = useState(0);
  const rounds = useRounds(driveId, k);
  const [round, setRound] = useState(initialRound);
  const [res, setRes] = useState([]);
  useEffect(() => { if (!round && rounds.length) setRound((rounds.filter((r) => r.resultsPublished).at(-1) || rounds[0])._id); }, [rounds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (round) R.all('results', { round }, 'student').then(setRes).catch(showError); }, [round, k]);
  const rd = rounds.find((r) => r._id === round);
  const next = rounds.find((r) => r.number === (rd?.number || 0) + 1);
  const c = (f) => res.filter(f).length;
  const change = async (r, shortlistStatus) => {
    let reason = '';
    Modal.confirm({ title: `Mark ${studentName(r.student)} as ${shortlistStatus}?`, content: <Input placeholder="Reason (audit log)" onChange={(e) => { reason = e.target.value; }} />, onOk: async () => { try { await api.post(`/tpo/results/${r._id}/shortlist`, { shortlistStatus, reason }); message.success('Updated'); setK((x) => x + 1); } catch (e) { showError(e); } } });
  };
  const ro = !can('results', 'edit');
  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <RoundSelect rounds={rounds} value={round} onChange={setRound} />
        {next && <Tag color="blue">Shortlisted students go to: {next.name}</Tag>}
        {!next && rd && <Tag color="green">Final round — shortlisted students go to Final Selection</Tag>}
      </Space>
      {rd && !rd.resultsPublished && <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Results for this round are not published yet. Publishing results creates the shortlist automatically from the cutoff." />}
      <KpiGrid>
        <Kpi title="Candidates" value={rd?.candidates?.length || 0} /><Kpi title="Appeared" value={c((r) => r.attendance !== 'Absent')} /><Kpi title="Qualified" value={c((r) => r.result === 'Qualified')} color="#2f9e44" />
        <Kpi title="Rejected" value={c((r) => r.result === 'Not Qualified')} color="#e03131" /><Kpi title="Absent" value={c((r) => r.result === 'Absent')} /><Kpi title="Pending" value={c((r) => r.result === 'Pending')} /><Kpi title="Shortlisted" value={c((r) => r.shortlistStatus === 'Selected')} color="#1a56db" />
      </KpiGrid>
      <Table
        style={{ marginTop: 12 }} size="small" rowKey="_id" dataSource={res} pagination={{ pageSize: 50, hideOnSinglePage: true }} scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Student ID', dataIndex: ['student', 'studentId'] }, { title: 'Name', render: (_, r) => `${r.student?.rollNumber} · ${studentName(r.student)}` }, { title: 'Department', dataIndex: ['student', 'department', 'code'] },
          { title: 'Score', render: (_, r) => (r.score != null ? `${r.score}/${r.maxScore}` : '—') }, { title: 'Result', dataIndex: 'result', render: (v) => <StatusTag value={v} /> }, { title: 'Attendance', dataIndex: 'attendance', render: (v) => <StatusTag value={v} /> },
          { title: 'Shortlist', dataIndex: 'shortlistStatus', render: (v) => <StatusTag value={v} /> }, { title: 'Next round', render: (_, r) => (r.shortlistStatus === 'Selected' ? next?.name || 'Final selection' : '—') },
          { title: 'Notified', dataIndex: 'notified', render: (v) => (v ? 'Yes' : 'No') },
          !ro && { title: '', render: (_, r) => !r.locked && (
            <Space size={4}>
              {r.shortlistStatus !== 'Selected' && <Button size="small" onClick={() => change(r, 'Selected')}>Select</Button>}
              {r.shortlistStatus === 'Selected' && <Button size="small" danger onClick={() => change(r, 'Not Selected')}>Remove</Button>}
              {r.shortlistStatus !== 'On Hold' && <Button size="small" onClick={() => change(r, 'On Hold')}>Hold</Button>}
            </Space>
          ) },
        ].filter(Boolean)}
      />
      {!ro && rd?.resultsPublished && (
        <Space style={{ marginTop: 12 }}>
          <Button icon={<SendOutlined />} onClick={async () => {
            try { await api.post('/tpo/notifications/send', { title: `Shortlisted for ${next?.name || 'final selection'}`, category: 'Shortlist', drive: driveId, round, recipientGroup: 'Qualified Students', channels: ['portal', 'email', 'whatsapp'], message: `Hi {name}, you are shortlisted for ${next?.name || 'final selection'}${next?.date ? ' on ' + fmtDate(next.date) : ''}. Check the portal for details.` }); message.success('Shortlisted students notified'); } catch (e) { showError(e); }
          }}>Notify shortlisted students</Button>
          {next && <Button onClick={() => window.location.assign(`/tpo/rooms/allocation?drive=${driveId}&round=${next._id}`)}>Allocate rooms for {next.name}</Button>}
        </Space>
      )}
    </>
  );
}

// ================= Page 25: Final selection =================
export function SelectionPanel({ driveId, readOnly }) {
  const { can } = useAuth();
  const nav = useNavigate();
  const [k, setK] = useState(0);
  const [edit, setEdit] = useState(null);
  const [offers, setOffers] = useState({});
  const ro = readOnly || !can('selection', 'edit');
  const reload = () => setK((x) => x + 1);
  useEffect(() => { R.all('offers', { drive: driveId }).then((o) => setOffers(Object.fromEntries(o.map((x) => [x.selection, x])))).catch(() => {}); }, [driveId, k]);
  const setStatus = async (r, status) => { try { await R.update('selections', r._id, { status }); message.success(`Marked ${status}`); reload(); } catch (e) { showError(e); } };
  const offer = async (r) => { try { const o = (await api.post(`/tpo/selections/${r._id}/offer`)).data; message.success(`Offer ${o.offerId} created as draft`); reload(); } catch (e) { showError(e); } };
  return (
    <>
      {!ro && (
        <Space style={{ marginBottom: 12 }} wrap>
          <Popconfirm title="Finalize all selections and notify selected students?" onConfirm={async () => { try { const r = (await api.post(`/tpo/drives/${driveId}/selections/finalize`, {})).data; message.success(`${r.finalized} finalized`); reload(); } catch (e) { showError(e); } }}>
            <Button type="primary" icon={<CheckOutlined />}>Finalize selection</Button>
          </Popconfirm>
          <Popconfirm title="Create draft offers for every finalized selected student?" onConfirm={async () => { try { const r = (await api.post(`/tpo/drives/${driveId}/offers/bulk`)).data; message.success(`${r.created} offers ready — release them from the Offers tab`); reload(); } catch (e) { showError(e); } }}>
            <Button icon={<GiftOutlined />}>Create offers for all</Button>
          </Popconfirm>
          <Button onClick={() => nav(`/tpo/offers?drive=${driveId}`)}>Go to offers</Button>
        </Space>
      )}
      <DataTable
        resource="selections" fixed={{ drive: driveId }} refreshKey={k} exportTitle="Final selection" storageKey="sel"
        columns={[
          col('Student ID', 'student.studentId'), col('Roll No.', 'student.rollNumber'), col('Student', 'student.firstName', { render: (_, r) => studentName(r.student), exportKey: 'student.name' }),
          col('Department', 'student.department.code'), col('Batch', 'student.batch.name'), col('Last round', 'finalRound.name'), col('Last result', 'lastRoundResult', { render: (v) => <StatusTag value={v} /> }),
          col('Final status', 'status', { render: (v, r) => <Space size={4}><StatusTag value={v} />{!r.finalized && <Tag>Not finalized</Tag>}</Space> }),
          col('Job role', 'jobRole'), col('CTC', 'ctc', { render: lpa }), col('Selection date', 'selectionDate', { render: fmtDate }),
          col('Offer', 'offer', { export: false, render: (_, r) => <StatusTag value={offers[r._id]?.status || '—'} /> }), col('Finalized by', 'selectedBy'), col('Remarks', 'remarks'),
        ]}
        filters={[{ name: 'status', label: 'Status', options: OPTIONS.driveStatus && ['Selected', 'Rejected', 'Waitlisted', 'On Hold'] }, { name: 'finalized', label: 'Finalized', type: 'boolean' }]}
        rowActions={!ro ? (r) => [
          { key: 'e', label: 'Edit selection', icon: <EditOutlined />, onClick: () => setEdit(r) },
          r.status === 'Selected' && !offers[r._id] && { key: 'o', label: 'Create offer', icon: <GiftOutlined />, onClick: () => offer(r) },
          r.status !== 'Waitlisted' && { key: 'w', label: 'Waitlist', onClick: () => setStatus(r, 'Waitlisted') },
          r.status !== 'On Hold' && { key: 'h', label: 'On hold', onClick: () => setStatus(r, 'On Hold') },
          r.status !== 'Selected' && { key: 's', label: 'Mark selected', onClick: () => setStatus(r, 'Selected') },
          r.status !== 'Rejected' && { key: 'r', label: 'Reject / undo selection', danger: true, onClick: () => setStatus(r, 'Rejected') },
        ].filter(Boolean) : undefined}
      />
      <ResourceDrawer open={!!edit} onClose={() => setEdit(null)} resource="selections" record={edit} onSaved={reload} title="Selection details" width={720} schema={{ fields: [
        { name: 'status', label: 'Selection Status', type: 'select', options: ['Selected', 'Rejected', 'Waitlisted', 'On Hold'], required: true }, { name: 'jobRole', label: 'Job Role' },
        { name: 'selectionDate', label: 'Selection Date', type: 'date' }, { name: 'ctc', label: 'CTC', type: 'money' }, { name: 'fixed', label: 'Fixed Package', type: 'money' }, { name: 'variable', label: 'Variable Package', type: 'money' },
        { name: 'location', label: 'Location' }, { name: 'offerReleaseDate', label: 'Offer Release Date', type: 'date' }, { name: 'joiningDate', label: 'Joining Date', type: 'date' }, { name: 'remarks', label: 'Remarks', type: 'textarea', rows: 2 },
      ] }} />
    </>
  );
}

export function DriveOffersPanel({ driveId, readOnly }) {
  return <OffersTable fixed={{ drive: driveId }} readOnly={readOnly} />;
}

export function DriveNotificationsPanel({ driveId }) {
  return (
    <DataTable resource="notifications" fixed={{ drive: driveId }} exportTitle="Drive notifications" storageKey="drv-notes"
      columns={[col('ID', 'notificationId'), col('Title', 'title'), col('Category', 'category'), col('Round', 'round.name'), col('Recipients', 'recipientCount'), col('Channels', 'channels', { render: (v) => (v || []).join(', ') }), col('Sent', 'createdAt', { render: fmtDateTime }), col('Status', 'status', { render: (v) => <StatusTag value={v} /> }), col('By', 'sentByName')]} />
  );
}

export function ActivityPanel({ entityId }) {
  return (
    <DataTable resource="audit" fixed={{ entityId }} exportTitle="Activity" storageKey="activity"
      columns={[col('When', 'createdAt', { render: fmtDateTime }), col('User', 'userName'), col('Role', 'role'), col('Action', 'action'), col('Module', 'module'), col('Details', 'reason')]} />
  );
}

export { useRounds, RoundSelect };
