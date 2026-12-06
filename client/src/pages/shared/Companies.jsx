import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Form, Space, Card, Tabs, Table, Skeleton, Row, Col, Typography, message, Alert } from 'antd';
import { UploadOutlined, PlusOutlined, EditOutlined, HistoryOutlined, ThunderboltOutlined } from '@ant-design/icons';
import CrudPage from '../../components/CrudPage';
import ImportWizard from '../../components/ImportWizard';
import { StatusTag, PageHeader, Descr, CompanyAvatar, Kpi, KpiGrid } from '../../components/ui';
import { col } from '../../components/DataTable';
import { SchemaForm, toForm, fromForm } from '../../components/FormFields';
import { BarCard } from '../../components/Charts';
import { companySchema } from '../../config/schemas';
import { api, R, showError, errMsg } from '../../api';
import { OPTIONS, fmtDate, lpa, studentName } from '../../utils';
import { useAuth } from '../../auth';

/** Page 8 (Company List) and Page 35 (Admin Company Directory) */
export function CompanyList({ portal = 'tpo' }) {
  const nav = useNavigate();
  const { can } = useAuth();
  const [imp, setImp] = useState(false);
  const [k, setK] = useState(0);
  const [stats, setStats] = useState({});
  const tpo = portal === 'tpo';
  useEffect(() => {
    api.get('/analytics/companies').then((r) => setStats(Object.fromEntries(r.data.rows.map((x) => [x.id, x])))).catch(() => {});
  }, []);
  const s = (r) => stats[r._id] || {};
  return (
    <>
      <CrudPage
        key={k} title={tpo ? 'Companies' : 'Company Directory'} subtitle={tpo ? 'Recruiters, their contacts and hiring history.' : 'View-only directory of recruiting companies.'}
        resource="companies" module="companies" readOnly={!tpo} defaultSort="name"
        columns={[
          col('', 'logo', { width: 52, export: false, render: (_, r) => <CompanyAvatar name={r.name} logo={r.logo} size={32} /> }),
          col('Company', 'name', { sorter: true, render: (v) => <a>{v}</a> }), tpo && col('Code', 'code'), col('Industry', 'industry'), col('Type', 'companyType'),
          col('Website', 'website', { render: (v) => v && <a href={v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{v.replace(/^https?:\/\/(www\.)?/, '')}</a> }),
          col('HR Contact', 'hr.name'), col('HR Email', 'hr.email'), tpo && col('HR Mobile', 'hr.mobile'),
          col('Drives', 'drives', { export: false, render: (_, r) => s(r).totalDrives || 0 }), col('Selected', 'sel', { export: false, render: (_, r) => s(r).finalSelected || 0 }),
          col('Highest Package', 'hp', { export: false, render: (_, r) => lpa(s(r).highestPackage || null) }),
          !tpo && col('Average Package', 'ap', { export: false, render: (_, r) => lpa(s(r).averagePackage || null) }),
          tpo && col('Last Visit', 'internal.lastVisitDate', { render: fmtDate }), tpo && col('Relationship', 'internal.relationshipStatus', { render: (v) => <StatusTag value={v} /> }),
          col('Status', 'status', { render: (v) => <StatusTag value={v} /> }),
        ].filter(Boolean)}
        filters={[{ name: 'industry', label: 'Industry', options: OPTIONS.industry }, { name: 'companyType', label: 'Company type', options: OPTIONS.companyType }, tpo && { name: 'internal.relationshipStatus', label: 'Relationship', options: OPTIONS.relationshipStatus }, { name: 'status', label: 'Status', options: ['Active', 'Archived'] }].filter(Boolean)}
        onRowClick={(r) => nav(`/${portal}/companies/${r._id}`)}
        toolbar={tpo && can('companies', 'create') && <><Button icon={<UploadOutlined />} onClick={() => setImp(true)}>Import</Button><Button type="primary" icon={<PlusOutlined />} onClick={() => nav('/tpo/companies/new')}>Add company</Button></>}
        rowActions={tpo ? (r, load) => [
          { key: 'edit2', label: 'Edit', icon: <EditOutlined />, onClick: () => nav(`/tpo/companies/${r._id}/edit`) },
          { key: 'drive', label: 'Create drive', icon: <ThunderboltOutlined />, onClick: () => nav(`/tpo/drives/new?company=${r._id}`) },
          { key: 'hist', label: 'View history', icon: <HistoryOutlined />, onClick: () => nav(`/tpo/companies/${r._id}?tab=history`) },
          { key: 'arch', label: r.status === 'Archived' ? 'Restore' : 'Archive', onClick: async () => { await R.update('companies', r._id, { status: r.status === 'Archived' ? 'Active' : 'Archived' }); load(); } },
        ] : undefined}
      />
      <ImportWizard open={imp} onClose={() => setImp(false)} title="Import companies" endpoint="/tpo/import/companies" templateUrl="/tpo/import/companies/template" onDone={() => setK((x) => x + 1)} />
    </>
  );
}

/** Page 9: Add / Edit Company — full page, 5 sections */
export function CompanyForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [dupe, setDupe] = useState(null);
  useEffect(() => {
    if (id) R.get('companies', id).then((c) => form.setFieldsValue(toForm(companySchema, c))).catch(showError);
    else form.setFieldsValue({ status: 'Active', address: { country: 'India' }, internal: { relationshipStatus: 'New' } });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const checkDupe = async (name) => {
    if (!name || id) return setDupe(null);
    const r = await R.list('companies', { search: name, pageSize: 3 });
    setDupe(r.items.length ? r.items.map((c) => c.name).join(', ') : null);
  };
  const save = async () => {
    try { await form.validateFields(); } catch { message.warning('Please fix the highlighted fields.'); return; }
    setBusy(true); setError(null);
    try {
      const data = fromForm(companySchema, form.getFieldsValue(true));
      const c = id ? await R.update('companies', id, data) : await R.create('companies', data);
      message.success('Company saved');
      nav(`/tpo/companies/${c._id}`);
    } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  };
  return (
    <>
      <PageHeader crumbs={[{ label: 'Companies', to: '/tpo/companies' }, { label: id ? 'Edit' : 'New company' }]} title={id ? 'Edit company' : 'Add company'} extra={<><Button onClick={() => nav(-1)}>Cancel</Button><Button type="primary" loading={busy} onClick={save}>Save company</Button></>} />
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      {dupe && <Alert type="warning" showIcon message={`Similar companies already exist: ${dupe}`} description="Check that you are not adding a duplicate." style={{ marginBottom: 12 }} />}
      <Form form={form} layout="vertical" requiredMark="optional" onValuesChange={(ch) => { if ('name' in ch) checkDupe(ch.name); }}>
        <SchemaForm schema={companySchema} />
      </Form>
    </>
  );
}

/** Page 10 (Company Details) and Admin company detail tabs */
export function CompanyDetails({ portal = 'tpo' }) {
  const { id } = useParams();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const tpo = portal === 'tpo';
  useEffect(() => { api.get(`/analytics/companies/${id}`).then((r) => setD(r.data)).catch(showError); }, [id]);
  if (!d) return <Skeleton active />;
  const c = d.company;
  const T = (rows, columns, onRow) => <Table size="small" rowKey={(r, i) => r._id || i} dataSource={rows} columns={columns} pagination={{ pageSize: 10, hideOnSinglePage: true }} scroll={{ x: 'max-content' }} onRow={onRow ? (r) => ({ onClick: () => onRow(r), style: { cursor: 'pointer' } }) : undefined} />;
  const sm = d.summary || {};
  const tabs = [
    { key: 'overview', label: 'Overview', children: (
      <>
        <KpiGrid>
          <Kpi title="Drives" value={sm.totalDrives || 0} /><Kpi title="Registered" value={sm.registered || 0} /><Kpi title="Selected" value={sm.finalSelected || 0} />
          <Kpi title="Offers" value={sm.totalOffers || 0} /><Kpi title="Joined" value={sm.joined || 0} /><Kpi title="Highest" value={sm.highestPackage || 0} suffix="LPA" /><Kpi title="Average" value={sm.averagePackage || 0} suffix="LPA" />
        </KpiGrid>
        <Typography.Paragraph style={{ marginTop: 16 }}>{c.description || c.profile?.overview || 'No description added.'}</Typography.Paragraph>
      </>
    ) },
    { key: 'profile', label: 'Company profile', children: <Descr items={[['Industry', c.industry], ['Type', c.companyType], ['Sector', c.profile?.sector], ['Employees', c.profile?.employeeSize], ['Established', c.profile?.establishedYear], ['Website', c.website && <a href={c.website} target="_blank" rel="noreferrer">{c.website}</a>], ['Careers page', c.careersPage && <a href={c.careersPage} target="_blank" rel="noreferrer">Open</a>], ['LinkedIn', c.profile?.linkedin && <a href={c.profile.linkedin} target="_blank" rel="noreferrer">Open</a>], ['Address', [c.address?.line, c.address?.city, c.address?.state, c.address?.country].filter(Boolean).join(', ')]]} /> },
    { key: 'contact', label: 'Contact details', children: <Descr items={[['HR Name', c.hr?.name], ['Designation', c.hr?.designation], ['Email', c.hr?.email], ['Mobile', c.hr?.mobile], ['Alternate contact', c.hr?.altName], ['Alternate email', c.hr?.altEmail], ['Alternate mobile', c.hr?.altMobile]]} /> },
    { key: 'drives', label: 'Placement drives', children: T(d.drives, [{ title: 'Drive', dataIndex: 'code' }, { title: 'Role', dataIndex: 'role' }, { title: 'Date', dataIndex: 'date', render: fmtDate }, { title: 'CTC', dataIndex: 'ctc', render: lpa }, { title: 'Selected', dataIndex: 'selected' }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }], (r) => nav(`/${portal}/drives/${r._id}`)) },
    { key: 'history', label: 'Recruitment history', children: <Row gutter={16}><Col xs={24} lg={12}>{T(d.departments, [{ title: 'Department', dataIndex: 'department' }, { title: 'Selected', dataIndex: 'finalSelected' }, { title: 'Placed', dataIndex: 'uniquePlaced' }])}</Col><Col xs={24} lg={12}><BarCard title="Package distribution" data={d.packages} x="range" y="count" name="Offers" height={200} /></Col></Row> },
    { key: 'students', label: 'Students selected', children: T(d.students, [{ title: 'Roll No.', render: (_, r) => r.studentInfo?.rollNumber }, { title: 'Student', render: (_, r) => studentName(r.studentInfo) }, { title: 'Department', render: (_, r) => r.studentInfo?.department?.code }, { title: 'Role', dataIndex: 'jobRole' }, { title: 'CTC', dataIndex: 'ctc', render: lpa }], (r) => nav(`/${portal}/students/${r.student}`)) },
    { key: 'offers', label: 'Offers', children: T(d.offers, [{ title: 'Offer', dataIndex: 'offerId' }, { title: 'Student', render: (_, r) => studentName(r.studentInfo) }, { title: 'Role', dataIndex: 'jobRole' }, { title: 'CTC', render: (_, r) => lpa(r.salary?.annualCtc) }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }]) },
    { key: 'packages', label: 'Placement packages', children: T(d.drives, [{ title: 'Drive', dataIndex: 'code' }, { title: 'Role', dataIndex: 'role' }, { title: 'CTC', dataIndex: 'ctc', render: lpa }]) },
    ...(tpo ? [
      { key: 'notes', label: 'TPO notes', children: <Descr columns={2} items={[['Relationship status', <StatusTag value={c.internal?.relationshipStatus} />], ['Relationship manager', c.internal?.relationshipManager], ['Internal notes', c.internal?.notes]]} /> },
      { key: 'docs', label: 'Documents', children: <Descr items={[['Brochure', c.profile?.brochure && <a href={c.profile.brochure} target="_blank" rel="noreferrer">Open</a>], ...(c.documents || []).map((x) => [x.name, <a href={x.file} target="_blank" rel="noreferrer">Open</a>])]} /> },
    ] : []),
  ];
  return (
    <>
      <PageHeader
        crumbs={[{ label: tpo ? 'Companies' : 'Company Directory', to: `/${portal}/companies` }, { label: c.name }]}
        title={<Space><CompanyAvatar name={c.name} logo={c.logo} size={44} />{c.name}<StatusTag value={c.status} /></Space>}
        subtitle={`${c.industry} · ${c.companyType}${c.address?.city ? ' · ' + c.address.city : ''}`}
        extra={tpo && <><Button icon={<EditOutlined />} onClick={() => nav(`/tpo/companies/${id}/edit`)}>Edit</Button><Button type="primary" icon={<ThunderboltOutlined />} onClick={() => nav(`/tpo/drives/new?company=${id}`)}>Create drive</Button></>}
      />
      <Card size="small"><Tabs defaultActiveKey={new URLSearchParams(window.location.search).get('tab') || 'overview'} items={tabs} /></Card>
    </>
  );
}
