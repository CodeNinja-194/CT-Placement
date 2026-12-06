import { useEffect, useState } from 'react';
import { Row, Col, Card, Table, Alert, Space, Button, Typography, Skeleton } from 'antd';
import { useNavigate } from 'react-router-dom';
import { PlusOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { api, showError } from '../../api';
import { PageHeader, Kpi, KpiGrid, StatusTag } from '../../components/ui';
import { BarCard, LineCard, FunnelCard, GroupedBarCard } from '../../components/Charts';
import AnalyticsFilters from './Filters';
import { fmtDate, lpa } from '../../utils';
import { useAuth } from '../../auth';

const T = ({ title, data, columns, onRow, extra }) => (
  <Card size="small" title={title} extra={extra} className="mini-table">
    <Table size="small" rowKey={(r, i) => r._id || i} dataSource={data} columns={columns} pagination={false} scroll={{ x: 'max-content' }} locale={{ emptyText: 'Nothing to show' }} onRow={onRow ? (r) => ({ onClick: () => onRow(r), style: { cursor: 'pointer' } }) : undefined} />
  </Card>
);

/** TPO Dashboard (page 1) and Admin Dashboard (page 33) */
export default function Dashboard({ portal = 'tpo' }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [filters, setFilters] = useState({});
  const [d, setD] = useState(null);
  const base = `/${portal}`;

  useEffect(() => {
    setD(null);
    api.get('/analytics/dashboard', { params: filters }).then((r) => setD(r.data)).catch(showError);
  }, [JSON.stringify(filters)]); // eslint-disable-line react-hooks/exhaustive-deps

  const k = d?.kpis || {};
  const c = d?.charts || {};
  const t = d?.tables || {};
  const tpo = portal === 'tpo';
  const goDrive = (r) => nav(`${base}/drives/${r.drive || r._id}`);

  return (
    <>
      <PageHeader
        title={tpo ? 'TPO Dashboard' : 'Placement Dashboard'}
        subtitle={`Welcome back, ${(user?.fullName || '').replace(/^(Dr|Prof|Mr|Mrs|Ms)\.?\s+/i, '').split(' ')[0]}. ${['HOD', 'Department Placement Coordinator'].includes(user?.role) ? 'Showing your department only.' : ''}`}
        extra={tpo && <Button type="primary" icon={<PlusOutlined />} onClick={() => nav('/tpo/drives/new')}>Create drive</Button>}
      />
      <AnalyticsFilters value={filters} onChange={setFilters} show={tpo ? ['academicYear', 'graduationYear', 'department', 'program', 'batch', 'company', 'driveType', 'placementType', 'driveStatus', 'placementStatus'] : ['academicYear', 'graduationYear', 'department', 'program', 'batch', 'company', 'driveType']} />
      {tpo && t.attention?.length > 0 && (
        <Space direction="vertical" style={{ width: '100%', marginBottom: 16 }}>
          {t.attention.map((a) => <Alert key={a.text} type={a.type} showIcon message={a.text} action={<Button size="small" type="link" onClick={() => nav(a.link)}>Open <ArrowRightOutlined /></Button>} />)}
        </Space>
      )}
      {!d ? <Skeleton active paragraph={{ rows: 10 }} /> : (
        <>
          <KpiGrid>
            <Kpi title="Total Students" value={k.totalStudents} onClick={() => nav(`${base}/students`)} />
            <Kpi title="Placement Eligible" value={k.eligibleStudents} />
            <Kpi title="Registered Students" value={k.registeredStudents} hint={`${k.registered} registrations in total`} />
            <Kpi title="Students Appeared" value={k.appeared} />
            {tpo && <Kpi title="Students Shortlisted" value={k.shortlisted} />}
            <Kpi title="Final Selected" value={k.finalSelected} />
            <Kpi title="Unique Students Placed" value={k.uniquePlaced} color="#2f9e44" hint="Each student counted once, however many offers" />
            <Kpi title="Total Offers" value={k.totalOffers} />
            {tpo && <Kpi title="Companies" value={k.companies} onClick={() => nav('/tpo/companies')} />}
            {tpo && <Kpi title="Placement Drives" value={k.drives} onClick={() => nav('/tpo/drives')} />}
            <Kpi title="Highest Package" value={k.highestPackage} suffix="LPA" />
            {tpo && <Kpi title="Lowest Package" value={k.lowestPackage} suffix="LPA" />}
            <Kpi title="Average Package" value={k.averagePackage} suffix="LPA" />
            <Kpi title="Placement %" value={k.placementPercentage} suffix="%" color="#1a56db" hint="Unique placed ÷ eligible students" />
          </KpiGrid>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} lg={12}><FunnelCard title="Registration-to-selection funnel" data={c.funnel} /></Col>
            <Col xs={24} lg={12}><BarCard title="Department-wise placement %" data={c.departmentWise} x="department" y="percentage" name="Placement %" suffix="%" horizontal /></Col>
            <Col xs={24} lg={12}><BarCard title="Company-wise selections" data={c.companyWise} x="company" y="count" name="Selections" horizontal /></Col>
            <Col xs={24} lg={12}><BarCard title="Package distribution" data={c.packageDistribution} x="range" y="count" name="Students" /></Col>
            {tpo && <Col xs={24} lg={12}><BarCard title="Round-wise conversion" data={c.roundWise} x="round" y="rate" name="Qualified %" suffix="%" /></Col>}
            <Col xs={24} lg={12}><LineCard title="Monthly recruitment trend" data={c.monthly} x="month" y="offers" name="Offers" /></Col>
            <Col xs={24} lg={12}><BarCard title="Year-wise placement" data={c.yearWise} x="year" y="placed" name="Students placed" /></Col>
            <Col xs={24} lg={12}><BarCard title="Offers: accepted vs declined" data={c.offersStatus} x="status" y="count" name="Offers" horizontal /></Col>
            {tpo && <Col xs={24} lg={12}><BarCard title="On-campus vs off-campus" data={c.campus} x="type" y="count" name="Placements" horizontal /></Col>}
            <Col xs={24} lg={12}><BarCard title="Placed vs unplaced" data={c.placedVsUnplaced} x="label" y="count" name="Students" horizontal /></Col>
          </Row>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} xl={12}><T title="Upcoming placement drives" data={t.upcomingDrives} onRow={goDrive} columns={[{ title: 'Company', dataIndex: 'company' }, { title: 'Role', dataIndex: 'role' }, { title: 'Date', dataIndex: 'date', render: fmtDate }, { title: 'CTC', dataIndex: 'ctc', render: lpa }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }]} /></Col>
            <Col xs={24} xl={12}><T title={tpo ? "Today's schedule" : 'Upcoming interview schedule'} data={t.todaysSchedule} onRow={goDrive} columns={[{ title: 'Company', dataIndex: 'company' }, { title: 'Round', dataIndex: 'round' }, { title: 'Time', dataIndex: 'time' }, { title: 'Venue', dataIndex: 'venue' }, { title: 'Candidates', dataIndex: 'candidates' }]} /></Col>
            <Col xs={24} xl={12}><T title="Recent selections" data={t.recentSelections} columns={[{ title: 'Student', dataIndex: 'student' }, { title: 'Company', dataIndex: 'company' }, { title: 'Role', dataIndex: 'role' }, { title: 'CTC', dataIndex: 'ctc', render: lpa }]} /></Col>
            <Col xs={24} xl={12}><T title={tpo ? 'Latest offers' : 'Offers released'} data={t.latestOffers} columns={[{ title: 'Student', dataIndex: 'student' }, { title: 'Company', dataIndex: 'company' }, { title: 'CTC', dataIndex: 'ctc', render: lpa }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }]} /></Col>
            {tpo && <Col xs={24} xl={12}><T title="Pending results" data={t.pendingResults} onRow={(r) => nav(`/tpo/results?round=${r._id}`)} columns={[{ title: 'Company', dataIndex: 'company' }, { title: 'Round', dataIndex: 'round' }, { title: 'Date', dataIndex: 'date', render: fmtDate }, { title: 'Candidates', dataIndex: 'candidates' }]} /></Col>}
            {tpo && <Col xs={24} xl={12}><T title="Students awaiting offer" data={t.studentsAwaitingOffer} onRow={(r) => nav(`/tpo/selection?drive=${r.drive}`)} columns={[{ title: 'Student', dataIndex: 'student' }, { title: 'Company', dataIndex: 'company' }, { title: 'Role', dataIndex: 'role' }]} /></Col>}
            {!tpo && <Col xs={24} xl={12}><T title="Recent company visits" data={t.recentCompanyVisits} onRow={goDrive} columns={[{ title: 'Company', dataIndex: 'company' }, { title: 'Role', dataIndex: 'role' }, { title: 'Date', dataIndex: 'date', render: fmtDate }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }]} /></Col>}
            {!tpo && <Col xs={24} xl={12}><T title="Students placed" data={t.studentsPlaced} columns={[{ title: 'Student', dataIndex: 'student' }, { title: 'Company', dataIndex: 'company' }, { title: 'Role', dataIndex: 'role' }, { title: 'CTC', dataIndex: 'ctc', render: lpa }]} /></Col>}
            {!tpo && <Col xs={24}><T title="Department performance" data={t.departmentPerformance} extra={<Button type="link" onClick={() => nav('/admin/departments')}>Details</Button>} columns={[{ title: 'Department', dataIndex: 'department' }, { title: 'Eligible', dataIndex: 'eligible' }, { title: 'Placed', dataIndex: 'uniquePlaced' }, { title: 'Placement %', dataIndex: 'placementPercentage', render: (v) => `${v}%` }, { title: 'Highest', dataIndex: 'highestPackage', render: lpa }, { title: 'Average', dataIndex: 'averagePackage', render: lpa }]} /></Col>}
            {tpo && <Col xs={24}><T title="Recent notifications" data={t.recentNotifications} extra={<Button type="link" onClick={() => nav('/tpo/notifications')}>Open</Button>} columns={[{ title: 'Title', dataIndex: 'title' }, { title: 'Category', dataIndex: 'category' }, { title: 'Recipients', dataIndex: 'recipientCount' }, { title: 'Sent', dataIndex: 'createdAt', render: fmtDate }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }]} /></Col>}
          </Row>
          {!tpo && <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>Figures update live as the TPO Office records results and offers. Only published results are included.</Typography.Paragraph>}
        </>
      )}
    </>
  );
}

export { GroupedBarCard };
