import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, Table, Row, Col, Skeleton, Segmented, Calendar, Badge, List, Typography, Tag, Space, Button, DatePicker, Empty } from 'antd';
import dayjs from 'dayjs';
import { api, showError } from '../../api';
import { PageHeader, Kpi, KpiGrid, StatusTag, LookupSelect, driveLabel } from '../../components/ui';
import { BarCard, LineCard } from '../../components/Charts';
import DataTable, { col } from '../../components/DataTable';
import AnalyticsFilters from '../shared/Filters';
import { DeliveryDrawer } from '../tpo/System';
import { fmtDate, lpa, studentName, OPTIONS, fmtDateTime } from '../../utils';
import { useAuth } from '../../auth';

/** Page 37 */
export function DepartmentAnalytics({ portal = 'admin' }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const [f, setF] = useState({});
  const [d, setD] = useState(null);
  useEffect(() => { setD(null); api.get('/analytics/departments', { params: f }).then((r) => setD(r.data)).catch(showError); }, [JSON.stringify(f)]); // eslint-disable-line react-hooks/exhaustive-deps
  const k = d?.kpis || {};
  return (
    <>
      <PageHeader title="Department Placement Analytics" subtitle={['HOD', 'Department Placement Coordinator'].includes(user?.role) ? 'Your department' : 'Compare departments. Click a row for the full department view.'} />
      <AnalyticsFilters value={f} onChange={setF} show={['academicYear', 'graduationYear', 'department', 'program', 'batch']} />
      {!d ? <Skeleton active /> : <>
        <KpiGrid>
          <Kpi title="Total Students" value={k.totalStudents} /><Kpi title="Eligible" value={k.eligibleStudents} /><Kpi title="Registered" value={k.registeredStudents} /><Kpi title="Appeared" value={k.appeared} />
          <Kpi title="Final Selected" value={k.finalSelected} /><Kpi title="Unique Placed" value={k.uniquePlaced} color="#2f9e44" /><Kpi title="Unplaced" value={k.unplaced} color="#e8590c" /><Kpi title="Placement %" value={k.placementPercentage} suffix="%" color="#1a56db" />
        </KpiGrid>
        <Card size="small" style={{ marginTop: 16 }}>
          <Table size="small" rowKey="id" dataSource={d.rows} pagination={false} scroll={{ x: 'max-content' }} onRow={(r) => ({ onClick: () => nav(`/${portal}/departments/${r.id}`), style: { cursor: 'pointer' } })}
            columns={[{ title: 'Department', dataIndex: 'department', render: (v) => <a>{v}</a> }, { title: 'Total', dataIndex: 'totalStudents' }, { title: 'Eligible', dataIndex: 'eligible' }, { title: 'Registered', dataIndex: 'registered' }, { title: 'Appeared', dataIndex: 'appeared' }, { title: 'Shortlisted', dataIndex: 'shortlisted' }, { title: 'Final Selected', dataIndex: 'finalSelected' }, { title: 'Unique Placed', dataIndex: 'uniquePlaced' }, { title: 'Unplaced', dataIndex: 'unplaced' }, { title: 'Placement %', dataIndex: 'placementPercentage', render: (v) => <b>{v}%</b>, sorter: (a, b) => a.placementPercentage - b.placementPercentage }, { title: 'Highest', dataIndex: 'highestPackage', render: lpa }, { title: 'Average', dataIndex: 'averagePackage', render: lpa }, { title: 'Offers', dataIndex: 'totalOffers' }]} />
        </Card>
        <Row gutter={16} style={{ marginTop: 16 }}><Col xs={24} lg={12}><BarCard title="Placement % by department" data={d.charts.departmentWise} x="department" y="percentage" suffix="%" name="Placement %" horizontal /></Col><Col xs={24} lg={12}><BarCard title="Package distribution" data={d.charts.packageDistribution} x="range" y="count" name="Students" /></Col></Row>
      </>}
    </>
  );
}

export function DepartmentDetail({ portal = 'admin' }) {
  const { id } = useParams();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [dept, setDept] = useState(null);
  useEffect(() => {
    api.get(`/analytics/departments/${id}`).then((r) => setD(r.data)).catch(showError);
    api.get(`/r/departments/${id}`).then((r) => setDept(r.data)).catch(() => {});
  }, [id]);
  if (!d) return <Skeleton active />;
  const k = d.kpis;
  return (
    <>
      <PageHeader crumbs={[{ label: 'Department Analytics', to: `/${portal}/departments` }, { label: dept?.name || 'Department' }]} title={dept?.name || 'Department'} subtitle={dept?.hodName && `HOD: ${dept.hodName}`} />
      <KpiGrid>
        <Kpi title="Students" value={k.totalStudents} /><Kpi title="Eligible" value={k.eligibleStudents} /><Kpi title="Placed" value={k.uniquePlaced} color="#2f9e44" /><Kpi title="Unplaced" value={k.unplaced} color="#e8590c" />
        <Kpi title="Placement %" value={k.placementPercentage} suffix="%" /><Kpi title="Highest" value={k.highestPackage} suffix="LPA" /><Kpi title="Average" value={k.averagePackage} suffix="LPA" /><Kpi title="Offers" value={k.totalOffers} />
      </KpiGrid>
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}><BarCard title="Placement trend by graduation year" data={d.charts.yearWise} x="year" y="percentage" suffix="%" name="Placement %" /></Col>
        <Col xs={24} lg={12}><BarCard title="Company-wise hiring" data={d.companies.map((c) => ({ company: c.company, count: c.finalSelected }))} x="company" y="count" name="Selected" horizontal /></Col>
        <Col xs={24} lg={12}><BarCard title="Offer acceptance" data={d.offerAcceptance} x="status" y="count" name="Offers" horizontal /></Col>
        <Col xs={24} lg={12}><BarCard title="Package distribution" data={d.charts.packageDistribution} x="range" y="count" name="Students" /></Col>
        <Col xs={24} lg={12}><Card size="small" title={`Placed students (${d.placed.length})`}><Table size="small" rowKey="_id" dataSource={d.placed} pagination={{ pageSize: 8 }} onRow={(r) => ({ onClick: () => nav(`/${portal}/students/${r.student}`), style: { cursor: 'pointer' } })} columns={[{ title: 'Student', render: (_, r) => `${r.studentInfo?.rollNumber} · ${studentName(r.studentInfo)}` }, { title: 'Company', dataIndex: ['company', 'name'] }, { title: 'Role', dataIndex: 'jobRole' }, { title: 'CTC', dataIndex: 'annualCtc', render: lpa }]} /></Card></Col>
        <Col xs={24} lg={12}><Card size="small" title={`Unplaced students (${d.unplaced.length})`}><Table size="small" rowKey="_id" dataSource={d.unplaced} pagination={{ pageSize: 8 }} onRow={(r) => ({ onClick: () => nav(`/${portal}/students/${r._id}`), style: { cursor: 'pointer' } })} columns={[{ title: 'Roll No.', dataIndex: 'rollNumber' }, { title: 'Student', render: (_, r) => studentName(r) }, { title: 'CGPA', dataIndex: 'cgpa' }, { title: 'Status', dataIndex: 'placementStatus', render: (v) => <StatusTag value={v} /> }]} /></Card></Col>
      </Row>
    </>
  );
}

/** Page 38 */
export function CompanyAnalytics({ portal = 'admin' }) {
  const nav = useNavigate();
  const [f, setF] = useState({});
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/analytics/companies', { params: f }).then((r) => setRows(r.data.rows)).catch(showError); }, [JSON.stringify(f)]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageHeader title="Company Recruitment Analytics" subtitle="Click a company to drill into its drives, departments, students and packages." />
      <AnalyticsFilters value={f} onChange={setF} show={['academicYear', 'department', 'batch', 'driveType']} />
      <Card size="small">
        <Table size="small" rowKey="id" loading={!rows} dataSource={rows || []} scroll={{ x: 'max-content' }} pagination={{ pageSize: 20 }} onRow={(r) => ({ onClick: () => nav(`/${portal}/companies/${r.id}`), style: { cursor: 'pointer' } })}
          columns={[{ title: 'Company', dataIndex: 'company', render: (v) => <a>{v}</a> }, { title: 'Industry', dataIndex: 'industry' }, { title: 'Drives', dataIndex: 'totalDrives' }, { title: 'Eligible', dataIndex: 'totalEligible' }, { title: 'Registered', dataIndex: 'registered' }, { title: 'Appeared', dataIndex: 'appeared' }, { title: 'Round-wise qualified', dataIndex: 'roundWiseQualified' }, { title: 'Final Selected', dataIndex: 'finalSelected', sorter: (a, b) => a.finalSelected - b.finalSelected }, { title: 'Offers', dataIndex: 'totalOffers' }, { title: 'Accepted', dataIndex: 'acceptedOffers' }, { title: 'Joined', dataIndex: 'joined' }, { title: 'Highest', dataIndex: 'highestPackage', render: lpa, sorter: (a, b) => a.highestPackage - b.highestPackage }, { title: 'Average', dataIndex: 'averagePackage', render: lpa }]} />
      </Card>
    </>
  );
}

/** Page 40 — schedule (daily / weekly / monthly / calendar) */
export function Schedule({ portal = 'admin' }) {
  const nav = useNavigate();
  const [view, setView] = useState('Weekly');
  const [anchor, setAnchor] = useState(dayjs());
  const [events, setEvents] = useState([]);
  const range = view === 'Daily' ? [anchor.startOf('day'), anchor.endOf('day')] : view === 'Weekly' ? [anchor.startOf('week'), anchor.endOf('week')] : [anchor.startOf('month').subtract(7, 'day'), anchor.endOf('month').add(7, 'day')];
  useEffect(() => { api.get('/analytics/schedule', { params: { from: range[0].toISOString(), to: range[1].toISOString() } }).then((r) => setEvents(r.data)).catch(showError); }, [view, anchor.format('YYYY-MM-DD')]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = (d) => events.filter((e) => dayjs(e.date).isSame(d, 'day'));
  const step = view === 'Daily' ? 'day' : view === 'Weekly' ? 'week' : 'month';
  return (
    <>
      <PageHeader title="Placement Schedule" subtitle="Drives and rounds by day. Click an event to open its drive."
        extra={<><Button onClick={() => setAnchor((a) => a.subtract(1, step))}>‹</Button><DatePicker value={anchor} onChange={(v) => v && setAnchor(v)} allowClear={false} /><Button onClick={() => setAnchor((a) => a.add(1, step))}>›</Button><Button onClick={() => setAnchor(dayjs())}>Today</Button><Segmented value={view} onChange={setView} options={['Daily', 'Weekly', 'Monthly', 'Calendar']} /></>} />
      {view === 'Calendar' ? (
        <Card size="small"><Calendar value={anchor} onPanelChange={(v) => setAnchor(v)} onSelect={(v, info) => { if (info.source === 'date') { setAnchor(v); setView('Daily'); } }} cellRender={(d, info) => info.type === 'date' && <div>{on(d).slice(0, 3).map((e) => <Badge key={e._id + e.type} status={e.type === 'Drive' ? 'processing' : 'warning'} text={<span style={{ fontSize: 11 }}>{e.company}{e.round ? ` · ${e.round}` : ''}</span>} />)}{on(d).length > 3 && <Typography.Text type="secondary" style={{ fontSize: 11 }}>+{on(d).length - 3} more</Typography.Text>}</div>} /></Card>
      ) : (
        <Card size="small">
          {events.length === 0 ? <Empty description="Nothing scheduled in this period" /> : (
            <Table size="small" rowKey={(e) => e._id + e.type} dataSource={events} pagination={false} scroll={{ x: 'max-content' }} onRow={(e) => ({ onClick: () => nav(`/${portal}/drives/${e.drive}`), style: { cursor: 'pointer' } })}
              columns={[{ title: 'Date', dataIndex: 'date', render: (v) => dayjs(v).format('ddd, DD MMM') }, { title: 'Time', render: (_, e) => [e.start, e.end].filter(Boolean).join('–') || '—' }, { title: 'Type', dataIndex: 'type', render: (v) => <Tag color={v === 'Drive' ? 'blue' : 'gold'}>{v}</Tag> }, { title: 'Company', dataIndex: 'company' }, { title: 'Role', dataIndex: 'role' }, { title: 'Round', dataIndex: 'round' }, { title: 'Venue', dataIndex: 'venue' }, { title: 'Room', dataIndex: 'room' }, { title: 'Candidates', dataIndex: 'candidates' }, { title: 'Coordinator', dataIndex: 'coordinator' }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }]} />
          )}
        </Card>
      )}
    </>
  );
}

/** Page 41 — published round results only */
export function RoundResultsView() {
  return (
    <>
      <PageHeader title="Round Results" subtitle="Only results published by the TPO Office are shown." />
      <DataTable resource="results" exportTitle="Round results" defaultSort="-publishedAt"
        columns={[col('Student', 'student.rollNumber', { render: (_, r) => `${r.student?.rollNumber} · ${studentName(r.student)}` }), col('Department', 'student.department.code'), col('Company', 'drive.company.name'), col('Drive', 'drive.code'), col('Round', 'round.name'), col('Attendance', 'attendance', { render: (v) => <StatusTag value={v} /> }), col('Score', 'score', { render: (v, r) => (v != null ? `${v}/${r.maxScore}` : '—') }), col('%', 'percentage'), col('Result', 'result', { render: (v) => <StatusTag value={v} /> }), col('Qualified', 'shortlistStatus', { render: (v) => <StatusTag value={v === 'Selected' ? 'Yes' : 'No'} /> }), col('Next round', 'nextRound', { render: (v, r) => (r.shortlistStatus === 'Selected' ? (v ? 'Yes' : 'Final selection') : '—') }), col('Published', 'publishedAt', { render: fmtDate })]}
        filters={[{ name: 'drive', label: 'Drive', type: 'lookup', resource: 'drives', render: driveLabel }, { name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }, { name: 'result', label: 'Result', options: ['Qualified', 'Not Qualified', 'Absent', 'On Hold'] }]} />
    </>
  );
}

/** Page 42 */
export function OfferOverview() {
  const [k, setK] = useState(null);
  useEffect(() => { api.get('/analytics/dashboard').then((r) => setK(r.data)).catch(showError); }, []);
  const offers = k?.charts?.offersStatus || [];
  const n = (s) => offers.find((o) => o.status === s)?.count || 0;
  return (
    <>
      <PageHeader title="Offer & Placement Overview" />
      {!k ? <Skeleton active /> : (
        <>
          <Typography.Title level={5}>Offers</Typography.Title>
          <KpiGrid><Kpi title="Total offers" value={k.kpis.totalOffers} /><Kpi title="Accepted" value={n('Accepted')} color="#2f9e44" /><Kpi title="Declined" value={n('Declined')} color="#e03131" /><Kpi title="Pending" value={n('Pending')} color="#e8590c" /><Kpi title="Revoked" value={n('Revoked')} /></KpiGrid>
          <Typography.Title level={5} style={{ marginTop: 16 }}>Placements</Typography.Title>
          <KpiGrid><Kpi title="Unique placed" value={k.kpis.uniquePlaced} color="#2f9e44" /><Kpi title="Highest" value={k.kpis.highestPackage} suffix="LPA" /><Kpi title="Average" value={k.kpis.averagePackage} suffix="LPA" /><Kpi title="Lowest" value={k.kpis.lowestPackage} suffix="LPA" /><Kpi title="Placement %" value={k.kpis.placementPercentage} suffix="%" /></KpiGrid>
        </>
      )}
      <div style={{ height: 16 }} />
      <DataTable resource="offers" exportTitle="Offers" storageKey="adm-offers"
        columns={[col('Student', 'student.rollNumber', { render: (_, r) => `${r.student?.rollNumber} · ${studentName(r.student)}` }), col('Department', 'student.department.code'), col('Company', 'company.name'), col('Role', 'jobRole'), col('CTC', 'salary.annualCtc', { render: lpa, sorter: true }), col('Offer date', 'offerDate', { render: fmtDate }), col('Acceptance', 'status', { render: (v) => <StatusTag value={v} /> }), col('Joining', 'joiningStatus', { render: (v) => <StatusTag value={v} /> })]}
        filters={[{ name: 'status', label: 'Status', options: OPTIONS.offerStatus, multiple: true }, { name: 'company', label: 'Company', type: 'lookup', resource: 'companies' }, { name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }]} />
    </>
  );
}

/** Page 43 */
export function NotificationsView() {
  const [deliv, setDeliv] = useState(null);
  return (
    <>
      <PageHeader title="Notifications" subtitle="View-only history of messages sent to students." />
      <DataTable resource="notifications" exportTitle="Notifications" onRowClick={setDeliv}
        columns={[col('Notification', 'title', { render: (v) => <a>{v}</a> }), col('Company', 'company.name'), col('Drive', 'drive.code'), col('Round', 'round.name'), col('Category', 'category'), col('Date', 'createdAt', { render: fmtDateTime }), col('Recipients', 'recipientCount'), col('Channel', 'channels', { render: (v) => (v || []).join(', ') }), col('Status', 'status', { render: (v) => <StatusTag value={v} /> })]}
        rowActions={(r) => [{ key: 'v', label: 'View delivery details', onClick: () => setDeliv(r) }]}
        filters={[{ name: 'category', label: 'Category', options: OPTIONS.notifyCategory }]} />
      <DeliveryDrawer notification={deliv} onClose={() => setDeliv(null)} />
    </>
  );
}
