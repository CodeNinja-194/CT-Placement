import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Modal, Input, Select, DatePicker, message, Form, Space, Alert } from 'antd';
import { PlusOutlined, SendOutlined, CheckOutlined, CloseOutlined, StopOutlined, EditOutlined, SafetyCertificateOutlined, UploadOutlined } from '@ant-design/icons';
import DataTable, { col } from '../../components/DataTable';
import ResourceDrawer from '../../components/ResourceDrawer';
import CrudPage from '../../components/CrudPage';
import { PageHeader, StatusTag } from '../../components/ui';
import { offerSchema, placementSchema, jdSchema, roomSchema, ruleCriteriaFields } from '../../config/schemas';
import { api, R, showError } from '../../api';
import { OPTIONS, fmtDate, lpa, studentName, opts } from '../../utils';
import { useAuth } from '../../auth';

export function OffersTable({ fixed, readOnly, refreshKey }) {
  const { can } = useAuth();
  const [k, setK] = useState(0);
  const [edit, setEdit] = useState(null);
  const [joining, setJoining] = useState(null);
  const ro = readOnly || !can('offers', 'edit');
  const reload = () => setK((x) => x + 1);
  const post = async (url, body, msg) => { try { await api.post(url, body); message.success(msg); reload(); } catch (e) { showError(e); } };
  const ask = (title, onOk, placeholder = 'Reason') => { let v = ''; Modal.confirm({ title, content: <Input.TextArea autoFocus placeholder={placeholder} onChange={(e) => { v = e.target.value; }} />, onOk: () => onOk(v) }); };
  return (
    <>
      <DataTable
        resource="offers" fixed={fixed} refreshKey={`${k}-${refreshKey}`} exportTitle="Offers" storageKey="offers"
        columns={[
          col('Offer ID', 'offerId'), col('Student ID', 'student.studentId'), col('Student', 'student.firstName', { render: (_, r) => `${r.student?.rollNumber} · ${studentName(r.student)}`, exportKey: 'student.name' }),
          col('Department', 'student.department.code'), col('Company', 'company.name'), col('Drive', 'drive.code'), col('Job Role', 'jobRole'), col('CTC', 'salary.annualCtc', { render: lpa, sorter: true }),
          col('Offer Date', 'offerDate', { render: fmtDate, sorter: true }), col('Respond by', 'responseDeadline', { render: fmtDate }), col('Joining Date', 'joiningDate', { render: fmtDate }),
          col('Offer Status', 'status', { render: (v) => <StatusTag value={v} /> }), col('Joining', 'joiningStatus', { render: (v) => <StatusTag value={v} /> }),
          col('Letter', 'offerLetter', { render: (v) => v && <a href={v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>View</a> }), col('Decline reason', 'declineReason'),
        ]}
        filters={[{ name: 'status', label: 'Status', options: OPTIONS.offerStatus, multiple: true }, { name: 'company', label: 'Company', type: 'lookup', resource: 'companies' }, { name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }, { name: 'joiningStatus', label: 'Joining', options: ['Pending', 'Joined', 'Not Joined'] }, { name: 'salary.annualCtc', label: 'CTC', type: 'numRange' }]}
        rowActions={!ro ? (r) => [
          { key: 'e', label: 'Edit / upload letter', icon: <EditOutlined />, onClick: () => setEdit(r) },
          r.status === 'Draft' && { key: 'rel', label: 'Release to student', icon: <SendOutlined />, onClick: () => post(`/tpo/offers/${r._id}/release`, {}, 'Offer released and student notified') },
          ['Pending Response', 'Released'].includes(r.status) && { key: 'acc', label: 'Record acceptance', icon: <CheckOutlined />, onClick: () => post(`/tpo/offers/${r._id}/respond`, { response: 'Accept' }, 'Marked accepted') },
          ['Pending Response', 'Released'].includes(r.status) && { key: 'dec', label: 'Record decline', icon: <CloseOutlined />, onClick: () => ask('Decline reason', (v) => post(`/tpo/offers/${r._id}/respond`, { response: 'Decline', declineReason: v }, 'Marked declined')) },
          ['Accepted', 'Joined', 'Not Joined'].includes(r.status) && { key: 'join', label: 'Confirm joining', icon: <SafetyCertificateOutlined />, onClick: () => setJoining(r) },
          { key: 'notify', label: 'Notify student', onClick: () => post('/tpo/notifications/send', { title: `About your ${r.company?.name} offer`, category: 'Offer', drive: r.drive?._id, recipientGroup: 'Custom Student List', students: [r.student._id], channels: ['portal', 'email'], message: `Hi {name}, please check your ${r.company?.name} offer on the portal.` }, 'Sent') },
          !['Revoked', 'Joined'].includes(r.status) && { key: 'rev', label: 'Revoke offer', icon: <StopOutlined />, danger: true, onClick: () => ask('Revoke this offer?', (v) => post(`/tpo/offers/${r._id}/revoke`, { reason: v }, 'Offer revoked')) },
        ].filter(Boolean) : undefined}
        bulkActions={!ro ? (rows, done) => [{ label: 'Release selected drafts', onClick: async () => { let n = 0; for (const r of rows) if (r.status === 'Draft') { await api.post(`/tpo/offers/${r._id}/release`); n++; } message.success(`${n} released`); done(); } }] : undefined}
      />
      <ResourceDrawer open={!!edit} onClose={() => setEdit(null)} resource="offers" schema={offerSchema} record={edit} onSaved={reload} title="Offer" />
      <JoiningModal offer={joining} onClose={() => setJoining(null)} onDone={reload} />
    </>
  );
}

function JoiningModal({ offer, onClose, onDone }) {
  const [form] = Form.useForm();
  return (
    <Modal open={!!offer} title="Joining confirmation" onCancel={onClose} onOk={async () => {
      const v = await form.validateFields();
      try { await api.post(`/tpo/offers/${offer._id}/joining`, { ...v, joinedDate: v.joinedDate?.toISOString() }); message.success('Joining status updated'); onClose(); onDone(); } catch (e) { showError(e); }
    }}>
      <Form form={form} layout="vertical" initialValues={{ joiningStatus: 'Joined' }}>
        <Form.Item name="joiningStatus" label="Joining status" rules={[{ required: true }]}><Select options={opts(['Joined', 'Not Joined', 'Pending'])} /></Form.Item>
        <Form.Item noStyle shouldUpdate>{({ getFieldValue }) => (getFieldValue('joiningStatus') === 'Joined'
          ? <Form.Item name="joinedDate" label="Joined date"><DatePicker format="DD MMM YYYY" style={{ width: '100%' }} /></Form.Item>
          : getFieldValue('joiningStatus') === 'Not Joined' && <Form.Item name="notJoinedReason" label="Reason" rules={[{ required: true }]}><Input /></Form.Item>)}</Form.Item>
      </Form>
    </Modal>
  );
}

/** Page 26 */
export function OffersPage() {
  const [sp] = useSearchParams();
  const [add, setAdd] = useState(false);
  const [k, setK] = useState(0);
  const { can } = useAuth();
  const fixed = sp.get('drive') ? { drive: sp.get('drive') } : undefined;
  return (
    <>
      <PageHeader title="Offer Management" subtitle="Create, release and track offers. Students accept or decline on their portal; placements update automatically."
        extra={can('offers', 'create') && <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdd(true)}>Create offer</Button>} />
      <OffersTable fixed={fixed} refreshKey={k} />
      <ResourceDrawer open={add} onClose={() => setAdd(false)} resource="offers" schema={offerSchema} defaults={{ offerType: 'Full-time', salary: { currency: 'INR' } }} onSaved={() => setK((x) => x + 1)} title="Create offer" />
    </>
  );
}

/** Page 27 */
export function PlacementsPage() {
  const { can } = useAuth();
  const [add, setAdd] = useState(false);
  const [k, setK] = useState(0);
  return (
    <>
      <CrudPage
        key={k} title="Placement Records" subtitle="Created automatically when a student accepts an offer. Add off-campus placements here."
        resource="placements" module="placements" schema={placementSchema} noDelete={false}
        toolbar={can('placements', 'create') && <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdd(true)}>Add placement</Button>}
        columns={[
          col('Placement ID', 'placementId'), col('Student ID', 'student.studentId'), col('Student', 'student.firstName', { render: (_, r) => `${r.student?.rollNumber} · ${studentName(r.student)}`, exportKey: 'student.name' }),
          col('Department', 'student.department.code'), col('Batch', 'batch.name'), col('Company', 'company.name'), col('Job Role', 'jobRole'), col('Package', 'annualCtc', { render: lpa, sorter: true }),
          col('Type', 'placementType'), col('Category', 'category'), col('Placement Date', 'acceptedDate', { render: fmtDate }), col('Offer Status', 'offerStatus', { render: (v) => <StatusTag value={v} /> }),
          col('Joining', 'joiningStatus', { render: (v) => <StatusTag value={v} /> }), col('Academic Year', 'academicYear.name'),
          col('Proof', 'proof', { render: (v) => v && <a href={v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>View</a> }), col('Verified', 'verified', { render: (v) => <StatusTag value={v ? 'Verified' : 'Pending'} /> }),
        ]}
        filters={[{ name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }, { name: 'company', label: 'Company', type: 'lookup', resource: 'companies' }, { name: 'placementType', label: 'Type', options: ['On-campus', 'Off-campus'] }, { name: 'category', label: 'Category', options: ['Full-time', 'Internship', 'PPO'] }, { name: 'joiningStatus', label: 'Joining', options: ['Pending', 'Joined', 'Not Joined'] }, { name: 'verified', label: 'Verified', type: 'boolean' }]}
        rowActions={(r, load) => [
          !r.verified && can('placements', 'edit') && { key: 'v', label: 'Verify', icon: <SafetyCertificateOutlined />, onClick: async () => { try { await api.post(`/tpo/placements/${r._id}/verify`); message.success('Verified'); load(); } catch (e) { showError(e); } } },
        ].filter(Boolean)}
      />
      <ResourceDrawer open={add} onClose={() => setAdd(false)} resource="placements" schema={placementSchema} defaults={{ placementType: 'Off-campus', category: 'Full-time', joiningStatus: 'Pending' }} title="Add placement (off-campus)" saveLabel="Add placement"
        onSaved={() => setK((x) => x + 1)}
        submitter={async (data) => (await api.post('/tpo/placements/manual', data)).data} />
    </>
  );
}

/** Page 14 */
export function JDPage() {
  return (
    <CrudPage
      title="Job Description Management" subtitle="JDs are created with each drive. Edit, version or publish them here." resource="jds" module="drives" schema={jdSchema} addLabel="Create JD" defaults={{ status: 'Draft' }}
      columns={[col('JD ID', 'jdId'), col('Version', 'version'), col('Company', 'company.name'), col('Drive', 'drive.code'), col('Job Title', 'title', { sorter: true }), col('Job Role', 'jobRole'), col('Location', 'jobLocation'), col('Work Mode', 'workMode'), col('CTC', 'ctc', { render: lpa }), col('Updated', 'updatedAt', { render: fmtDate }), col('Status', 'status', { render: (v) => <StatusTag value={v} /> }), col('Document', 'document', { render: (v) => v && <a href={v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Download</a> })]}
      filters={[{ name: 'company', label: 'Company', type: 'lookup', resource: 'companies' }, { name: 'status', label: 'Status', options: ['Draft', 'Published'] }]}
      rowActions={(r, load) => [
        r.status !== 'Published' && { key: 'pub', label: 'Publish', icon: <SendOutlined />, onClick: async () => { await R.update('jds', r._id, { status: 'Published' }); message.success('Published'); load(); } },
        { key: 'ver', label: 'Create new version', onClick: async () => { try { const { _id, jdId, createdAt, updatedAt, __v, ...rest } = await R.get('jds', r._id); await R.create('jds', { ...rest, company: rest.company?._id, drive: rest.drive?._id, departments: (rest.departments || []).map((x) => x._id || x), version: (r.version || 1) + 1, status: 'Draft' }); message.success('New draft version created'); load(); } catch (e) { showError(e); } } },
      ].filter(Boolean)}
    />
  );
}

/** Page 18 */
export function RoomMaster() {
  return (
    <CrudPage
      title="Room Master" subtitle="Rooms, labs and halls available for drives." resource="rooms" module="rooms" schema={roomSchema} addLabel="Add room" defaults={{ status: 'Available', type: 'Classroom', projector: true, internet: true }} defaultSort="roomNumber"
      columns={[col('Room', 'roomNumber', { sorter: true }), col('Name', 'name'), col('Building', 'building'), col('Block', 'block'), col('Floor', 'floor'), col('Type', 'type'), col('Capacity', 'capacity', { sorter: true }), col('Computers', 'computerCount'),
        col('Facilities', 'fac', { export: false, render: (_, r) => ['projector', 'internet', 'ac', 'smartBoard', 'powerBackup'].filter((f) => r[f]).map((f) => ({ projector: 'Projector', internet: 'Internet', ac: 'AC', smartBoard: 'Smart board', powerBackup: 'Backup' }[f])).join(' · ') }),
        col('In-charge', 'inChargeName'), col('Available', 'availableFrom', { render: (_, r) => [r.availableFrom, r.availableTo].filter(Boolean).join('–') }), col('Status', 'status', { render: (v) => <StatusTag value={v} /> })]}
      filters={[{ name: 'type', label: 'Type', options: OPTIONS.roomType }, { name: 'building', label: 'Building', options: ['Main Block', 'CS Block'] }, { name: 'status', label: 'Status', options: ['Available', 'Under Maintenance', 'Disabled'] }]}
      rowActions={(r, load) => [{ key: 'dis', label: r.status === 'Disabled' ? 'Enable' : 'Disable', onClick: async () => { await R.update('rooms', r._id, { status: r.status === 'Disabled' ? 'Available' : 'Disabled' }); load(); } }]}
    />
  );
}

/** Page 15 — reusable eligibility rules (with live preview inside the drive wizard too) */
export function EligibilityRules() {
  const [preview, setPreview] = useState(null);
  return (
    <>
      <CrudPage
        title="Eligibility Criteria Builder" subtitle="Save reusable rules (e.g. 'IT drives — 7 CGPA, no backlogs') and apply them to any drive in one click." resource="eligibility-rules" module="eligibility" addLabel="New rule"
        schema={{ fields: [{ name: 'name', label: 'Rule Name', required: true, span: 24 }, ...ruleCriteriaFields('criteria'), { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] }] }}
        defaults={{ status: 'Active', criteria: { cgpaOperator: '>=', allowActiveBacklogs: false, requireActiveAccount: true, alreadyPlacedAllowed: true, backlogHistoryAllowed: true, logic: 'AND' } }} drawerWidth={980}
        columns={[col('Rule', 'name', { sorter: true }), col('Min CGPA', 'criteria.minCgpa'), col('10th', 'criteria.min10'), col('12th', 'criteria.min12'), col('Active backlogs', 'criteria.allowActiveBacklogs', { render: (v, r) => (v === false ? 'None' : `≤ ${r.criteria?.maxActiveBacklogs ?? 'any'}`) }), col('Placed allowed', 'criteria.alreadyPlacedAllowed', { render: (v) => (v === false ? 'No' : 'Yes') }), col('Logic', 'criteria.logic'), col('Status', 'status', { render: (v) => <StatusTag value={v} /> })]}
        rowActions={(r) => [{ key: 'p', label: 'Preview eligible count', onClick: async () => { try { const x = (await api.post('/tpo/eligibility/preview', { criteria: r.criteria })).data; setPreview({ rule: r.name, ...x }); } catch (e) { showError(e); } } }]}
      />
      <Modal open={!!preview} onCancel={() => setPreview(null)} footer={null} title={`Preview: ${preview?.rule}`}>
        {preview && <Space direction="vertical" style={{ width: '100%' }}>
          <Alert type="info" showIcon message={`${preview.eligibleCount} of ${preview.total} active students meet this rule today.`} />
          {Object.entries(preview.breakdown).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k}>{v} — {k.replace(/#/g, '…')}</div>)}
        </Space>}
      </Modal>
    </>
  );
}
