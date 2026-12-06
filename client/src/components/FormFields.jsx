import { Form, Input, InputNumber, Select, DatePicker, TimePicker, Switch, Row, Col, Tabs, Card, Button, Space, Divider } from 'antd';
import { PlusOutlined, MinusCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(customParseFormat);
import { LookupSelect, FileField } from './ui';
import { opts } from '../utils';

/*
 Field schema:
 { name: 'hr.email' | ['hr','email'], label, type, required, options, resource, labelKey, span, help, rules, placeholder, mode, min, max, fields (for list), showIf: (values)=>bool, readOnly }
 types: text, email, phone, url, textarea, number, money, percent, date, time, select, multiselect, tags, lookup, multilookup, toggle, file, list, divider
*/
export const pathOf = (n) => (Array.isArray(n) ? n : String(n).split('.'));

function control(f, disabled) {
  const ro = disabled || f.readOnly;
  switch (f.type) {
    case 'textarea': return <Input.TextArea rows={f.rows || 3} placeholder={f.placeholder} disabled={ro} showCount={!!f.maxLength} maxLength={f.maxLength} />;
    case 'number': return <InputNumber style={{ width: '100%' }} min={f.min} max={f.max} step={f.step} placeholder={f.placeholder} disabled={ro} />;
    case 'money': return <InputNumber style={{ width: '100%' }} min={0} step={0.1} addonAfter={f.unit || 'LPA'} placeholder={f.placeholder} disabled={ro} />;
    case 'percent': return <InputNumber style={{ width: '100%' }} min={0} max={100} addonAfter="%" disabled={ro} />;
    case 'date': return <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" disabled={ro} />;
    case 'datetime': return <DatePicker showTime={{ format: 'HH:mm' }} style={{ width: '100%' }} format="DD MMM YYYY HH:mm" disabled={ro} />;
    case 'time': return <TimePicker format="HH:mm" minuteStep={5} style={{ width: '100%' }} disabled={ro} />;
    case 'select': return <Select options={f.options?.[0]?.value !== undefined ? f.options : opts(f.options || [])} allowClear placeholder={f.placeholder || 'Select'} disabled={ro} showSearch />;
    case 'multiselect': return <Select mode="multiple" options={f.options?.[0]?.value !== undefined ? f.options : opts(f.options || [])} allowClear placeholder={f.placeholder || 'Select one or more'} disabled={ro} maxTagCount="responsive" />;
    case 'tags': return <Select mode="tags" tokenSeparators={[',']} placeholder={f.placeholder || 'Type and press Enter'} disabled={ro} options={opts(f.options || [])} />;
    case 'lookup': return <LookupSelect resource={f.resource} label={f.labelKey || 'name'} render={f.render} filter={f.filter} disabled={ro} placeholder={f.placeholder} />;
    case 'multilookup': return <LookupSelect resource={f.resource} label={f.labelKey || 'name'} render={f.render} filter={f.filter} mode="multiple" disabled={ro} placeholder={f.placeholder} />;
    case 'toggle': return <Switch disabled={ro} checkedChildren="Yes" unCheckedChildren="No" />;
    case 'file': return <FileField accept={f.accept} disabled={ro} />;
    case 'email': return <Input type="email" placeholder={f.placeholder || 'name@example.com'} disabled={ro} />;
    case 'phone': return <Input maxLength={10} placeholder={f.placeholder || '10-digit mobile'} disabled={ro} />;
    case 'url': return <Input placeholder={f.placeholder || 'https://'} disabled={ro} />;
    case 'password': return <Input.Password disabled={ro} />;
    default: return <Input placeholder={f.placeholder} disabled={ro} maxLength={f.maxLength} />;
  }
}

function rulesFor(f) {
  const r = [...(f.rules || [])];
  if (f.required) r.push({ required: true, message: `${f.label} is required` });
  if (f.type === 'email') r.push({ type: 'email', message: 'Enter a valid email address' });
  if (f.type === 'phone') r.push({ pattern: /^\d{10}$/, message: 'Mobile number must be 10 digits' });
  if (f.type === 'url') r.push({ type: 'url', message: 'Enter a full link starting with https://' });
  return r;
}

export function FieldGrid({ fields, disabled, prefix = [] }) {
  return (
    <Row gutter={16}>
      {fields.map((f, i) => {
        if (f.type === 'divider') return <Col span={24} key={i}><Divider orientation="left" plain style={{ margin: '4px 0 12px' }}>{f.label}</Divider></Col>;
        const name = [...prefix, ...pathOf(f.name)];
        const item = f.type === 'list'
          ? <ListField f={f} name={name} disabled={disabled} />
          : (
            <Form.Item name={name} label={f.label} rules={rulesFor(f)} tooltip={f.help} valuePropName={f.type === 'toggle' ? 'checked' : 'value'} extra={f.extra}>
              {control(f, disabled)}
            </Form.Item>
          );
        const node = f.showIf
          ? <Form.Item noStyle shouldUpdate>{({ getFieldsValue }) => (f.showIf(getFieldsValue(true)) ? item : null)}</Form.Item>
          : item;
        return <Col key={name.join('.')} xs={24} md={f.span || (f.type === 'textarea' || f.type === 'list' ? 24 : 12)} lg={f.span || (f.type === 'textarea' || f.type === 'list' ? 24 : 8)}>{node}</Col>;
      })}
    </Row>
  );
}

function ListField({ f, name, disabled }) {
  return (
    <Form.Item label={f.label}>
      <Form.List name={name}>
        {(items, { add, remove }) => (
          <>
            {items.map(({ key, name: idx }) => (
              <Card key={key} size="small" style={{ marginBottom: 8, background: '#fafafa' }} extra={!disabled && <MinusCircleOutlined onClick={() => remove(idx)} />} title={`${f.itemLabel || 'Item'} ${idx + 1}`}>
                <FieldGrid fields={f.fields} disabled={disabled} prefix={[idx]} />
              </Card>
            ))}
            {!disabled && <Button type="dashed" onClick={() => add({})} icon={<PlusOutlined />} block>Add {f.itemLabel || 'item'}</Button>}
          </>
        )}
      </Form.List>
    </Form.Item>
  );
}

// Schema = { sections: [{ title, fields }] } or { fields }
export function SchemaForm({ schema, disabled, layout = 'sections' }) {
  if (schema.fields) return <FieldGrid fields={schema.fields} disabled={disabled} />;
  if (layout === 'tabs') {
    return <Tabs items={schema.sections.map((s, i) => ({ key: String(i), label: s.title, children: <FieldGrid fields={s.fields} disabled={disabled} />, forceRender: true }))} />;
  }
  return (
    <Space direction="vertical" style={{ width: '100%' }} size={12}>
      {schema.sections.map((s) => (
        <Card key={s.title} size="small" title={s.title}>
          <FieldGrid fields={s.fields} disabled={disabled} />
        </Card>
      ))}
    </Space>
  );
}

const allFields = (schema) => {
  const out = [];
  const walk = (fields) => fields.forEach((f) => { out.push(f); if (f.type === 'list') f.fields.forEach((x) => out.push({ ...x, name: [...pathOf(f.name), '*', ...pathOf(x.name)] })); });
  walk(schema.fields || schema.sections.flatMap((s) => s.fields));
  return out;
};

const setIn = (obj, path, fn) => {
  if (!obj) return;
  const [h, ...rest] = path;
  if (h === '*') { if (Array.isArray(obj)) obj.forEach((x) => setIn(x, rest, fn)); return; }
  if (!rest.length) { if (obj[h] !== undefined && obj[h] !== null) obj[h] = fn(obj[h]); return; }
  setIn(obj[h], rest, fn);
};

// API → form (dates to dayjs, populated refs to ids)
export function toForm(schema, data) {
  const v = JSON.parse(JSON.stringify(data || {}));
  for (const f of allFields(schema)) {
    const p = pathOf(f.name);
    if (['date', 'datetime'].includes(f.type)) setIn(v, p, (x) => dayjs(x));
    if (f.type === 'time') setIn(v, p, (x) => (dayjs.isDayjs(x) ? x : dayjs(x, 'HH:mm')));
    if (f.type === 'lookup') setIn(v, p, (x) => x?._id || x);
    if (f.type === 'multilookup') setIn(v, p, (x) => (Array.isArray(x) ? x.map((y) => y?._id || y) : x));
  }
  return v;
}

// form → API
export function fromForm(schema, values) {
  // Deep copy first so the live form state is never mutated (dayjs kept as-is)
  const clone = (x) => {
    if (dayjs.isDayjs(x) || x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map(clone);
    return Object.fromEntries(Object.entries(x).map(([k, val]) => [k, clone(val)]));
  };
  const v = clone(values);
  for (const f of allFields(schema)) {
    const p = pathOf(f.name);
    if (f.type === 'time') setIn(v, p, (x) => (dayjs.isDayjs(x) ? x.format('HH:mm') : x));
    if (['date', 'datetime'].includes(f.type)) setIn(v, p, (x) => (dayjs.isDayjs(x) ? x.toISOString() : x));
  }
  // Any remaining dayjs (fields outside the schema) → ISO
  const finish = (x) => {
    if (dayjs.isDayjs(x)) return x.toISOString();
    if (Array.isArray(x)) return x.map(finish);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, val]) => [k, finish(val)]));
    return x;
  };
  return finish(v);
}
