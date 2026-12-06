import { useCallback, useEffect, useMemo, useState } from 'react';
import { Table, Input, Space, Button, Dropdown, Select, DatePicker, Popover, Checkbox, Tooltip, InputNumber, Card, Typography, Badge } from 'antd';
import { ReloadOutlined, DownloadOutlined, SettingOutlined, MoreOutlined, FilterOutlined, ClearOutlined } from '@ant-design/icons';
import { R, showError, download } from '../api';
import { LookupSelect, useDebounced } from './ui';
import { opts, get } from '../utils';

const keyOf = (c) => (Array.isArray(c.dataIndex) ? c.dataIndex.join('.') : c.dataIndex || c.key);

/**
 * Server-backed table with search, filters, column chooser, export, bulk select and row actions.
 * Used across the TPO portal (editable) and the Admin portal (readOnly).
 */
export default function DataTable({
  resource, columns, filters = [], fixed, searchPlaceholder = 'Search', toolbar, rowActions, exportTitle, bulkActions,
  onRowClick, defaultSort = '-createdAt', refreshKey, pageSize: ps = 20, rowKey = '_id', size = 'middle', storageKey, dataSource: staticData, loading: staticLoading, expandable, noExport,
}) {
  const sk = `cols:${storageKey || resource}`;
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ps);
  const [sort, setSort] = useState(defaultSort);
  const [search, setSearch] = useState('');
  const [f, setF] = useState({});
  const [selected, setSelected] = useState([]);
  const [hidden, setHidden] = useState(() => { try { return JSON.parse(localStorage.getItem(sk) || '[]'); } catch { return []; } });
  const q = useDebounced(search);
  const fixedKey = JSON.stringify(fixed || {});
  const filter = useMemo(() => ({ ...f, ...(fixed || {}) }), [f, fixedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (staticData) return;
    setLoading(true);
    try { setData(await R.list(resource, { page, pageSize, sort, search: q || undefined, f: filter })); } catch (e) { showError(e); }
    setLoading(false);
  }, [resource, page, pageSize, sort, q, filter, staticData]);

  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => { setPage(1); }, [q, filter]);

  const exportCols = columns.filter((c) => c.dataIndex && typeof c.title === 'string' && c.export !== false && !hidden.includes(keyOf(c))).map((c) => ({ key: c.exportKey || keyOf(c), title: c.title }));
  const doExport = (format) => download(`/r/${resource}/export`, { format, title: exportTitle || resource, search: q || undefined, f: JSON.stringify(filter), sort, columns: JSON.stringify(exportCols) });

  const visible = columns.filter((c) => !hidden.includes(keyOf(c)));
  const cols = [...visible];
  if (rowActions) {
    cols.push({
      title: '', key: '__actions', width: 56, fixed: 'right',
      render: (_, r) => {
        const items = rowActions(r, load).filter(Boolean);
        if (!items.length) return null;
        return (
          <Dropdown trigger={['click']} menu={{ items: items.map((it, i) => ({ key: it.key || i, label: it.label, icon: it.icon, danger: it.danger, disabled: it.disabled, onClick: (e) => { e.domEvent.stopPropagation(); it.onClick?.(); } })) }}>
            <Button type="text" icon={<MoreOutlined />} onClick={(e) => e.stopPropagation()} aria-label="Actions" />
          </Dropdown>
        );
      },
    });
  }

  const activeFilters = Object.values(f).filter((v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)).length;
  const items = staticData || data.items;

  return (
    <Card size="small" className="table-card" styles={{ body: { padding: 0 } }}>
      <div className="table-toolbar">
        <Space wrap>
          <Input.Search allowClear placeholder={searchPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 260 }} />
          {filters.map((fl) => <FilterControl key={fl.name} fl={fl} value={f[fl.name]} onChange={(v) => setF((p) => ({ ...p, [fl.name]: v }))} />)}
          {activeFilters > 0 && <Button icon={<ClearOutlined />} onClick={() => setF({})}>Clear filters</Button>}
        </Space>
        <Space wrap>
          {selected.length > 0 && bulkActions && (
            <Badge count={selected.length} size="small">
              <Dropdown menu={{ items: bulkActions(selected, () => { setSelected([]); load(); }).map((b, i) => ({ key: i, label: b.label, danger: b.danger, onClick: b.onClick })) }}>
                <Button type="primary" ghost>Bulk actions</Button>
              </Dropdown>
            </Badge>
          )}
          {toolbar}
          <Tooltip title="Refresh"><Button icon={<ReloadOutlined />} onClick={load} /></Tooltip>
          <Popover trigger="click" placement="bottomRight" title="Show columns" content={(
            <Space direction="vertical" style={{ maxHeight: 360, overflow: 'auto' }}>
              {columns.filter((c) => c.title && typeof c.title === 'string').map((c) => (
                <Checkbox key={keyOf(c)} checked={!hidden.includes(keyOf(c))} onChange={(e) => {
                  const next = e.target.checked ? hidden.filter((h) => h !== keyOf(c)) : [...hidden, keyOf(c)];
                  setHidden(next); localStorage.setItem(sk, JSON.stringify(next));
                }}>{c.title}</Checkbox>
              ))}
            </Space>
          )}>
            <Tooltip title="Choose columns"><Button icon={<SettingOutlined />} /></Tooltip>
          </Popover>
          {!noExport && !staticData && (
            <Dropdown menu={{ items: [{ key: 'xlsx', label: 'Excel (.xlsx)' }, { key: 'csv', label: 'CSV' }, { key: 'pdf', label: 'PDF' }], onClick: ({ key }) => doExport(key) }}>
              <Button icon={<DownloadOutlined />}>Export</Button>
            </Dropdown>
          )}
        </Space>
      </div>
      <Table
        rowKey={rowKey} size={size} columns={cols} dataSource={items} loading={loading || staticLoading} scroll={{ x: 'max-content' }} sticky expandable={expandable}
        rowSelection={bulkActions ? { selectedRowKeys: selected.map((s) => s[rowKey]), onChange: (_, rows) => setSelected(rows), preserveSelectedRowKeys: true } : undefined}
        onRow={onRowClick ? (r) => ({ onClick: () => onRowClick(r), style: { cursor: 'pointer' } }) : undefined}
        pagination={staticData ? { pageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} records` } : {
          current: page, pageSize, total: data.total, showSizeChanger: true, pageSizeOptions: [10, 20, 50, 100, 500],
          showTotal: (t, [a, b]) => `${a}–${b} of ${t}`, onChange: (p, s) => { setPage(p); setPageSize(s); },
        }}
        onChange={(_, __, sorter) => {
          if (staticData) return;
          const s = Array.isArray(sorter) ? sorter[0] : sorter;
          if (s?.order) setSort(`${s.order === 'descend' ? '-' : ''}${s.column?.sortKey || keyOf(s.column)}`); else setSort(defaultSort);
        }}
        locale={{ emptyText: <Typography.Text type="secondary">{activeFilters || q ? 'No records match your search or filters.' : 'No records yet.'}</Typography.Text> }}
      />
    </Card>
  );
}

function FilterControl({ fl, value, onChange }) {
  const style = { minWidth: fl.width || 160 };
  if (fl.type === 'lookup') return <LookupSelect resource={fl.resource} label={fl.labelKey} render={fl.render} filter={fl.filter} value={value} onChange={onChange} mode={fl.multiple ? 'multiple' : undefined} placeholder={fl.label} style={style} />;
  if (fl.type === 'dateRange') {
    return <DatePicker.RangePicker placeholder={[`${fl.label} from`, 'to']} format="DD MMM YY" onChange={(v) => onChange(v ? { from: v[0].startOf('day').toISOString(), to: v[1].endOf('day').toISOString() } : undefined)} />;
  }
  if (fl.type === 'numRange') {
    return (
      <Space.Compact>
        <InputNumber placeholder={`${fl.label} min`} value={value?.min} onChange={(v) => onChange({ ...value, min: v })} style={{ width: 120 }} />
        <InputNumber placeholder="max" value={value?.max} onChange={(v) => onChange({ ...value, max: v })} style={{ width: 90 }} />
      </Space.Compact>
    );
  }
  if (fl.type === 'boolean') return <Select allowClear placeholder={fl.label} value={value} onChange={onChange} style={style} options={[{ label: 'Yes', value: true }, { label: 'No', value: false }]} />;
  return <Select allowClear showSearch placeholder={fl.label} value={value} onChange={onChange} style={style} mode={fl.multiple ? 'multiple' : undefined} maxTagCount="responsive" options={fl.options?.[0]?.value !== undefined ? fl.options : opts(fl.options || [])} suffixIcon={<FilterOutlined />} />;
}

export const col = (title, dataIndex, extra = {}) => ({ title, dataIndex: String(dataIndex).includes('.') ? String(dataIndex).split('.') : dataIndex, key: dataIndex, ...extra });
export const renderPath = (path) => (_, r) => get(r, path) ?? '—';
