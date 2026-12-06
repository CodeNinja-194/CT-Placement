import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Steps, Card, Form, Button, Space, message, Alert, Select, Row, Col, Statistic, Typography, Tag, Input, InputNumber, DatePicker, TimePicker, Switch, Modal, Divider, List, Skeleton } from 'antd';
import { PlusOutlined, DeleteOutlined, ArrowUpOutlined, ArrowDownOutlined, EyeOutlined, SaveOutlined, SendOutlined } from '@ant-design/icons';
import { PageHeader, LookupSelect } from '../../components/ui';
import { FieldGrid, toForm, fromForm } from '../../components/FormFields';
import { ruleCriteriaFields } from '../../config/schemas';
import { api, R, errMsg, showError } from '../../api';
import { OPTIONS, opts, lpa, fmtDate } from '../../utils';
import dayjs from 'dayjs';

const O = OPTIONS;
const STEPS = [
  { title: 'Basic', fields: [
    { name: 'code', label: 'Drive Code', readOnly: true, help: 'Generated automatically when you first save' },
    { name: 'name', label: 'Drive Name', required: true, placeholder: 'e.g. Infosys Campus Drive 2027' },
    { name: 'company', label: 'Company', type: 'lookup', resource: 'companies', required: true },
    { name: 'academicYear', label: 'Academic Year', type: 'lookup', resource: 'academic-years', required: true },
    { name: 'graduationBatches', label: 'Graduation Batch', type: 'multilookup', resource: 'batches', required: true },
    { name: 'driveType', label: 'Drive Type', type: 'select', options: O.driveType, required: true },
    { name: 'recruitmentType', label: 'Recruitment Type', type: 'select', options: O.recruitmentType, required: true },
    { name: 'jobCategory', label: 'Job Category', type: 'select', options: O.jobCategory },
    { name: 'jobRole', label: 'Job Role', required: true }, { name: 'jobTitle', label: 'Job Title' },
    { name: 'employmentType', label: 'Employment Type', type: 'select', options: O.employmentType },
    { name: 'workMode', label: 'Work Mode', type: 'select', options: O.workMode },
    { name: 'jobLocation', label: 'Job Location', required: true }, { name: 'vacancies', label: 'Number of Vacancies', type: 'number', min: 1 },
    { name: 'description', label: 'Drive Description', type: 'textarea', rows: 4 },
  ] },
  { title: 'Job & Package', fields: [
    { name: 'package.ctcType', label: 'CTC Type', type: 'select', options: ['Fixed', 'Range', 'Negotiable'], required: true },
    { name: 'package.annualCtc', label: 'Annual CTC', type: 'money', showIf: (v) => v.package?.ctcType !== 'Range', required: true },
    { name: 'package.minCtc', label: 'Minimum CTC', type: 'money', showIf: (v) => v.package?.ctcType === 'Range' },
    { name: 'package.maxCtc', label: 'Maximum CTC', type: 'money', showIf: (v) => v.package?.ctcType === 'Range' },
    { name: 'package.fixed', label: 'Fixed Salary', type: 'money' }, { name: 'package.variable', label: 'Variable Salary', type: 'money' },
    { name: 'package.monthly', label: 'Monthly Salary (₹)', type: 'number', help: 'Calculated from fixed salary if left blank' },
    { name: 'package.bonus', label: 'Bonus', type: 'money' }, { name: 'package.joiningBonus', label: 'Joining Bonus', type: 'money' },
    { name: 'package.stipend', label: 'Stipend (₹/month)', type: 'number', showIf: (v) => ['Internship', 'PPO'].includes(v.recruitmentType) },
    { name: 'package.internshipDuration', label: 'Internship Duration', showIf: (v) => ['Internship', 'PPO'].includes(v.recruitmentType) },
    { name: 'package.ppoOpportunity', label: 'PPO Opportunity', type: 'toggle', showIf: (v) => v.recruitmentType === 'Internship' },
    { name: 'package.bondApplicable', label: 'Bond Applicable', type: 'toggle' },
    { name: 'package.bondDuration', label: 'Bond Duration', showIf: (v) => v.package?.bondApplicable }, { name: 'package.bondAmount', label: 'Bond Amount (₹)', type: 'number', showIf: (v) => v.package?.bondApplicable },
    { name: 'package.probationPeriod', label: 'Probation Period' }, { name: 'package.joiningDate', label: 'Joining Date', type: 'date' },
    { name: 'package.displayFormat', label: 'Package Display Format', placeholder: 'e.g. ₹12 LPA' },
    { name: 'package.employmentAgreement', label: 'Employment Agreement', type: 'file' },
    { name: 'package.otherBenefits', label: 'Other Benefits', type: 'textarea', rows: 2 },
  ] },
  { title: 'Schedule', fields: [
    { name: 'schedule.driveDate', label: 'Drive Date', type: 'date', required: true },
    { name: 'schedule.reportingDate', label: 'Reporting Date', type: 'date' }, { name: 'schedule.reportingTime', label: 'Reporting Time', type: 'time', required: true },
    { name: 'schedule.startTime', label: 'Start Time', type: 'time' }, { name: 'schedule.endTime', label: 'End Time', type: 'time' },
    { name: 'schedule.registrationStart', label: 'Registration Opens', type: 'datetime', required: true },
    { name: 'schedule.registrationEnd', label: 'Registration Closes', type: 'datetime', required: true, rules: [({ getFieldValue }) => ({ validator: (_, v) => {
      const s = getFieldValue(['schedule', 'registrationStart']); const d = getFieldValue(['schedule', 'driveDate']);
      if (v && s && !v.isAfter(s)) return Promise.reject(new Error('Must be after registration opens'));
      if (v && d && v.isAfter(d.endOf('day'))) return Promise.reject(new Error('Must be on or before the drive date'));
      return Promise.resolve();
    } })] },
    { name: 'schedule.mode', label: 'Physical / Online', type: 'select', options: ['Physical', 'Online'], required: true },
    { name: 'schedule.venue', label: 'Venue', showIf: (v) => v.schedule?.mode !== 'Online' }, { name: 'schedule.campusLocation', label: 'Campus Location', showIf: (v) => v.schedule?.mode !== 'Online' },
    { name: 'schedule.meetingLink', label: 'Online Meeting Link', type: 'url', showIf: (v) => v.schedule?.mode === 'Online' },
    { name: 'schedule.coordinator', label: 'TPO Coordinator', type: 'lookup', resource: 'users-tpo' },
    { name: 'schedule.contactPerson', label: 'Contact Person' }, { name: 'schedule.contactNumber', label: 'Contact Number', type: 'phone' },
    { name: 'schedule.notes', label: 'Schedule Description', type: 'textarea', rows: 2 },
  ] },
  { title: 'Eligibility', fields: ruleCriteriaFields('eligibility') },
  { title: 'Job Description', fields: [
    { name: 'jd.title', label: 'JD Title' }, { name: 'jd.experience', label: 'Experience' },
    { name: 'jd.summary', label: 'Job Summary', type: 'textarea', rows: 2 }, { name: 'jd.aboutCompany', label: 'About Company', type: 'textarea', rows: 2 }, { name: 'jd.aboutJob', label: 'About Job', type: 'textarea', rows: 2 },
    { name: 'jd.responsibilities', label: 'Job Responsibilities', type: 'textarea', rows: 3 },
    { name: 'jd.qualifications', label: 'Required Qualifications', type: 'textarea', rows: 2 }, { name: 'jd.preferredQualifications', label: 'Preferred Qualifications', type: 'textarea', rows: 2 },
    { name: 'jd.technicalSkills', label: 'Required Technical Skills', type: 'tags' }, { name: 'jd.preferredSkills', label: 'Preferred Skills', type: 'tags' },
    { name: 'jd.programmingLanguages', label: 'Programming Languages', type: 'tags' }, { name: 'jd.softSkills', label: 'Soft Skills', type: 'tags' }, { name: 'jd.certifications', label: 'Required Certifications', type: 'tags' },
    { name: 'jd.careerGrowth', label: 'Career Growth', type: 'textarea', rows: 2 },
    { name: 'documents.jd', label: 'JD PDF', type: 'file', accept: '.pdf' }, { name: 'documents.brochure', label: 'Company Brochure', type: 'file' },
  ] },
  { title: 'Registration', fields: [
    { name: 'registration.required', label: 'Registration Required', type: 'toggle' },
    { name: 'registration.autoRegister', label: 'Auto-register all eligible students', type: 'toggle', help: 'Skip student registration — everyone eligible is registered when you publish.' },
    { name: 'registration.approvalRequired', label: 'TPO Approval Required', type: 'toggle' },
    { name: 'registration.allowWithdrawal', label: 'Allow Student Withdrawal', type: 'toggle' },
    { name: 'registration.withdrawalDeadline', label: 'Withdrawal Deadline', type: 'datetime', showIf: (v) => v.registration?.allowWithdrawal },
    { name: 'registration.maxRegistrations', label: 'Maximum Registrations', type: 'number', min: 1, help: 'Leave blank for no limit' },
    { name: 'registration.resumeMandatory', label: 'Resume Mandatory', type: 'toggle' },
    { name: 'registration.resumeTypes', label: 'Resume File Types', type: 'multiselect', options: ['pdf', 'doc', 'docx'] },
    { name: 'registration.maxResumeMb', label: 'Max Resume Size (MB)', type: 'number', min: 1, max: 10 },
    { name: 'registration.declarationRequired', label: 'Declaration Required', type: 'toggle' }, { name: 'registration.consentRequired', label: 'Consent Required', type: 'toggle' },
    { name: 'registration.confirmationMessage', label: 'Confirmation Message', type: 'textarea', rows: 2, placeholder: 'Shown and sent to students after they register' },
    { name: 'registration.instructions', label: 'Registration Instructions', type: 'textarea', rows: 2 },
  ] },
  { title: 'Rounds' },
  { title: 'Instructions', fields: [
    { name: 'instructions.student', label: 'Student Instructions', type: 'textarea', rows: 2 }, { name: 'instructions.dressCode', label: 'Dress Code' },
    { name: 'instructions.documentsToCarry', label: 'Documents to Carry' }, { name: 'instructions.resumeCopies', label: 'Resume Copies', type: 'number', min: 0 },
    { name: 'instructions.idCardRequired', label: 'ID Card Required', type: 'toggle' },
    { name: 'instructions.reporting', label: 'Reporting Instructions', type: 'textarea', rows: 2 }, { name: 'instructions.examRules', label: 'Examination Rules', type: 'textarea', rows: 2 },
    { name: 'instructions.interviewRules', label: 'Interview Rules', type: 'textarea', rows: 2 }, { name: 'instructions.lateReportingPolicy', label: 'Late Reporting Policy', type: 'textarea', rows: 2 },
    { name: 'instructions.emergencyContact', label: 'Emergency Contact' }, { name: 'instructions.notes', label: 'Additional Notes', type: 'textarea', rows: 2 },
  ] },
];
const SCHEMA = { fields: [...STEPS.flatMap((s) => s.fields || []), { name: 'rounds', type: 'list', fields: [{ name: 'date', type: 'date' }, { name: 'startTime', type: 'time' }, { name: 'endTime', type: 'time' }] }] };

const DEFAULTS = {
  driveType: 'On-campus', recruitmentType: 'Full-time', employmentType: 'Full-time', workMode: 'On-site',
  package: { ctcType: 'Fixed', bondApplicable: false },
  schedule: { mode: 'Physical', reportingTime: '09:00' },
  eligibility: { cgpaOperator: '>=', allowActiveBacklogs: false, backlogHistoryAllowed: true, requireActiveAccount: true, alreadyPlacedAllowed: true, logic: 'AND' },
  registration: { required: true, allowWithdrawal: true, resumeMandatory: true, declarationRequired: true, consentRequired: true, resumeTypes: ['pdf'], maxResumeMb: 2, approvalRequired: false, autoRegister: false },
  instructions: { idCardRequired: true, resumeCopies: 2 },
  rounds: [{ name: 'Aptitude Test', type: 'Aptitude', mode: 'Physical', maxScore: 100, cutoffScore: 60, resultType: 'Score Based' }, { name: 'Technical Interview', type: 'Technical Interview', mode: 'Physical', maxScore: 50, cutoffScore: 30, resultType: 'Score Based' }, { name: 'HR Interview', type: 'HR Interview', mode: 'Physical', maxScore: 20, cutoffScore: 12, resultType: 'Score Based' }],
};

/** Page 12: Create / edit placement drive — 8-step wizard */
export default function DriveWizard() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [form] = Form.useForm();
  const [step, setStep] = useState(0);
  const [driveId, setDriveId] = useState(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [loaded, setLoaded] = useState(!id);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState('Draft');

  useEffect(() => {
    if (!id) {
      form.setFieldsValue(toForm(SCHEMA, { ...DEFAULTS, company: sp.get('company') || undefined }));
      R.all('academic-years', { status: 'Active' }).then((a) => a[0] && form.setFieldValue('academicYear', a[0]._id));
      return;
    }
    (async () => {
      try {
        const d = await R.get('drives', id);
        const [rounds, jds] = await Promise.all([R.all('rounds', { drive: id }, 'number'), R.all('jds', { drive: id }, '-version')]);
        const jd = jds[0] || {};
        setStatus(d.status);
        form.setFieldsValue(toForm(SCHEMA, { ...d, rounds, jd }));
        setStep(Math.min(d.wizardStep || 0, 7));
      } catch (e) { showError(e); }
      setLoaded(true);
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (nextStep) => {
    setError(null);
    try { await form.validateFields(); } catch { message.warning('Please complete the highlighted fields on this step.'); return null; }
    setBusy(true);
    try {
      const all = fromForm(SCHEMA, form.getFieldsValue(true));
      const { rounds, jd, ...drive } = all;
      drive.wizardStep = Math.max(nextStep ?? step, 0);
      if (drive.package?.ctcType === 'Range' && !drive.package.annualCtc) drive.package.annualCtc = drive.package.minCtc;
      const saved = driveId ? await R.update('drives', driveId, drive) : await R.create('drives', drive);
      if (!driveId) { setDriveId(saved._id); form.setFieldValue('code', saved.code); window.history.replaceState(null, '', `/tpo/drives/${saved._id}/edit`); }
      const did = saved._id;
      if (rounds?.length) {
        const r = await api.post(`/tpo/drives/${did}/rounds/bulk`, { rounds });
        form.setFieldValue('rounds', toForm(SCHEMA, { rounds: r.data }).rounds);
      }
      // JD kept in sync with the drive
      const company = await R.get('companies', drive.company);
      const jdData = {
        ...jd, company: drive.company, drive: did, title: jd?.title || drive.jobTitle || drive.jobRole, jobRole: drive.jobRole, jobLocation: drive.jobLocation, workMode: drive.workMode,
        aboutCompany: jd?.aboutCompany || company.description, ctc: drive.package?.annualCtc, fixed: drive.package?.fixed, variable: drive.package?.variable, bonus: drive.package?.bonus,
        bond: drive.package?.bondApplicable ? `${drive.package.bondDuration || ''} ₹${drive.package.bondAmount || ''}` : 'No', probation: drive.package?.probationPeriod, joiningDate: drive.package?.joiningDate,
        selectionProcess: (rounds || []).map((x) => x.name).join(' → '), document: drive.documents?.jd, brochure: drive.documents?.brochure,
      };
      if (jd?._id) await R.update('jds', jd._id, jdData); else { const j = await R.create('jds', jdData); form.setFieldValue(['jd', '_id'], j._id); }
      message.success('Draft saved');
      setBusy(false);
      return did;
    } catch (e) { setError(errMsg(e)); setBusy(false); return null; }
  };

  const next = async () => { const ok = await save(step + 1); if (ok) setStep((s) => Math.min(s + 1, STEPS.length - 1)); };
  const publish = async () => {
    const did = await save(7);
    if (!did) return;
    Modal.confirm({
      title: 'Publish this drive?', okText: 'Publish and notify',
      content: 'The eligible student list will be generated and every eligible student will be notified. Registration opens on the date you set.',
      onOk: async () => {
        try {
          await api.post(`/tpo/drives/${did}/eligibility/generate`);
          await api.post(`/tpo/drives/${did}/status`, { action: 'publish' });
          message.success('Drive published and students notified');
          nav(`/tpo/drives/${did}`);
        } catch (e) { showError(e); }
      },
    });
  };

  if (!loaded) return <Skeleton active />;
  const cur = STEPS[step];
  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Placement Drives', to: '/tpo/drives' }, { label: driveId ? 'Edit drive' : 'New drive' }]}
        title={driveId ? 'Edit placement drive' : 'Create placement drive'} subtitle="Eight short steps. Your work is saved as a draft each time you press Next."
        extra={<><Button icon={<EyeOutlined />} onClick={() => setPreview(true)}>Preview</Button><Button icon={<SaveOutlined />} loading={busy} onClick={() => save()}>Save draft</Button></>}
      />
      <Card size="small" style={{ marginBottom: 16 }}>
        <Steps size="small" current={step} onChange={async (s) => { if (s < step || (await save(s))) setStep(s); }} items={STEPS.map((s) => ({ title: s.title }))} responsive />
      </Card>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} closable onClose={() => setError(null)} />}
      <Form form={form} layout="vertical" requiredMark="optional" preserve>
        <Card size="small" title={`Step ${step + 1} of 8 · ${cur.title}`}>
          {step === 3 && <EligibilityHelper form={form} />}
          {cur.fields && <FieldGrid fields={cur.fields} />}
          {step === 6 && <RoundsEditor />}
        </Card>
      </Form>
      <div className="sticky-actions">
        <Button disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</Button>
        <Space>
          <Button onClick={() => nav('/tpo/drives')}>Cancel</Button>
          {step < STEPS.length - 1 && <Button type="primary" loading={busy} onClick={next}>{step === 6 ? 'Save & continue' : 'Next'}</Button>}
          {step === STEPS.length - 1 && <Button icon={<SaveOutlined />} loading={busy} onClick={async () => { const d = await save(7); if (d) nav(`/tpo/drives/${d}`); }}>Save as draft</Button>}
          {step === STEPS.length - 1 && ['Draft', 'Pending Approval'].includes(status) && <Button type="primary" icon={<SendOutlined />} loading={busy} onClick={publish}>Publish drive</Button>}
        </Space>
      </div>
      <DrivePreview open={preview} onClose={() => setPreview(false)} values={form.getFieldsValue(true)} />
    </>
  );
}

// Live eligible count + apply a saved rule
function EligibilityHelper({ form }) {
  const crit = Form.useWatch('eligibility', form);
  const ctc = Form.useWatch(['package', 'annualCtc'], { form, preserve: true });
  const batches = Form.useWatch('graduationBatches', { form, preserve: true });
  const [p, setP] = useState(null);
  const [loading, setLoading] = useState(false);
  const key = JSON.stringify({ crit, batches });
  useEffect(() => {
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const c = fromForm({ fields: [] }, crit || {});
        if (!(c.batches || []).length && (batches || []).length) c.batches = batches;
        const r = await api.post('/tpo/eligibility/preview', { criteria: c, driveCtc: ctc }); setP(r.data);
      } catch { /* ignore */ }
      setLoading(false);
    }, 400);
    return () => clearTimeout(t);
  }, [key, ctc]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Row gutter={16} style={{ marginBottom: 16 }}>
      <Col xs={24} md={8}>
        <Card size="small" style={{ background: '#f0f6ff', borderColor: '#cfe0ff' }}>
          <Statistic title="Students eligible right now" value={p?.eligibleCount ?? '…'} suffix={p ? `of ${p.total}` : ''} loading={loading} valueStyle={{ color: '#1a56db' }} />
          <Typography.Text type="secondary">Limited to the graduation batches from step 1. Updates as you change the rules.</Typography.Text>
        </Card>
      </Col>
      <Col xs={24} md={10}>
        <Card size="small" title="Why students are excluded" styles={{ body: { maxHeight: 120, overflow: 'auto' } }}>
          {p && Object.keys(p.breakdown).length ? Object.entries(p.breakdown).sort((a, b) => b[1] - a[1]).map(([r, n]) => <div key={r}><Tag>{n}</Tag>{r.replace(/#/g, '…')}</div>) : <Typography.Text type="secondary">No exclusions</Typography.Text>}
        </Card>
      </Col>
      <Col xs={24} md={6}>
        <Card size="small" title="Start from a saved rule">
          <LookupSelect resource="eligibility-rules" placeholder="Choose a rule" onChange={async (rid) => {
            if (!rid) return;
            const rule = await R.get('eligibility-rules', rid);
            form.setFieldsValue({ eligibility: toForm({ fields: [] }, rule.criteria) });
            message.success(`Applied "${rule.name}"`);
          }} />
        </Card>
      </Col>
    </Row>
  );
}

// Step 7 — rounds: add, remove, reorder; last round is final
function RoundsEditor() {
  return (
    <Form.List name="rounds">
      {(fields, { add, remove, move }) => (
        <>
          <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Add the selection rounds in order. Qualified students move to the next round automatically when you publish results. The last round is the final round." />
          {fields.map(({ key, name }, i) => (
            <Card key={key} size="small" style={{ marginBottom: 12 }} title={<Space><Tag color="blue">Round {i + 1}</Tag>{i === fields.length - 1 && <Tag color="green">Final round</Tag>}</Space>}
              extra={<Space>
                <Button size="small" icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move up" />
                <Button size="small" icon={<ArrowDownOutlined />} disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} aria-label="Move down" />
                <Button size="small" danger icon={<DeleteOutlined />} onClick={() => remove(name)} aria-label="Remove round" />
              </Space>}>
              <Row gutter={12}>
                <Col xs={24} md={8}><Form.Item name={[name, 'name']} label="Round Name" rules={[{ required: true, message: 'Name the round' }]}><Input /></Form.Item></Col>
                <Col xs={24} md={8}><Form.Item name={[name, 'type']} label="Round Type" rules={[{ required: true }]}><Select options={opts(O.roundType)} showSearch /></Form.Item></Col>
                <Col xs={24} md={8}><Form.Item name={[name, 'mode']} label="Round Mode"><Select options={opts(['Physical', 'Online'])} /></Form.Item></Col>
                <Col xs={12} md={6}><Form.Item name={[name, 'date']} label="Round Date"><DatePicker format="DD MMM YYYY" style={{ width: '100%' }} /></Form.Item></Col>
                <Col xs={12} md={4}><Form.Item name={[name, 'startTime']} label="Start"><TimePicker format="HH:mm" minuteStep={5} style={{ width: '100%' }} /></Form.Item></Col>
                <Col xs={12} md={4}><Form.Item name={[name, 'endTime']} label="End"><TimePicker format="HH:mm" minuteStep={5} style={{ width: '100%' }} /></Form.Item></Col>
                <Col xs={12} md={5}><Form.Item name={[name, 'resultType']} label="Result Type"><Select options={opts(O.resultType)} /></Form.Item></Col>
                <Col xs={12} md={5}><Form.Item name={[name, 'shortlistMethod']} label="Shortlisting"><Select options={[{ label: 'Auto by cutoff', value: 'Auto' }, { label: 'Manual', value: 'Manual' }]} /></Form.Item></Col>
                <Col xs={12} md={6}><Form.Item name={[name, 'maxScore']} label="Maximum Score"><InputNumber min={1} style={{ width: '100%' }} /></Form.Item></Col>
                <Col xs={12} md={6}><Form.Item name={[name, 'cutoffScore']} label="Cutoff Score" tooltip="Students scoring at or above this qualify automatically"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item></Col>
                <Col xs={12} md={6}><Form.Item name={[name, 'evaluator']} label="Evaluator"><Input /></Form.Item></Col>
                <Col xs={12} md={6}><Form.Item name={[name, 'venue']} label="Venue / Link"><Input /></Form.Item></Col>
              </Row>
            </Card>
          ))}
          <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ name: '', type: 'Technical Interview', mode: 'Physical', maxScore: 100, cutoffScore: 50, resultType: 'Score Based', shortlistMethod: 'Auto' })}>Add round</Button>
        </>
      )}
    </Form.List>
  );
}

function DrivePreview({ open, onClose, values: v }) {
  const [company, setCompany] = useState(null);
  useEffect(() => { if (open && v?.company) R.get('companies', v.company).then(setCompany).catch(() => {}); }, [open, v?.company]);
  if (!open) return null;
  return (
    <Modal open={open} onCancel={onClose} footer={null} width={720} title="Student view preview">
      <Typography.Title level={4} style={{ marginTop: 0 }}>{company?.name} – {v.jobRole}</Typography.Title>
      <Space wrap style={{ marginBottom: 12 }}><Tag>{v.recruitmentType}</Tag><Tag>{v.workMode}</Tag><Tag>{v.jobLocation}</Tag><Tag color="green">{v.package?.ctcType === 'Range' ? `${lpa(v.package?.minCtc)} – ${lpa(v.package?.maxCtc)}` : lpa(v.package?.annualCtc)}</Tag></Space>
      <Typography.Paragraph>{v.description}</Typography.Paragraph>
      <Divider orientation="left" plain>Schedule</Divider>
      <p>Drive date: <b>{fmtDate(v.schedule?.driveDate)}</b> · Reporting {dayjs.isDayjs(v.schedule?.reportingTime) ? v.schedule.reportingTime.format('HH:mm') : v.schedule?.reportingTime} · Register by <b>{fmtDate(v.schedule?.registrationEnd)}</b></p>
      <Divider orientation="left" plain>Selection process</Divider>
      <List size="small" dataSource={v.rounds || []} renderItem={(r, i) => <List.Item>{i + 1}. {r.name} <Tag>{r.type}</Tag></List.Item>} />
      <Divider orientation="left" plain>Instructions</Divider>
      <p>{v.instructions?.student}</p>
      <p>Dress code: {v.instructions?.dressCode || '—'} · Carry: {v.instructions?.documentsToCarry || '—'}</p>
    </Modal>
  );
}

export { STEPS };
