import { useEffect, useMemo, useRef, useState } from 'react';
import { Tag, Typography, Space, Card, Statistic, Select, Upload, Button, Spin, Tooltip, Empty, Breadcrumb } from 'antd';
import { UploadOutlined, PaperClipOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { R, api, uploadFile, showError } from '../api';
import { statusColor, fmtDate } from '../utils';

export const StatusTag = ({ value }) => (value ? <Tag color={statusColor(value)} style={{ marginInlineEnd: 0 }}>{value}</Tag> : <Typography.Text type="secondary">—</Typography.Text>);

export function PageHeader({ title, subtitle, extra, crumbs }) {
  return (
    <div className="page-header">
      {crumbs && <Breadcrumb style={{ marginBottom: 4 }} items={crumbs.map((c) => ({ title: c.to ? <Link to={c.to}>{c.label}</Link> : c.label }))} />}
      <div className="page-header-row">
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>{title}</Typography.Title>
          {subtitle && <Typography.Text type="secondary">{subtitle}</Typography.Text>}
        </div>
        {extra && <Space wrap>{extra}</Space>}
      </div>
    </div>
  );
}

export function Kpi({ title, value, suffix, prefix, hint, onClick, color, loading }) {
  return (
    <Card size="small" hoverable={!!onClick} onClick={onClick} className="kpi-card" loading={loading}>
      <Statistic title={<span>{title}{hint && <Tooltip title={hint}> <InfoCircleOutlined style={{ fontSize: 12 }} /></Tooltip>}</span>} value={value ?? 0} suffix={suffix} prefix={prefix} valueStyle={{ color, fontWeight: 600 }} />
    </Card>
  );
}

export const KpiGrid = ({ children }) => <div className="kpi-grid">{children}</div>;

// Searchable select that loads options from a resource
export function LookupSelect({ resource, label = 'name', value, onChange, mode, filter, placeholder, disabled, allowClear = true, render, style, sort }) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const labelOf = useMemo(() => render || ((o) => (typeof label === 'function' ? label(o) : o[label] ?? o.name)), [label, render]);
  const fkey = JSON.stringify(filter || {});
  useEffect(() => {
    let live = true;
    setLoading(true);
    const users = { 'users-hod': 'HOD', 'users-coord': 'Department Placement Coordinator', 'users-tpo': '' };
    const loader = resource in users
      ? api.get('/system/users', { params: { role: users[resource] || undefined } }).then((r) => r.data.filter((u) => resource !== 'users-tpo' || !['Principal', 'Dean', 'Management', 'HOD', 'Department Placement Coordinator'].includes(u.role)).map((u) => ({ ...u, name: `${u.fullName} (${u.role})` })))
      : R.all(resource, filter, sort);
    loader.then((items) => { if (live) setOptions(items.map((o) => ({ value: o._id, label: labelOf(o), raw: o }))); }).catch(showError).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [resource, fkey]); // eslint-disable-line react-hooks/exhaustive-deps
  const norm = (v) => (Array.isArray(v) ? v.map((x) => x?._id || x) : v?._id || v);
  return (
    <Select
      showSearch allowClear={allowClear} mode={mode} value={norm(value)} onChange={(v, opt) => onChange?.(v, opt)} disabled={disabled}
      options={options} loading={loading} placeholder={placeholder || 'Search and select'} optionFilterProp="label" style={{ width: '100%', ...style }}
      notFoundContent={loading ? <Spin size="small" /> : 'No matches'} maxTagCount="responsive"
    />
  );
}

export const studentLabel = (s) => `${s.rollNumber} · ${s.name || [s.firstName, s.lastName].filter(Boolean).join(' ')}`;
export const driveLabel = (d) => `${d.company?.name || ''} – ${d.jobRole} (${d.code})`;

// Upload control that stores the returned URL in the form value
export function FileField({ value, onChange, accept = '.pdf,.png,.jpg,.jpeg', disabled, onUploaded }) {
  const [busy, setBusy] = useState(false);
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {value && <a href={value} target="_blank" rel="noreferrer"><PaperClipOutlined /> {String(value).split('/').pop()}</a>}
      {!disabled && (
        <Upload
          accept={accept} showUploadList={false} disabled={busy}
          customRequest={async ({ file }) => {
            setBusy(true);
            try { const r = await uploadFile(file); onChange?.(r.url); onUploaded?.(r); } catch (e) { showError(e); }
            setBusy(false);
          }}
        >
          <Button icon={<UploadOutlined />} loading={busy}>{value ? 'Replace file' : 'Upload file'}</Button>
        </Upload>
      )}
    </Space>
  );
}

export function DrivePicker({ value, onChange, filter, style }) {
  return <LookupSelect resource="drives" value={value} onChange={onChange} filter={filter} render={driveLabel} placeholder="Choose a drive" style={{ minWidth: 340, ...style }} allowClear={false} />;
}

export const Section = ({ title, extra, children, ...rest }) => <Card size="small" title={title} extra={extra} style={{ marginBottom: 16 }} {...rest}>{children}</Card>;

export function Descr({ items, columns = 3 }) {
  return (
    <div className="descr" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k} className="descr-item">
          <div className="descr-label">{k}</div>
          <div className="descr-value">{v === undefined || v === null || v === '' ? '—' : v}</div>
        </div>
      ))}
    </div>
  );
}

export const EmptyState = ({ text = 'Nothing here yet', action }) => <Empty description={text}>{action}</Empty>;

export const DateCell = ({ v }) => <span>{fmtDate(v)}</span>;

export function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  const t = useRef();
  useEffect(() => { clearTimeout(t.current); t.current = setTimeout(() => setV(value), ms); return () => clearTimeout(t.current); }, [value, ms]);
  return v;
}

export function CompanyAvatar({ name, logo, size = 36 }) {
  if (logo) return <img src={logo} alt="" style={{ width: size, height: size, borderRadius: 8, objectFit: 'contain', background: '#fff', border: '1px solid #eee' }} />;
  const initials = String(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const hue = [...String(name || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return <div style={{ width: size, height: size, borderRadius: 8, background: `hsl(${hue} 60% 92%)`, color: `hsl(${hue} 50% 30%)`, display: 'grid', placeItems: 'center', fontWeight: 600, fontSize: size * 0.38, flex: 'none' }}>{initials}</div>;
}
