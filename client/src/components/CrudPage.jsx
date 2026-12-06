import { useState } from 'react';
import { Button, Modal, Input, message } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons';
import DataTable from './DataTable';
import ResourceDrawer from './ResourceDrawer';
import { PageHeader } from './ui';
import { R, showError } from '../api';
import { useAuth } from '../auth';

export function confirmDelete({ title = 'Delete this record?', onOk, needReason }) {
  let reason = '';
  Modal.confirm({
    title, okType: 'danger', okText: 'Delete',
    content: needReason ? <Input.TextArea placeholder="Reason (saved in the audit log)" onChange={(e) => { reason = e.target.value; }} /> : 'This cannot be undone.',
    onOk: () => onOk(reason),
  });
}

/** Standard list + add/edit drawer page. readOnly hides every write control. */
export default function CrudPage({
  title, subtitle, resource, module, columns, filters, schema, drawerWidth, layout, readOnly, toolbar, rowActions, onRowClick,
  defaults, beforeSave, fixed, exportTitle, searchPlaceholder, addLabel = 'Add', bulkActions, header = true, defaultSort, crumbs, noDelete, viewOnly,
}) {
  const { can } = useAuth();
  const [drawer, setDrawer] = useState({ open: false, record: null });
  const [refresh, setRefresh] = useState(0);
  const ro = readOnly || !can(module, 'edit');
  const reload = () => setRefresh((x) => x + 1);

  const actions = (r, load) => [
    ...(rowActions ? rowActions(r, load) : []),
    viewOnly && { key: 'view', label: 'View', icon: <EyeOutlined />, onClick: () => setDrawer({ open: true, record: r, view: true }) },
    !ro && schema && { key: 'edit', label: 'Edit', icon: <EditOutlined />, onClick: async () => setDrawer({ open: true, record: await R.get(resource, r._id) }) },
    !ro && !noDelete && can(module, 'delete') && {
      key: 'del', label: 'Delete', icon: <DeleteOutlined />, danger: true,
      onClick: () => confirmDelete({ needReason: true, onOk: async (reason) => { try { await R.remove(resource, r._id, reason); message.success('Deleted'); load(); } catch (e) { showError(e); } } }),
    },
  ].filter(Boolean);

  return (
    <>
      {header && <PageHeader title={title} subtitle={subtitle} crumbs={crumbs} extra={<>{toolbar}{!readOnly && schema && can(module, 'create') && <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawer({ open: true, record: null })}>{addLabel}</Button>}</>} />}
      <DataTable
        resource={resource} columns={columns} filters={filters} fixed={fixed} refreshKey={refresh} exportTitle={exportTitle || title}
        searchPlaceholder={searchPlaceholder} rowActions={actions} onRowClick={onRowClick} bulkActions={!ro ? bulkActions : undefined} defaultSort={defaultSort}
      />
      {schema && (
        <ResourceDrawer
          open={drawer.open} onClose={() => setDrawer({ open: false, record: null })} resource={resource} schema={schema} record={drawer.record}
          onSaved={reload} width={drawerWidth} layout={layout} defaults={defaults} beforeSave={beforeSave} readOnly={drawer.view || ro}
          title={drawer.view ? title : drawer.record ? `Edit ${title.replace(/s$/, '').replace(/ Management$/, '')}` : `${addLabel}`}
        />
      )}
    </>
  );
}
