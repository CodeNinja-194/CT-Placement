import { useState } from 'react';
import { Modal, Steps, Upload, Button, Alert, Table, Space, Result, Statistic, Row, Col } from 'antd';
import { InboxOutlined, DownloadOutlined } from '@ant-design/icons';
import { api, download, errMsg } from '../api';

/**
 * 1) Download template  2) Upload  3) Preview with errors  4) Confirm
 * endpoint: /tpo/import/students  (POST with dryRun=true for preview)
 */
export default function ImportWizard({ open, onClose, title, endpoint, templateUrl, onDone, extra = {} }) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const reset = () => { setStep(0); setFile(null); setPreview(null); setResult(null); setError(null); };
  const send = async (dryRun) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('dryRun', String(dryRun));
    Object.entries(extra).forEach(([k, v]) => v && fd.append(k, v));
    return (await api.post(endpoint, fd)).data;
  };
  const doPreview = async () => {
    setBusy(true); setError(null);
    try {
      const p = await send(true);
      setPreview(p); setStep(2);
      if (p.valid === undefined) { setResult(p); setStep(3); onDone?.(); }
    } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  };
  const doImport = async () => {
    setBusy(true); setError(null);
    try { setResult(await send(false)); setStep(3); onDone?.(); } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  };

  return (
    <Modal open={open} onCancel={() => { reset(); onClose(); }} title={title} width={820} footer={null} destroyOnClose>
      <Steps size="small" current={step} style={{ marginBottom: 20 }} items={[{ title: 'Template' }, { title: 'Upload' }, { title: 'Preview' }, { title: 'Done' }]} />
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      {step === 0 && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Alert type="info" showIcon message="Start with our template" description="Download the Excel template, fill one row per record and keep the column headings unchanged. Existing records (same roll number) are updated, not duplicated." />
          <Space>
            {templateUrl && <Button icon={<DownloadOutlined />} onClick={() => download(templateUrl)}>Download template</Button>}
            <Button type="primary" onClick={() => setStep(1)}>I have my file ready</Button>
          </Space>
        </Space>
      )}
      {step === 1 && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Upload.Dragger accept=".xlsx,.csv" maxCount={1} beforeUpload={(f) => { setFile(f); return false; }} onRemove={() => setFile(null)} fileList={file ? [file] : []}>
            <p className="ant-upload-drag-icon"><InboxOutlined /></p>
            <p>Click or drag your Excel / CSV file here</p>
          </Upload.Dragger>
          <Space><Button onClick={() => setStep(0)}>Back</Button><Button type="primary" disabled={!file} loading={busy} onClick={doPreview}>Check file</Button></Space>
        </Space>
      )}
      {step === 2 && preview && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Row gutter={16}>
            <Col span={6}><Statistic title="Rows in file" value={preview.total ?? (preview.valid + (preview.errors?.length || 0))} /></Col>
            <Col span={6}><Statistic title="Ready to import" value={preview.valid} valueStyle={{ color: '#2f9e44' }} /></Col>
            {preview.newStudents !== undefined && <Col span={6}><Statistic title="New / updates" value={`${preview.newStudents} / ${preview.updates}`} /></Col>}
            <Col span={6}><Statistic title="Rejected" value={preview.errors?.length || 0} valueStyle={{ color: preview.errors?.length ? '#e03131' : undefined }} /></Col>
          </Row>
          {preview.errors?.length > 0 && (
            <Table size="small" rowKey={(r) => `${r.row}-${r.reason}`} dataSource={preview.errors} pagination={{ pageSize: 5 }} columns={[{ title: 'Row', dataIndex: 'row', width: 70 }, { title: 'Roll / key', dataIndex: 'roll' }, { title: 'Problem', dataIndex: 'reason' }]} />
          )}
          <Space><Button onClick={() => setStep(1)}>Choose another file</Button><Button type="primary" disabled={!preview.valid} loading={busy} onClick={doImport}>Import {preview.valid} rows</Button></Space>
        </Space>
      )}
      {step === 3 && result && (
        <Result
          status={result.errors?.length ? 'warning' : 'success'}
          title="Import finished"
          subTitle={[result.created !== undefined && `${result.created} created`, result.updated !== undefined && `${result.updated} updated`, result.saved !== undefined && `${result.saved} saved`, result.imported !== undefined && `${result.imported} imported`, result.errors?.length && `${result.errors.length} rejected`].filter(Boolean).join(' · ')}
          extra={<Button type="primary" onClick={() => { reset(); onClose(); }}>Close</Button>}
        />
      )}
    </Modal>
  );
}
