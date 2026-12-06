import { Card, Space, Select, Button } from 'antd';
import { ClearOutlined } from '@ant-design/icons';
import { LookupSelect } from '../../components/ui';
import { useAuth } from '../../auth';
import { opts, OPTIONS } from '../../utils';

// One row of analytics filters above the charts
export default function AnalyticsFilters({ value, onChange, show = ['academicYear', 'department', 'program', 'batch', 'company', 'driveType'] }) {
  const { user } = useAuth();
  const deptLocked = ['HOD', 'Department Placement Coordinator'].includes(user?.role);
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  const W = { width: 170 };
  const m = {
    academicYear: <LookupSelect key="ay" resource="academic-years" value={value.academicYear} onChange={set('academicYear')} placeholder="Academic year" style={W} />,
    graduationYear: <Select key="gy" allowClear placeholder="Graduation year" value={value.graduationYear} onChange={set('graduationYear')} style={W} options={opts(Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() - 3 + i)))} />,
    department: !deptLocked && <LookupSelect key="d" resource="departments" value={value.department} onChange={set('department')} placeholder="Department" style={W} />,
    program: <LookupSelect key="p" resource="programs" value={value.program} onChange={set('program')} placeholder="Program" style={W} />,
    batch: <LookupSelect key="b" resource="batches" value={value.batch} onChange={set('batch')} placeholder="Batch" style={W} />,
    company: <LookupSelect key="c" resource="companies" value={value.company} onChange={set('company')} placeholder="Company" style={W} />,
    driveType: <Select key="dt" allowClear placeholder="Drive type" value={value.driveType} onChange={set('driveType')} style={W} options={opts(OPTIONS.driveType)} />,
    placementType: <Select key="pt" allowClear placeholder="Placement type" value={value.placementType} onChange={set('placementType')} style={W} options={opts(['On-campus', 'Off-campus'])} />,
    driveStatus: <Select key="ds" allowClear placeholder="Drive status" value={value.driveStatus} onChange={set('driveStatus')} style={W} options={opts(OPTIONS.driveStatus)} />,
    placementStatus: <Select key="ps" allowClear placeholder="Student status" value={value.placementStatus} onChange={set('placementStatus')} style={W} options={opts(OPTIONS.placementStatus)} />,
  };
  const any = Object.values(value).some(Boolean);
  return (
    <Card size="small" style={{ marginBottom: 16 }}>
      <Space wrap>
        {show.map((k) => m[k])}
        {any && <Button icon={<ClearOutlined />} onClick={() => onChange({})}>Clear</Button>}
      </Space>
    </Card>
  );
}
