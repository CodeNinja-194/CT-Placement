import { useNavigate } from 'react-router-dom';
import { TeamOutlined, CopyOutlined, CheckCircleOutlined, InboxOutlined } from '@ant-design/icons';
import { message } from 'antd';
import CrudPage from '../../components/CrudPage';
import { StatusTag } from '../../components/ui';
import { col } from '../../components/DataTable';
import { academicYearSchema, departmentSchema, programSchema, batchSchema } from '../../config/schemas';
import { fmtDate, OPTIONS } from '../../utils';
import { R, showError } from '../../api';

const status = (v) => <StatusTag value={v} />;

// Page 2
export function AcademicYears() {
  return (
    <CrudPage
      title="Academic Year Management" subtitle="Set up each placement year, its graduating batch and eligible departments." resource="academic-years" module="academics" schema={academicYearSchema} addLabel="Add academic year"
      defaults={{ status: 'Active' }}
      columns={[
        col('Academic Year', 'name', { sorter: true }), col('Code', 'code'), col('Start', 'startDate', { render: fmtDate }), col('End', 'endDate', { render: fmtDate }),
        col('Graduation Year', 'graduationYear', { sorter: true }), col('Placement Batch', 'placementBatch.name'),
        col('Eligible Departments', 'eligibleDepartments', { render: (v) => (v || []).map((d) => d.code).join(', ') || 'All' }), col('Status', 'status', { render: status }),
      ]}
      filters={[{ name: 'status', label: 'Status', options: ['Active', 'Inactive', 'Archived'] }]}
      rowActions={(r, load) => [
        { key: 'act', label: 'Activate', icon: <CheckCircleOutlined />, onClick: async () => { try { await R.update('academic-years', r._id, { status: 'Active' }); message.success('Activated'); load(); } catch (e) { showError(e); } } },
        { key: 'arc', label: 'Archive', icon: <InboxOutlined />, onClick: async () => { try { await R.update('academic-years', r._id, { status: 'Archived' }); load(); } catch (e) { showError(e); } } },
        { key: 'clone', label: 'Clone to next year', icon: <CopyOutlined />, onClick: async () => {
          try {
            const y = r.graduationYear + 1;
            await R.create('academic-years', { name: `${y - 1}–${String(y).slice(2)}`, code: `AY${y - 1}${String(y).slice(2)}`, startDate: new Date(`${y - 1}-07-01`), endDate: new Date(`${y}-06-30`), graduationYear: y, eligibleDepartments: (r.eligibleDepartments || []).map((d) => d._id), eligiblePrograms: (r.eligiblePrograms || []).map((p) => p._id), status: 'Inactive' });
            message.success('Cloned as inactive. Review and activate it.'); load();
          } catch (e) { showError(e); }
        } },
      ]}
    />
  );
}

// Page 3
export function Departments() {
  const nav = useNavigate();
  return (
    <CrudPage
      title="Department Management" resource="departments" module="academics" schema={departmentSchema} addLabel="Add department" defaults={{ status: 'Active' }}
      columns={[col('Code', 'code', { sorter: true }), col('Department', 'name', { sorter: true }), col('Short Name', 'shortName'), col('HOD', 'hodName'), col('HOD Email', 'hodEmail'), col('Coordinator', 'coordinatorName'), col('Coordinator Email', 'coordinatorEmail'), col('Status', 'status', { render: status })]}
      rowActions={(r) => [{ key: 'stu', label: 'View students', icon: <TeamOutlined />, onClick: () => nav(`/tpo/students?department=${r._id}`) }]}
    />
  );
}

// Page 4
export function Programs() {
  return (
    <CrudPage
      title="Program Management" subtitle="e.g. B.Tech, B.E., MBA, MCA, B.Sc., M.Tech" resource="programs" module="academics" schema={programSchema} addLabel="Add program" defaults={{ status: 'Active' }}
      columns={[col('Code', 'code'), col('Program', 'name', { sorter: true }), col('Degree', 'degreeType'), col('Department', 'department.name'), col('Duration (yrs)', 'durationYears'), col('Start Year', 'startYear'), col('End Year', 'endYear'), col('Status', 'status', { render: status })]}
      filters={[{ name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }, { name: 'degreeType', label: 'Degree', options: OPTIONS.degree }]}
    />
  );
}

// Page 5
export function Batches() {
  return (
    <CrudPage
      title="Batch Management" resource="batches" module="academics" schema={batchSchema} addLabel="Add batch" defaults={{ status: 'Active', placementStatus: 'Not Started', sections: ['A'] }}
      columns={[col('Code', 'code'), col('Batch', 'name', { sorter: true }), col('Program', 'program.name'), col('Department', 'department.code'), col('Degree', 'degree'), col('Admission', 'admissionYear'), col('Graduation', 'graduationYear', { sorter: true }), col('Academic Year', 'academicYear.name'), col('Sections', 'sections', { render: (v) => (v || []).join(', ') }), col('Placement', 'placementStatus', { render: status }), col('Status', 'status', { render: status })]}
      filters={[{ name: 'department', label: 'Department', type: 'lookup', resource: 'departments' }, { name: 'program', label: 'Program', type: 'lookup', resource: 'programs' }, { name: 'graduationYear', label: 'Graduation year', options: Array.from({ length: 6 }, (_, i) => ({ label: String(new Date().getFullYear() - 2 + i), value: new Date().getFullYear() - 2 + i })) }]}
    />
  );
}
