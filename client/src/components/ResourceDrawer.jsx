import { useEffect, useState } from 'react';
import { Drawer, Form, Button, Space, message, Alert } from 'antd';
import { R, errMsg } from '../api';
import { SchemaForm, toForm, fromForm } from './FormFields';

/**
 * Create / edit drawer driven by a field schema.
 * Server validation errors are shown beside the fields they belong to.
 */
export default function ResourceDrawer({ open, onClose, resource, schema, record, onSaved, title, width = 860, layout = 'sections', defaults, beforeSave, readOnly, saveLabel, submitter }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const isEdit = !!record?._id;

  useEffect(() => {
    if (!open) return;
    setError(null);
    form.resetFields();
    form.setFieldsValue(toForm(schema, record || defaults || {}));
  }, [open, record]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    let values;
    try { values = await form.validateFields(); } catch { message.warning('Please fix the highlighted fields.'); return; }
    setSaving(true); setError(null);
    try {
      let data = fromForm(schema, values);
      if (beforeSave) data = await beforeSave(data, record);
      const saved = submitter ? await submitter(data) : isEdit ? await R.update(resource, record._id, data) : await R.create(resource, data);
      message.success(isEdit ? 'Changes saved' : 'Created successfully');
      onSaved?.(saved);
      onClose();
    } catch (e) {
      const details = e?.response?.data?.details;
      if (details && typeof details === 'object') form.setFields(Object.entries(details).map(([k, v]) => ({ name: k.split('.'), errors: [v] })));
      setError(errMsg(e));
    }
    setSaving(false);
  };

  return (
    <Drawer
      open={open} onClose={onClose} width={width} destroyOnClose title={title || (isEdit ? 'Edit' : 'Add new')}
      extra={!readOnly && (
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" onClick={submit} loading={saving}>{saveLabel || (isEdit ? 'Save changes' : 'Create')}</Button>
        </Space>
      )}
    >
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} closable onClose={() => setError(null)} />}
      <Form form={form} layout="vertical" requiredMark="optional" scrollToFirstError>
        <SchemaForm schema={schema} layout={layout} disabled={readOnly} />
      </Form>
    </Drawer>
  );
}
