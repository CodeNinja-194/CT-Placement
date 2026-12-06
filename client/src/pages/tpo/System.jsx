import { useEffect, useState } from 'react';
import {
  Button, Card, Form, Input, Select, Switch, Checkbox, Row, Col, Space, message, Tabs, Alert, DatePicker,
  Radio, Drawer, Table, InputNumber, Modal, Typography, Divider, Tag, Skeleton, Progress, Tooltip, Badge,
  Descriptions, Collapse, Statistic,
} from 'antd';
import {
  SendOutlined, PlusOutlined, ReloadOutlined, KeyOutlined, SaveOutlined, ExperimentOutlined,
  WhatsAppOutlined, CheckCircleOutlined, CloseCircleOutlined, PauseCircleOutlined, PlayCircleOutlined,
  StopOutlined, SyncOutlined, InfoCircleOutlined, SafetyCertificateOutlined, EyeOutlined,
} from '@ant-design/icons';
import DataTable, { col } from '../../components/DataTable';
import { PageHeader, StatusTag, LookupSelect, studentLabel, driveLabel, FileField } from '../../components/ui';
import { api, R, showError, errMsg, download } from '../../api';
import { OPTIONS, opts, fmtDateTime, fmtDate } from '../../utils';
import { useAuth } from '../../auth';

const TEMPLATES = {
  'Drive Announcement': 'Hi {name}, a new placement drive is open. Check eligibility and register on the portal before the deadline.',
  'Registration Reminder': 'Hi {name}, registration for this drive closes soon. Register on the portal if you are interested.',
  'Drive Reminder': 'Hi {name}, reminder: your placement drive is tomorrow. Carry your ID card and resume copies.',
  'Round Result': 'Hi {name}, results for this round have been published. Check the portal for your status.',
  General: 'Hi {name}, ',
};

/** Page 28: Notification Center */
export function NotificationCenter() {
  const { can } = useAuth();
  const [activeTab, setActiveTab] = useState('notifications');
  const [open, setOpen] = useState(false);
  const [openCampaignDrawer, setOpenCampaignDrawer] = useState(false);
  const [k, setK] = useState(0);
  const [deliv, setDeliv] = useState(null);

  return (
    <>
      <PageHeader
        title="Notification Center"
        subtitle="Manage multi-channel announcements and automated direct Meta WhatsApp Cloud API campaigns."
        extra={
          can('notifications', 'create') && (
            <Space>
              <Button type="default" icon={<SendOutlined />} onClick={() => setOpen(true)}>
                New announcement
              </Button>
              <Button type="primary" icon={<WhatsAppOutlined />} style={{ background: '#25D366', borderColor: '#25D366' }} onClick={() => setOpenCampaignDrawer(true)}>
                New WhatsApp Campaign
              </Button>
            </Space>
          )
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'notifications',
            label: <span><SendOutlined /> Announcements (Multi-Channel)</span>,
            children: (
              <>
                <DataTable
                  resource="notifications" refreshKey={k} exportTitle="Notifications"
                  onRowClick={(r) => setDeliv(r)}
                  columns={[
                    col('ID', 'notificationId'),
                    col('Title', 'title', { render: (v) => <a>{v}</a> }),
                    col('Category', 'category'),
                    col('Company', 'company.name'),
                    col('Drive', 'drive.code'),
                    col('Round', 'round.name'),
                    col('Recipient group', 'recipientGroup'),
                    col('Recipients', 'recipientCount'),
                    col('Channels', 'channels', { render: (v) => (v || []).map((c) => <Tag color={c === 'whatsapp' ? 'green' : 'blue'} key={c}>{c}</Tag>) }),
                    col('Created', 'createdAt', { render: fmtDateTime, sorter: true }),
                    col('Scheduled', 'scheduledAt', { render: fmtDateTime }),
                    col('Auto', 'automatic', { render: (v) => (v ? 'Auto' : 'Manual') }),
                    col('Status', 'status', { render: (v) => <StatusTag value={v} /> }),
                    col('Sent by', 'sentByName'),
                  ]}
                  filters={[
                    { name: 'category', label: 'Category', options: OPTIONS.notifyCategory },
                    { name: 'status', label: 'Status', options: ['Sent', 'Scheduled', 'Partially Failed', 'Failed'] },
                    { name: 'automatic', label: 'Automatic', type: 'boolean' },
                    { name: 'drive', label: 'Drive', type: 'lookup', resource: 'drives', render: driveLabel },
                  ]}
                  rowActions={(r, load) => [
                    { key: 'd', label: 'Delivery history', onClick: () => setDeliv(r) },
                    can('notifications', 'edit') && {
                      key: 'r',
                      label: 'Retry failed',
                      icon: <ReloadOutlined />,
                      onClick: async () => {
                        const x = (await api.post(`/tpo/notifications/${r._id}/retry`)).data;
                        message.success(`${x.retried} retried`);
                        load();
                      },
                    },
                  ].filter(Boolean)}
                />
              </>
            ),
          },
          {
            key: 'whatsapp-campaigns',
            label: <span><WhatsAppOutlined /> WhatsApp Campaigns (Direct Meta Cloud API)</span>,
            children: <WhatsAppCampaignsTab refreshKey={k} onNew={() => setOpenCampaignDrawer(true)} />,
          },
        ]}
      />

      <ComposeDrawer open={open} onClose={() => setOpen(false)} onSent={() => setK((x) => x + 1)} onOpenCampaign={() => { setOpen(false); setOpenCampaignDrawer(true); }} />
      <WhatsAppCampaignDrawer open={openCampaignDrawer} onClose={() => setOpenCampaignDrawer(false)} onSent={() => setK((x) => x + 1)} />
      <DeliveryDrawer notification={deliv} onClose={() => setDeliv(null)} />
    </>
  );
}

/** WhatsApp Campaigns Management Tab */
function WhatsAppCampaignsTab({ refreshKey, onNew }) {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [metaStatus, setMetaStatus] = useState(null);
  const { can } = useAuth();

  const load = async () => {
    setLoading(true);
    try {
      const [campRes, statRes] = await Promise.all([
        api.get('/tpo/whatsapp/campaigns', { params: { status: statusFilter || undefined } }),
        api.get('/tpo/whatsapp/status').catch(() => ({ data: { configured: false } })),
      ]);
      setCampaigns(campRes.data);
      setMetaStatus(statRes.data);
    } catch (e) {
      showError(e);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [refreshKey, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAction = async (action, c) => {
    try {
      await api.post(`/tpo/whatsapp/campaigns/${c._id}/${action}`);
      message.success(`Campaign ${action}ed`);
      load();
    } catch (e) {
      showError(e);
    }
  };

  const statusColors = {
    Draft: 'default',
    Queued: 'processing',
    Processing: 'blue',
    Paused: 'warning',
    Completed: 'success',
    Cancelled: 'error',
    Failed: 'error',
  };

  return (
    <>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Row justify="space-between" align="middle" gutter={[16, 16]}>
          <Col>
            <Space wrap>
              <span>Meta Cloud API:</span>
              {metaStatus?.configured ? (
                <Tag color="success" icon={<CheckCircleOutlined />}>Connected (Graph API {metaStatus.apiVersion})</Tag>
              ) : (
                <Tag color="warning" icon={<InfoCircleOutlined />}>Not Configured (Check Settings)</Tag>
              )}
              {metaStatus?.phoneDetails?.verified_name && (
                <Tag color="geekblue">{metaStatus.phoneDetails.verified_name}</Tag>
              )}
              {metaStatus?.coexistence?.supported && (
                <Tooltip title="Coexistence allows using WhatsApp Business App on staff phones alongside API">
                  <Tag color="cyan">Coexistence Ready</Tag>
                </Tooltip>
              )}
            </Space>
          </Col>
          <Col>
            <Space>
              <Select
                placeholder="Filter by status"
                allowClear
                style={{ width: 150 }}
                value={statusFilter}
                onChange={setStatusFilter}
                options={opts(['Draft', 'Queued', 'Processing', 'Paused', 'Completed', 'Cancelled', 'Failed'])}
              />
              <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
              {can('notifications', 'create') && (
                <Button type="primary" icon={<PlusOutlined />} onClick={onNew} style={{ background: '#25D366', borderColor: '#25D366' }}>
                  Create Campaign
                </Button>
              )}
            </Space>
          </Col>
        </Row>
      </Card>

      <Table
        size="small"
        rowKey="_id"
        loading={loading}
        dataSource={campaigns}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 15 }}
        onRow={(r) => ({ onClick: () => setSelectedCampaign(r), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Campaign ID', dataIndex: 'campaignId', render: (v) => <b>{v}</b> },
          { title: 'Title', dataIndex: 'title', render: (v, r) => <a>{v}</a> },
          { title: 'Template', dataIndex: ['template', 'name'], render: (v) => <Tag color="blue">{v}</Tag> },
          { title: 'Drive / Round', render: (_, r) => r.drive ? `${r.drive.code || r.drive.name}${r.round ? ` · ${r.round.name}` : ''}` : 'General' },
          { title: 'Recipients', render: (_, r) => `${r.eligibleCount} / ${r.recipientCount}` },
          {
            title: 'Progress',
            render: (_, r) => {
              const total = r.eligibleCount || 1;
              const percent = Math.min(100, Math.round(((r.sentCount || 0) / total) * 100));
              return (
                <div style={{ width: 140 }}>
                  <Progress percent={percent} size="small" status={r.status === 'Failed' ? 'exception' : percent === 100 ? 'success' : 'active'} />
                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                    {r.sentCount || 0} sent · {r.deliveredCount || 0} deliv · {r.readCount || 0} read
                  </Typography.Text>
                </div>
              );
            },
          },
          { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={statusColors[v] || 'default'}>{v}</Tag> },
          { title: 'Scheduled / Created', dataIndex: 'createdAt', render: (v, r) => fmtDateTime(r.scheduledAt || v) },
          {
            title: 'Actions',
            render: (_, r) => (
              <Space onClick={(e) => e.stopPropagation()}>
                <Button size="small" icon={<EyeOutlined />} onClick={() => setSelectedCampaign(r)}>Details</Button>
                {['Queued', 'Processing'].includes(r.status) && (
                  <Button size="small" icon={<PauseCircleOutlined />} onClick={() => handleAction('pause', r)}>Pause</Button>
                )}
                {['Paused', 'Draft'].includes(r.status) && (
                  <Button size="small" icon={<PlayCircleOutlined />} onClick={() => handleAction('resume', r)}>Resume</Button>
                )}
                {['Queued', 'Processing', 'Paused'].includes(r.status) && (
                  <Button size="small" danger icon={<StopOutlined />} onClick={() => handleAction('cancel', r)}>Cancel</Button>
                )}
                {r.failedCount > 0 && (
                  <Button size="small" icon={<ReloadOutlined />} onClick={() => handleAction('retry', r)}>Retry Failed</Button>
                )}
              </Space>
            ),
          },
        ]}
      />

      <CampaignDeliveriesDrawer campaign={selectedCampaign} onClose={() => setSelectedCampaign(null)} onRefresh={load} />
    </>
  );
}

/** Create & Send WhatsApp Campaign Drawer */
function WhatsAppCampaignDrawer({ open, onClose, onSent }) {
  const [form] = Form.useForm();
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);

  const values = Form.useWatch([], form) || {};

  // Load approved templates on drawer open
  useEffect(() => {
    if (!open) return;
    api.get('/tpo/whatsapp/templates')
      .then((r) => {
        setTemplates(r.data.templates || []);
        if (r.data.templates?.length > 0) {
          form.setFieldValue('templateName', r.data.templates[0].name);
          setSelectedTemplate(r.data.templates[0]);
        }
      })
      .catch(showError);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTemplateChange = (name) => {
    const tpl = templates.find((t) => t.name === name);
    setSelectedTemplate(tpl || null);
  };

  // Preview Recipients and rendered message
  const handlePreview = async () => {
    setPreviewing(true);
    try {
      const v = form.getFieldsValue(true);
      const res = await api.post('/tpo/whatsapp/campaigns/preview', {
        recipientGroup: v.recipientGroup || 'All Students',
        drive: v.drive,
        round: v.round,
        departments: v.departments,
        batches: v.batches,
        students: v.students,
        placementFilter: v.placementFilter,
        template: selectedTemplate,
        parameterValues: v.parameterValues || {},
      });
      setPreviewData(res.data);
    } catch (e) {
      showError(e);
    }
    setPreviewing(false);
  };

  const submit = async () => {
    const v = await form.validateFields();
    if (!selectedTemplate) {
      message.error('Please choose an approved WhatsApp template.');
      return;
    }

    Modal.confirm({
      title: 'Confirm WhatsApp Campaign',
      icon: <WhatsAppOutlined style={{ color: '#25D366' }} />,
      content: (
        <div>
          <p>You are about to queue individual WhatsApp messages via the official Meta Cloud API.</p>
          <p><b>Campaign:</b> {v.title}</p>
          <p><b>Template:</b> {selectedTemplate.name}</p>
          <p><b>Recipients:</b> {previewData ? `${previewData.eligibleCount} eligible students (${previewData.excludedCount} excluded)` : 'Calculated upon submit'}</p>
          <p style={{ color: '#666', fontSize: 12 }}>Messages are sent directly from the college's verified WhatsApp number.</p>
        </div>
      ),
      okText: v.when === 'later' ? 'Schedule Campaign' : 'Send Campaign Now',
      okButtonProps: { style: { background: '#25D366', borderColor: '#25D366' } },
      onOk: async () => {
        setBusy(true);
        try {
          await api.post('/tpo/whatsapp/campaigns', {
            title: v.title,
            drive: v.drive,
            round: v.round,
            template: selectedTemplate,
            recipientGroup: v.recipientGroup,
            recipientFilters: {
              departments: v.departments,
              batches: v.batches,
              students: v.students,
              placementFilter: v.placementFilter,
            },
            parameterValues: v.parameterValues || {},
            scheduledAt: v.scheduledAt?.toISOString(),
            sendNow: v.when !== 'later',
          });
          message.success(v.when === 'later' ? 'Campaign scheduled successfully' : 'Campaign queued for delivery');
          form.resetFields();
          setPreviewData(null);
          onSent();
          onClose();
        } catch (e) {
          showError(e);
        }
        setBusy(false);
      },
    });
  };

  const needsDrive = ['Eligible Students', 'Registered Students', 'Appeared Students', 'Selected Students'].includes(values.recipientGroup);
  const needsRound = ['Qualified Students', 'Rejected Students'].includes(values.recipientGroup);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={820}
      title={<span><WhatsAppOutlined style={{ color: '#25D366' }} /> New Meta WhatsApp Campaign</span>}
      extra={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" loading={busy} onClick={submit} style={{ background: '#25D366', borderColor: '#25D366' }}>
            {values.when === 'later' ? 'Schedule Campaign' : 'Queue & Send'}
          </Button>
        </Space>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          recipientGroup: 'All Students',
          when: 'now',
          placementFilter: 'all',
          parameterValues: {},
        }}
      >
        <Row gutter={12}>
          <Col span={24}>
            <Form.Item name="title" label="Campaign Title" rules={[{ required: true, message: 'Please give this campaign a title' }]}>
              <Input placeholder="e.g. Infosys Drive Round 2 Schedule Alert" />
            </Form.Item>
          </Col>

          <Col span={12}>
            <Form.Item name="drive" label="Placement Drive (Optional Context)">
              <LookupSelect resource="drives" render={driveLabel} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="round" label="Recruitment Round (Optional)">
              <LookupSelect resource="rounds" filter={values.drive ? { drive: values.drive } : undefined} render={(r) => `${r.number}. ${r.name}`} />
            </Form.Item>
          </Col>

          <Col span={12}>
            <Form.Item name="recipientGroup" label="Recipient Group" rules={[{ required: true }]}>
              <Select options={opts(OPTIONS.recipientGroups)} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="placementFilter" label="Placement-Specific Filter">
              <Select
                options={[
                  { label: 'All matching recipients', value: 'all' },
                  { label: 'Unplaced students only', value: 'unplaced' },
                  { label: 'Students not registered for this drive', value: 'not_registered' },
                  { label: 'Students holding existing offers', value: 'has_offers' },
                ]}
              />
            </Form.Item>
          </Col>

          {values.recipientGroup !== 'Custom Student List' && (
            <Col span={12}>
              <Form.Item name="departments" label="Department Filter">
                <LookupSelect resource="departments" mode="multiple" />
              </Form.Item>
            </Col>
          )}
          {values.recipientGroup === 'Batch' && (
            <Col span={12}>
              <Form.Item name="batches" label="Batches" rules={[{ required: true }]}>
                <LookupSelect resource="batches" mode="multiple" />
              </Form.Item>
            </Col>
          )}
          {values.recipientGroup === 'Custom Student List' && (
            <Col span={24}>
              <Form.Item name="students" label="Students" rules={[{ required: true }]}>
                <LookupSelect resource="students" render={studentLabel} mode="multiple" />
              </Form.Item>
            </Col>
          )}

          <Col span={24}>
            <Divider orientation="left" plain>Meta Approved Message Template</Divider>
          </Col>

          <Col span={16}>
            <Form.Item name="templateName" label="Approved WhatsApp Template" rules={[{ required: true }]}>
              <Select
                onChange={handleTemplateChange}
                options={templates.map((t) => ({
                  label: `${t.name} (${t.category || 'UTILITY'}) - ${t.language}`,
                  value: t.name,
                }))}
              />
            </Form.Item>
          </Col>
          <Col span={8} style={{ display: 'flex', alignItems: 'center', paddingTop: 10 }}>
            {selectedTemplate && (
              <Tag color="green"><CheckCircleOutlined /> Meta Status: APPROVED</Tag>
            )}
          </Col>

          {selectedTemplate && (
            <Col span={24}>
              <Card size="small" title="Template Structure" style={{ background: '#f6ffed', borderColor: '#b7eb8f', marginBottom: 16 }}>
                <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 8 }}>
                  {selectedTemplate.body}
                </Typography.Paragraph>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Variables: {selectedTemplate.placeholders?.map((p) => `{{${p}}}`).join(', ') || 'None'}
                </Typography.Text>
              </Card>
            </Col>
          )}

          {selectedTemplate?.placeholders?.length > 0 && (
            <Col span={24}>
              <Card size="small" title="Map Template Variables" style={{ marginBottom: 16 }}>
                <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
                  Fill in values for each placeholder. Use tags like <code>{'{name}'}</code>, <code>{'{company}'}</code>, <code>{'{role}'}</code>, <code>{'{date}'}</code> for dynamic student data.
                </Typography.Paragraph>
                <Row gutter={12}>
                  {selectedTemplate.placeholders.map((p) => (
                    <Col span={12} key={p}>
                      <Form.Item
                        name={['parameterValues', p]}
                        label={`Variable {{${p}}}`}
                        rules={[{ required: true, message: `Please enter value for {{${p}}}` }]}
                      >
                        <Input placeholder={p === '1' ? '{name}' : p === '2' ? 'Company Name' : `Value for {{${p}}}`} />
                      </Form.Item>
                    </Col>
                  ))}
                </Row>
              </Card>
            </Col>
          )}

          <Col span={24}>
            <Button icon={<EyeOutlined />} loading={previewing} onClick={handlePreview} style={{ marginBottom: 16 }}>
              Validate Recipients & Preview Message
            </Button>
          </Col>

          {previewData && (
            <Col span={24}>
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message={<b>Recipient Validation Summary</b>}
                description={
                  <div>
                    <Row gutter={16} style={{ marginTop: 8 }}>
                      <Col span={6}><Statistic title="Total Matching" value={previewData.totalMatching} /></Col>
                      <Col span={6}><Statistic title="Eligible WhatsApp" value={previewData.eligibleCount} valueStyle={{ color: '#25D366' }} /></Col>
                      <Col span={6}><Statistic title="Excluded Students" value={previewData.excludedCount} valueStyle={{ color: '#cf1322' }} /></Col>
                    </Row>
                    {previewData.excludedCount > 0 && (
                      <div style={{ marginTop: 8, fontSize: 12, color: '#666' }}>
                        Exclusion reasons: {previewData.exclusionBreakdown.missingMobile} missing/invalid mobile, {previewData.exclusionBreakdown.noConsentOrOptedOut} opted out, {previewData.exclusionBreakdown.inactive} inactive, {previewData.exclusionBreakdown.duplicates} duplicate numbers.
                      </div>
                    )}
                  </div>
                }
              />

              {previewData.sampleRendered && (
                <Card size="small" title="Live WhatsApp Message Preview (Sample Student)" style={{ background: '#f5f5f5', marginBottom: 16 }}>
                  <div style={{ background: '#fff', padding: 12, borderRadius: 8, borderLeft: '4px solid #25D366', whiteSpace: 'pre-wrap' }}>
                    {previewData.sampleRendered}
                  </div>
                </Card>
              )}
            </Col>
          )}

          <Col span={12}>
            <Form.Item name="when" label="Send Timing">
              <Radio.Group options={[{ label: 'Send Immediately', value: 'now' }, { label: 'Schedule for Later', value: 'later' }]} optionType="button" />
            </Form.Item>
          </Col>
          {values.when === 'later' && (
            <Col span={12}>
              <Form.Item name="scheduledAt" label="Scheduled Date & Time" rules={[{ required: true }]}>
                <DatePicker showTime={{ format: 'HH:mm' }} format="DD MMM YYYY HH:mm" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          )}
        </Row>
      </Form>
    </Drawer>
  );
}

/** Deliveries Drawer for WhatsApp Campaigns */
function CampaignDeliveriesDrawer({ campaign, onClose, onRefresh }) {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');

  const loadDeliveries = async () => {
    if (!campaign?._id) return;
    setLoading(true);
    try {
      const res = await api.get(`/tpo/whatsapp/campaigns/${campaign._id}/deliveries`, {
        params: { status: statusFilter || undefined },
      });
      setDeliveries(res.data);
    } catch (e) {
      showError(e);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadDeliveries();
  }, [campaign?._id, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const statusColors = {
    Queued: 'default',
    Sent: 'blue',
    Delivered: 'cyan',
    Read: 'green',
    Failed: 'error',
    Retry: 'warning',
  };

  return (
    <Drawer
      open={!!campaign}
      onClose={onClose}
      width={920}
      title={<span><WhatsAppOutlined style={{ color: '#25D366' }} /> Deliveries: {campaign?.title}</span>}
      extra={<Button icon={<ReloadOutlined />} onClick={loadDeliveries}>Refresh</Button>}
    >
      {campaign && (
        <>
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={4}><Card size="small"><Statistic title="Eligible" value={campaign.eligibleCount} /></Card></Col>
            <Col span={4}><Card size="small"><Statistic title="Sent" value={campaign.sentCount} valueStyle={{ color: '#1677ff' }} /></Card></Col>
            <Col span={4}><Card size="small"><Statistic title="Delivered" value={campaign.deliveredCount} valueStyle={{ color: '#13c2c2' }} /></Card></Col>
            <Col span={4}><Card size="small"><Statistic title="Read" value={campaign.readCount} valueStyle={{ color: '#52c41a' }} /></Card></Col>
            <Col span={4}><Card size="small"><Statistic title="Failed" value={campaign.failedCount} valueStyle={{ color: '#f5222d' }} /></Card></Col>
            <Col span={4}><Card size="small"><Statistic title="Status" value={campaign.status} valueStyle={{ fontSize: 16 }} /></Card></Col>
          </Row>

          <div style={{ marginBottom: 12 }}>
            <Select
              placeholder="Filter delivery status"
              allowClear
              style={{ width: 160 }}
              value={statusFilter}
              onChange={setStatusFilter}
              options={opts(['Queued', 'Sent', 'Delivered', 'Read', 'Failed', 'Retry'])}
            />
          </div>

          <Table
            size="small"
            rowKey="_id"
            loading={loading}
            dataSource={deliveries}
            scroll={{ x: 'max-content' }}
            pagination={{ pageSize: 20 }}
            columns={[
              { title: 'Student', render: (_, r) => `${r.student?.rollNumber} · ${r.student?.firstName} ${r.student?.lastName || ''}` },
              { title: 'Mobile', dataIndex: 'to' },
              { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={statusColors[v] || 'default'}>{v}</Tag> },
              { title: 'Meta Message ID', dataIndex: 'metaMessageId', render: (v) => v ? <code>{v.slice(-12)}</code> : '—' },
              { title: 'Delivered At', dataIndex: 'deliveredAt', render: (v) => v ? fmtDateTime(v) : '—' },
              { title: 'Read At', dataIndex: 'readAt', render: (v) => v ? fmtDateTime(v) : '—' },
              { title: 'Failure Reason', dataIndex: 'failureReason', render: (v) => v ? <span style={{ color: '#cf1322' }}>{v}</span> : '—' },
            ]}
          />
        </>
      )}
    </Drawer>
  );
}

export function DeliveryDrawer({ notification, onClose }) {
  return (
    <Drawer open={!!notification} onClose={onClose} width={900} title={notification?.title}>
      {notification && <>
        <Typography.Paragraph type="secondary">{notification.message}</Typography.Paragraph>
        <DataTable resource="deliveries" fixed={{ notification: notification._id }} storageKey="deliv" exportTitle="Delivery history"
          columns={[col('Student', 'student.rollNumber', { render: (_, r) => `${r.student?.rollNumber} · ${r.student?.firstName} ${r.student?.lastName || ''}` }), col('Mobile', 'student.mobile'), col('Email', 'student.collegeEmail'), col('Channel', 'channel'), col('To', 'to'), col('Message', 'message', { ellipsis: true, width: 260 }), col('Date', 'createdAt', { render: fmtDateTime }), col('Delivery', 'status', { render: (v) => <StatusTag value={v} /> }), col('Failure reason', 'failureReason')]}
          filters={[{ name: 'channel', label: 'Channel', options: ['portal', 'email', 'whatsapp', 'sms'] }, { name: 'status', label: 'Status', options: OPTIONS.notifyCategory && ['Queued', 'Sent', 'Delivered', 'Read', 'Failed', 'Retry'] }]} />
      </>}
    </Drawer>
  );
}

function ComposeDrawer({ open, onClose, onSent, onOpenCampaign }) {
  const [form] = Form.useForm();
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState(false);
  const v = Form.useWatch([], form) || {};
  const key = JSON.stringify({ g: v.recipientGroup, d: v.drive, r: v.round, dp: v.departments, b: v.batches, s: v.students });
  useEffect(() => {
    if (!open || !v.recipientGroup) return undefined;
    const t = setTimeout(() => api.post('/tpo/notifications/preview', { group: v.recipientGroup, drive: v.drive, round: v.round, departments: v.departments, batches: v.batches, students: v.students }).then((r) => setCount(r.data.count)).catch(() => setCount(null)), 300);
    return () => clearTimeout(t);
  }, [key, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const needsDrive = ['Eligible Students', 'Registered Students', 'Appeared Students', 'Selected Students'].includes(v.recipientGroup);
  const needsRound = ['Qualified Students', 'Rejected Students'].includes(v.recipientGroup);
  const submit = async () => {
    const x = await form.validateFields();
    setBusy(true);
    try {
      await api.post('/tpo/notifications/send', { ...x, scheduledAt: x.scheduledAt?.toISOString(), sendNow: x.when !== 'later' });
      message.success(x.when === 'later' ? 'Scheduled' : 'Sent'); form.resetFields(); onSent(); onClose();
    } catch (e) { showError(e); }
    setBusy(false);
  };
  return (
    <Drawer open={open} onClose={onClose} width={760} title="New notification" extra={<Space><Button onClick={onClose}>Cancel</Button><Button type="primary" icon={<SendOutlined />} loading={busy} onClick={submit}>{v.when === 'later' ? 'Schedule' : `Send${count != null ? ` to ${count}` : ''}`}</Button></Space>}>
      <Form form={form} layout="vertical" initialValues={{ category: 'General', channels: ['portal', 'email'], when: 'now', recipientGroup: 'All Students', message: TEMPLATES.General }}
        onValuesChange={(ch) => { if (ch.category && TEMPLATES[ch.category]) form.setFieldValue('message', TEMPLATES[ch.category]); }}>
        <Row gutter={12}>
          <Col span={16}><Form.Item name="title" label="Notification title" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col span={8}><Form.Item name="category" label="Category"><Select options={opts(OPTIONS.notifyCategory)} /></Form.Item></Col>
          <Col span={12}><Form.Item name="recipientGroup" label="Recipients" rules={[{ required: true }]} extra={count != null && <b style={{ color: '#1a56db' }}>Will reach {count} students</b>}><Select options={opts(OPTIONS.recipientGroups)} /></Form.Item></Col>
          <Col span={12}><Form.Item name="company" label="Company"><LookupSelect resource="companies" /></Form.Item></Col>
          {(needsDrive || needsRound) && <Col span={12}><Form.Item name="drive" label="Drive" rules={[{ required: true }]}><LookupSelect resource="drives" render={driveLabel} /></Form.Item></Col>}
          {needsRound && <Col span={12}><Form.Item name="round" label="Round" rules={[{ required: true }]}><LookupSelect resource="rounds" filter={v.drive ? { drive: v.drive } : undefined} render={(r) => `${r.number}. ${r.name}`} /></Form.Item></Col>}
          {v.recipientGroup !== 'Custom Student List' && <Col span={12}><Form.Item name="departments" label="Department filter"><LookupSelect resource="departments" mode="multiple" /></Form.Item></Col>}
          {v.recipientGroup === 'Batch' && <Col span={12}><Form.Item name="batches" label="Batches" rules={[{ required: true }]}><LookupSelect resource="batches" mode="multiple" /></Form.Item></Col>}
          {v.recipientGroup === 'Custom Student List' && <Col span={24}><Form.Item name="students" label="Students" rules={[{ required: true }]}><LookupSelect resource="students" render={studentLabel} mode="multiple" /></Form.Item></Col>}
          <Col span={24}><Form.Item name="channels" label="Channels" rules={[{ required: true, message: 'Choose at least one channel' }]}><Checkbox.Group options={[{ label: 'Student portal', value: 'portal' }, { label: 'Email', value: 'email' }, { label: 'WhatsApp', value: 'whatsapp' }, { label: 'SMS', value: 'sms' }]} /></Form.Item></Col>
          {(v.channels || []).includes('whatsapp') && (
            <Col span={24}>
              <Alert
                type="info"
                showIcon
                icon={<WhatsAppOutlined style={{ color: '#25D366' }} />}
                message="WhatsApp Business Message Notice"
                description={
                  <span>
                    Outbound business-initiated WhatsApp notifications require Meta approved templates. For bulk campaigns with dynamic templates, use the dedicated <a onClick={onOpenCampaign}>WhatsApp Campaign Manager</a>.
                  </span>
                }
                style={{ marginBottom: 12 }}
              />
            </Col>
          )}
          <Col span={24}><Form.Item name="message" label="Portal / SMS message" rules={[{ required: true }]} extra="Use {name} and {rollNumber} — they are filled in for each student."><Input.TextArea rows={4} showCount maxLength={1000} /></Form.Item></Col>
          {(v.channels || []).includes('email') && <><Col span={24}><Form.Item name="emailSubject" label="Email subject"><Input placeholder="Defaults to the title" /></Form.Item></Col><Col span={24}><Form.Item name="emailBody" label="Email body"><Input.TextArea rows={4} placeholder="Defaults to the message" /></Form.Item></Col></>}
          {(v.channels || []).includes('whatsapp') && <Col span={24}><Form.Item name="whatsappMessage" label="WhatsApp message"><Input.TextArea rows={3} placeholder="Defaults to the message" /></Form.Item></Col>}
          <Col span={12}><Form.Item name="when" label="When"><Radio.Group options={[{ label: 'Send now', value: 'now' }, { label: 'Schedule', value: 'later' }]} optionType="button" /></Form.Item></Col>
          {v.when === 'later' && <Col span={12}><Form.Item name="scheduledAt" label="Date & time" rules={[{ required: true }]}><DatePicker showTime={{ format: 'HH:mm' }} format="DD MMM YYYY HH:mm" style={{ width: '100%' }} /></Form.Item></Col>}
        </Row>
      </Form>
    </Drawer>
  );
}

/** Page 29 (TPO Reports), 39 (Admin Reports), 44 (Download centre) */
export function Reports({ portal = 'tpo', downloadCenter }) {
  const [list, setList] = useState([]);
  const [key, setKey] = useState('placement-summary');
  const [filters, setFilters] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const adminAllowed = ['placement-summary', 'year-wise', 'department-wise', 'company-wise', 'student-wise', 'highest-package', 'average-package', 'lowest-package', 'offer-status', 'joined-vs-not', 'unplaced', 'drive-wise', 'round-conversion', 'package-distribution', 'year-comparison', 'department-percentage'];
  const centerOnly = ['placement-summary', 'department-wise', 'company-wise', 'student-wise', 'highest-package', 'drive-wise', 'unplaced', 'offer-status', 'year-comparison'];
  useEffect(() => { api.get('/analytics/reports').then((r) => setList(r.data.filter((x) => (downloadCenter ? centerOnly.includes(x.key) : portal === 'tpo' || adminAllowed.includes(x.key))))).catch(showError); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (downloadCenter) return;
    setLoading(true);
    api.get(`/analytics/reports/${key}`, { params: filters }).then((r) => setData(r.data)).catch(showError).finally(() => setLoading(false));
  }, [key, JSON.stringify(filters)]); // eslint-disable-line react-hooks/exhaustive-deps
  const dl = (k, format) => download(`/analytics/reports/${k}`, { ...filters, format });
  const set = (f) => (val) => setFilters((p) => ({ ...p, [f]: val }));
  const F = (
    <Card size="small" style={{ marginBottom: 12 }}>
      <Space wrap>
        <LookupSelect resource="academic-years" placeholder="Academic year" value={filters.academicYear} onChange={set('academicYear')} style={{ width: 160 }} />
        <LookupSelect resource="departments" placeholder="Department" value={filters.department} onChange={set('department')} style={{ width: 160 }} />
        <LookupSelect resource="programs" placeholder="Program" value={filters.program} onChange={set('program')} style={{ width: 160 }} />
        <LookupSelect resource="batches" placeholder="Batch" value={filters.batch} onChange={set('batch')} style={{ width: 160 }} />
        <LookupSelect resource="companies" placeholder="Company" value={filters.company} onChange={set('company')} style={{ width: 160 }} />
        <LookupSelect resource="drives" render={driveLabel} placeholder="Drive" value={filters.drive} onChange={set('drive')} style={{ width: 220 }} />
        <Select allowClear placeholder="Drive type" value={filters.driveType} onChange={set('driveType')} options={opts(OPTIONS.driveType)} style={{ width: 130 }} />
        <Select allowClear placeholder="Placement type" value={filters.placementType} onChange={set('placementType')} options={opts(['On-campus', 'Off-campus'])} style={{ width: 140 }} />
        <Input allowClear placeholder="Job role" value={filters.jobRole} onChange={(e) => set('jobRole')(e.target.value)} style={{ width: 130 }} />
        <InputNumber placeholder="Min LPA" value={filters.minCtc} onChange={set('minCtc')} style={{ width: 100 }} /><InputNumber placeholder="Max LPA" value={filters.maxCtc} onChange={set('maxCtc')} style={{ width: 100 }} />
        {portal === 'tpo' && <><Select allowClear placeholder="Offer status" value={filters.offerStatus} onChange={set('offerStatus')} options={opts(OPTIONS.offerStatus)} style={{ width: 140 }} /><Select allowClear placeholder="Joining" value={filters.joiningStatus} onChange={set('joiningStatus')} options={opts(['Pending', 'Joined', 'Not Joined'])} style={{ width: 120 }} /></>}
        <Button onClick={() => setFilters({})}>Clear</Button>
      </Space>
    </Card>
  );
  if (downloadCenter) {
    return (
      <>
        <PageHeader title="Download Center" subtitle="Download permitted reports. Filters apply to every download." />
        {F}
        <Row gutter={[12, 12]}>
          {list.map((r) => (
            <Col xs={24} md={12} xl={8} key={r.key}>
              <Card size="small" title={r.title}>
                <Space><Button onClick={() => dl(r.key, 'xlsx')}>Excel</Button><Button onClick={() => dl(r.key, 'pdf')}>PDF</Button><Button onClick={() => dl(r.key, 'csv')}>CSV</Button></Space>
              </Card>
            </Col>
          ))}
        </Row>
      </>
    );
  }
  return (
    <>
      <PageHeader title={portal === 'tpo' ? 'Reports & Analytics' : 'Placement Reports'} subtitle={`${list.length} reports. Pick one, filter it, then view or download.`}
        extra={<><Button onClick={() => dl(key, 'xlsx')}>Excel</Button><Button onClick={() => dl(key, 'csv')}>CSV</Button><Button onClick={() => dl(key, 'pdf')}>PDF</Button><Button onClick={() => window.print()}>Print</Button></>} />
      <Row gutter={16}>
        <Col xs={24} lg={6}>
          <Card size="small" title="Reports" styles={{ body: { padding: 4, maxHeight: '70vh', overflow: 'auto' } }}>
            {list.map((r, i) => <div key={r.key} className={`report-item ${key === r.key ? 'active' : ''}`} onClick={() => setKey(r.key)}>{i + 1}. {r.title}</div>)}
          </Card>
        </Col>
        <Col xs={24} lg={18}>
          {F}
          <Card size="small" title={data?.title} extra={data && <Typography.Text type="secondary">{data.rows.length} rows</Typography.Text>}>
            <Table size="small" loading={loading} rowKey={(r, i) => i} dataSource={data?.rows || []} scroll={{ x: 'max-content' }} pagination={{ pageSize: 25, showSizeChanger: true }}
              columns={(data?.columns || []).map((c) => ({ title: c.title, dataIndex: c.key.split('.'), sorter: (a, b) => { const g = (o) => c.key.split('.').reduce((x, k) => x?.[k], o); const x = g(a); const y = g(b); return typeof x === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? '')); }, render: (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? fmtDate(v) : v ?? '—') }))} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

/** Page 30: Placement settings */
export function Settings() {
  const [form] = Form.useForm();
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const { can } = useAuth();
  useEffect(() => { api.get('/system/settings').then((r) => { form.setFieldsValue(r.data); setLoaded(true); }).catch(showError); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    try { await api.put('/system/settings', form.getFieldsValue(true)); message.success('Settings saved'); } catch (e) { showError(e); }
    setBusy(false);
  };
  const test = async (channel) => {
    let payload = { channel };
    if (channel === 'whatsapp') {
      let to = '';
      let text = 'Test from Placement Portal: Drive details have been updated. Please check the portal for the latest information.';
      const values = await new Promise((resolve) => Modal.confirm({
        title: 'Send a WhatsApp drive-update test',
        content: <Space direction="vertical" style={{ width: '100%' }}>
          <Input placeholder="Recipient in E.164 format, e.g. +919876543210" onChange={(e) => { to = e.target.value; }} />
          <Input.TextArea rows={3} defaultValue={text} onChange={(e) => { text = e.target.value; }} />
          <Typography.Text type="secondary">Only send to a recipient who has opted in to WhatsApp messages.</Typography.Text>
        </Space>,
        okText: 'Send test',
        onOk: () => resolve({ to, message: text }),
        onCancel: () => resolve(null),
      }));
      if (!values) return;
      payload = { ...payload, ...values };
    }
    try { const r = (await api.post('/system/settings/test', payload)).data; Modal.info({ title: `Test ${channel}`, content: `Status: ${r.status}${r.to ? ` · to ${r.to}` : ''}${r.messageId ? ` · message ID ${r.messageId}` : ''}${r.failureReason ? ` · ${r.failureReason}` : ''}` }); } catch (e) { showError(e); }
  };
  const T = (name, label, help) => <Col xs={24} md={12} lg={8}><Form.Item name={name} label={label} valuePropName="checked" tooltip={help}><Switch checkedChildren="On" unCheckedChildren="Off" /></Form.Item></Col>;
  const N = (name, label, extra = {}) => <Col xs={24} md={12} lg={8}><Form.Item name={name} label={label} tooltip={extra.help}><InputNumber style={{ width: '100%' }} {...extra} /></Form.Item></Col>;
  const S = (name, label, options) => <Col xs={24} md={12} lg={8}><Form.Item name={name} label={label}><Select options={opts(options)} /></Form.Item></Col>;
  const I = (name, label, type) => <Col xs={24} md={12} lg={8}><Form.Item name={name} label={label}>{type === 'password' ? <Input.Password /> : <Input />}</Form.Item></Col>;
  if (!loaded) return <Skeleton active />;
  return (
    <>
      <PageHeader title="Placement Settings" subtitle="College-wide rules. Changes apply immediately and are recorded in the audit log." extra={can('settings', 'edit') && <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>Save settings</Button>} />
      <Form form={form} layout="vertical" disabled={!can('settings', 'edit')}>
        <Card size="small">
          <Tabs items={[
            { key: 'g', label: 'General', children: <Row gutter={16}>{I(['general', 'collegeName'], 'College Name')}{I(['general', 'placementOfficeName'], 'Placement Office Name')}{I(['general', 'placementYear'], 'Placement Year')}{I(['general', 'defaultGraduationBatch'], 'Default Graduation Batch')}{S(['general', 'defaultDriveType'], 'Default Drive Type', OPTIONS.driveType)}{S(['general', 'currency'], 'Default Currency', ['INR', 'USD', 'EUR'])}{S(['general', 'packageDisplayFormat'], 'Package Display Format', ['LPA', 'Per annum', 'Per month'])}{S(['general', 'timeZone'], 'Time Zone', ['Asia/Kolkata', 'UTC'])}{S(['general', 'countingMethod'], 'Placement Counting Method', ['Unique students', 'All offers'])}<Col xs={24} md={12} lg={8}><Form.Item name={['general', 'collegeLogo']} label="College Logo"><FileField accept=".png,.jpg,.jpeg,.svg" /></Form.Item></Col></Row> },
            {
              key: 's', label: 'Student rules', children: <Row gutter={16}>{N(['studentRules', 'maxDrivesPerStudent'], 'Maximum drives per student', { min: 0, help: '0 = no limit' })}{T(['studentRules', 'multipleRegistrationAllowed'], 'Multiple registrations allowed')}{T(['studentRules', 'multipleOffersAllowed'], 'Multiple offers allowed', 'If off, a student can accept only one offer')}{T(['studentRules', 'alreadyPlacedCanRegister'], 'Placed students can register')}{T(['studentRules', 'withdrawalAllowed'], 'Withdrawal allowed')}{N(['studentRules', 'withdrawalDeadlineHours'], 'Withdrawal deadline (hours before drive)', { min: 0 })}{T(['studentRules', 'resumeMandatory'], 'Resume mandatory')}{T(['studentRules', 'consentRequired'], 'Student consent required')}{N(['studentRules', 'minProfileCompletion'], 'Minimum profile completion %', { min: 0, max: 100 })}{T(['studentRules', 'autoEligibility'], 'Auto eligibility')}
                <Col span={24}><Divider orientation="left" plain>Dream-company rule</Divider></Col>{T(['studentRules', 'dreamRuleEnabled'], 'Enable dream-company rule', 'Placed students may only apply to drives paying at least the multiplier × their best offer')}{N(['studentRules', 'dreamRuleMultiplier'], 'Package multiplier', { min: 1, step: 0.1 })}</Row>
            },
            { key: 'r', label: 'Result rules', children: <Row gutter={16}>{T(['resultRules', 'resultEditingAllowed'], 'Editing published results allowed')}{T(['resultRules', 'resultApprovalRequired'], 'Result approval required')}{T(['resultRules', 'resultImportAllowed'], 'Result import (Excel) allowed')}{T(['resultRules', 'autoShortlisting'], 'Auto shortlisting by cutoff')}{T(['resultRules', 'shortlistPublicationRequired'], 'Shortlist publication required')}{T(['resultRules', 'finalSelectionApproval'], 'Final selection approval')}</Row> },
            { key: 'o', label: 'Offer rules', children: <Row gutter={16}>{T(['offerRules', 'offerAcceptanceRequired'], 'Offer acceptance required')}{N(['offerRules', 'offerResponseDeadlineDays'], 'Offer response deadline (days)', { min: 1 })}{T(['offerRules', 'joiningConfirmation'], 'Joining confirmation')}{T(['offerRules', 'proofRequired'], 'Proof required (off-campus)')}{S(['offerRules', 'countPlacementOn'], 'Count placement on', ['Offer Accepted', 'Joined'])}</Row> },
            {
              key: 'n', label: 'Notifications', children: (
                <Row gutter={16}>
                  <Col span={24}><Divider orientation="left" plain>Email (SMTP) <Button size="small" icon={<ExperimentOutlined />} onClick={() => test('email')}>Send test</Button></Divider></Col>
                  {I(['notificationRules', 'smtp', 'host'], 'SMTP host')}{N(['notificationRules', 'smtp', 'port'], 'Port')}{I(['notificationRules', 'smtp', 'user'], 'Username')}{I(['notificationRules', 'smtp', 'password'], 'Password', 'password')}{I(['notificationRules', 'smtp', 'from'], 'From address')}{T(['notificationRules', 'smtp', 'secure'], 'Use SSL')}
                  <Col span={24}><Divider orientation="left" plain>WhatsApp (Official Meta Cloud API)</Divider></Col>
                  <Col span={24}>
                    <WhatsAppSettingsSection />
                  </Col>
                  <Col span={24}><Divider orientation="left" plain>SMS <Button size="small" icon={<ExperimentOutlined />} onClick={() => test('sms')}>Send test</Button></Divider></Col>
                  {S(['notificationRules', 'sms', 'provider'], 'Provider', ['Simulated', 'MSG91', 'Twilio', 'Textlocal'])}{I(['notificationRules', 'sms', 'apiKey'], 'API key', 'password')}{I(['notificationRules', 'sms', 'sender'], 'Sender ID')}
                  <Col span={24}><Divider orientation="left" plain>Behaviour</Divider></Col>
                  {N(['notificationRules', 'retryLimit'], 'Retry limit', { min: 0, max: 10 })}{T(['notificationRules', 'autoNotifications'], 'Automatic notifications')}{T(['notificationRules', 'scheduledNotifications'], 'Scheduled notifications')}
                  <Col xs={24} md={12} lg={8}><Form.Item name={['notificationRules', 'defaultChannels']} label="Default channels for automatic messages"><Checkbox.Group options={[{ label: 'Portal', value: 'portal' }, { label: 'Email', value: 'email' }, { label: 'WhatsApp', value: 'whatsapp' }, { label: 'SMS', value: 'sms' }]} /></Form.Item></Col>
                </Row>
              )
            },
            { key: 'u', label: 'Uploads', children: <Row gutter={16}>{N(['uploads', 'maxResumeMb'], 'Maximum resume size (MB)', { min: 1, max: 10 })}<Col xs={24} md={12} lg={8}><Form.Item name={['uploads', 'resumeTypes']} label="Resume file types"><Select mode="multiple" options={opts(['pdf', 'doc', 'docx'])} /></Form.Item></Col></Row> },
          ]} />
        </Card>
      </Form>
    </>
  );
}

function WhatsAppSettingsSection() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testForm] = Form.useForm();
  const [testing, setTesting] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const res = await api.get('/tpo/whatsapp/status');
      setStatus(res.data);
    } catch (e) {
      setStatus({ configured: false, error: e.message });
    }
    setLoading(false);
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleTest = async () => {
    const v = await testForm.validateFields();
    setTesting(true);
    try {
      const res = await api.post('/tpo/whatsapp/test', v);
      Modal.success({
        title: 'WhatsApp Message Accepted by Meta',
        content: (
          <div>
            <p>Meta Cloud API has accepted and queued your message for delivery.</p>
            <p><b>Recipient:</b> {res.data.to}</p>
            <p><b>Meta Message ID:</b> <code>{res.data.metaMessageId}</code></p>
            <p><b>Status:</b> {res.data.status}</p>
          </div>
        ),
      });
      setTestModalOpen(false);
      testForm.resetFields();
    } catch (e) {
      showError(e);
    }
    setTesting(false);
  };

  return (
    <Card size="small" style={{ marginBottom: 16, border: '1px solid #d9d9d9' }}>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }}>
        <Col>
          <Space align="center">
            <WhatsAppOutlined style={{ fontSize: 24, color: '#25D366' }} />
            <div>
              <Typography.Title level={5} style={{ margin: 0 }}>
                Meta WhatsApp Business Platform – Cloud API
              </Typography.Title>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Direct server-to-Meta HTTPS integration without third-party intermediaries.
              </Typography.Text>
            </div>
          </Space>
        </Col>
        <Col>
          <Space>
            <Button size="small" icon={<SyncOutlined />} onClick={loadStatus} loading={loading}>Refresh Status</Button>
            <Button
              size="small"
              type="primary"
              icon={<ExperimentOutlined />}
              onClick={() => setTestModalOpen(true)}
              disabled={!status?.configured}
              style={{ background: '#25D366', borderColor: '#25D366' }}
            >
              Send Test Message
            </Button>
          </Space>
        </Col>
      </Row>

      {status?.configured ? (
        <Alert
          type="success"
          showIcon
          icon={<CheckCircleOutlined />}
          message="Meta WhatsApp Cloud API is Configured and Active"
          description={
            <div style={{ marginTop: 8 }}>
              <Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }} bordered>
                <Descriptions.Item label="API Version">{status.apiVersion || 'v22.0'}</Descriptions.Item>
                <Descriptions.Item label="Phone Number ID"><code>{status.phoneNumberId || 'Configured in backend'}</code></Descriptions.Item>
                <Descriptions.Item label="WABA Account ID"><code>{status.businessAccountId || 'Configured in backend'}</code></Descriptions.Item>
                <Descriptions.Item label="Webhook Callback"><code>{status.webhook?.url}</code></Descriptions.Item>
                <Descriptions.Item label="Webhook Verify Token">{status.webhook?.verifyTokenSet ? <Tag color="green">Set in Server Environment</Tag> : <Tag color="orange">Missing</Tag>}</Descriptions.Item>
                <Descriptions.Item label="Access Token & Secret"><Tag color="green">Secured in Server Environment</Tag></Descriptions.Item>
              </Descriptions>
            </div>
          }
        />
      ) : (
        <Alert
          type="warning"
          showIcon
          icon={<InfoCircleOutlined />}
          message="Meta WhatsApp Cloud API is Not Configured"
          description={
            <div>
              <p>Configure the required Meta credentials in <code>server/.env</code> to activate direct WhatsApp messaging:</p>
              <ul>
                <li><code>META_WHATSAPP_ACCESS_TOKEN</code> – System User permanent access token from Meta Business Manager.</li>
                <li><code>META_WHATSAPP_PHONE_NUMBER_ID</code> – Phone number ID from Meta WhatsApp Cloud API dashboard.</li>
                <li><code>META_WHATSAPP_BUSINESS_ACCOUNT_ID</code> – WhatsApp Business Account ID.</li>
                <li><code>META_WHATSAPP_APP_SECRET</code> – Meta App Secret for webhook HMAC-SHA256 signature validation.</li>
                <li><code>META_WHATSAPP_VERIFY_TOKEN</code> – Secret token used to verify the webhook in Meta Developer portal.</li>
                <li><code>META_WHATSAPP_ENABLED=true</code></li>
              </ul>
              {status?.missing?.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <b>Missing variables:</b> {status.missing.map((m) => <Tag color="red" key={m}>{m}</Tag>)}
                </div>
              )}
            </div>
          }
        />
      )}

      <Card size="small" style={{ marginTop: 16, background: '#f0f5ff', borderColor: '#adc6ff' }}>
        <Space align="start">
          <SafetyCertificateOutlined style={{ fontSize: 20, color: '#1d39c4', marginTop: 2 }} />
          <div>
            <b>WhatsApp Business App Coexistence:</b>
            <Typography.Paragraph type="secondary" style={{ margin: 0, fontSize: 13 }}>
              Meta supports Coexistence for verified WhatsApp Business numbers. The college can continue using the official WhatsApp Business App on staff mobile phones for handling one-on-one student queries, while this Placement Portal uses the Meta Cloud API simultaneously to dispatch bulk automated placement drive alerts, seating passes, and round results without deregistering the number.
            </Typography.Paragraph>
          </div>
        </Space>
      </Card>

      <Collapse ghost style={{ marginTop: 12 }}>
        <Collapse.Panel header="Onboarding & Setup Instructions (Meta Cloud API & Existing Number)" key="1">
          <Typography.Paragraph>
            <b>1. Meta Developer App:</b> Create a Business-type app in the Meta Developers console (<a href="https://developers.facebook.com" target="_blank" rel="noreferrer">developers.facebook.com</a>), and add the "WhatsApp" product.
          </Typography.Paragraph>
          <Typography.Paragraph>
            <b>2. Permanent System User Access Token:</b> In Meta Business Manager, create a System User with admin privileges, generate a permanent access token with permissions <code>whatsapp_business_messaging</code> and <code>whatsapp_business_management</code>, and assign it to your WABA.
          </Typography.Paragraph>
          <Typography.Paragraph>
            <b>3. Coexistence Onboarding:</b> To keep using the mobile WhatsApp Business App with your existing college number, authorize the number under WhatsApp Account in Business Manager. Do NOT delete or deregister the number from the WhatsApp Business App.
          </Typography.Paragraph>
          <Typography.Paragraph>
            <b>4. Webhook Registration:</b> In Meta Developer console → WhatsApp → Configuration, enter Callback URL: <code>{status?.webhook?.url || 'http://your-domain/api/webhooks/whatsapp'}</code> and your chosen Verify Token. Subscribe to the <code>messages</code> field to receive Sent, Delivered, Read, and Inbound opt-out status events.
          </Typography.Paragraph>
        </Collapse.Panel>
      </Collapse>

      <Modal
        open={testModalOpen}
        onCancel={() => setTestModalOpen(false)}
        title="Send Meta WhatsApp Test Message"
        onOk={handleTest}
        confirmLoading={testing}
        okText="Send Test via Meta"
        okButtonProps={{ style: { background: '#25D366', borderColor: '#25D366' } }}
      >
        <Form form={testForm} layout="vertical">
          <Form.Item
            name="to"
            label="Recipient Mobile Number (E.164)"
            rules={[{ required: true, message: 'Please enter recipient number' }]}
            extra="e.g. +919876543210 or 10-digit Indian mobile. Must be opted in to test."
          >
            <Input placeholder="+919876543210" />
          </Form.Item>
          <Form.Item
            name="message"
            label="Test Message Text"
            initialValue="Hello from Placement Portal! This is a test message via Meta WhatsApp Cloud API."
          >
            <Input.TextArea rows={3} />
          </Form.Item>
          <Alert
            type="info"
            showIcon
            message="Meta Message Note"
            description="Meta allows free-form text messages to recipients within a 24-hour customer service window, or to test numbers in development mode. For new business-initiated conversations, an approved Meta template is automatically used in campaigns."
          />
        </Form>
      </Modal>
    </Card>
  );
}

/** Page 31: User management */
export function Users() {
  const { user: me } = useAuth();
  const [meta, setMeta] = useState(null);
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState(null);
  const [loading, setLoading] = useState(false);
  const load = () => { setLoading(true); api.get('/system/users', { params: { search } }).then((r) => setRows(r.data)).catch(showError).finally(() => setLoading(false)); };
  useEffect(() => { api.get('/system/users/meta').then((r) => setMeta(r.data)).catch(showError); }, []);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  const reset = async (u) => { try { const r = (await api.post(`/system/users/${u._id}/reset-password`, {})).data; Modal.success({ title: 'Password reset', content: <>Temporary password for <b>{u.username}</b>: <b>{r.temporaryPassword}</b></> }); } catch (e) { showError(e); } };
  return (
    <>
      <PageHeader title="User Management" subtitle="Staff and leadership accounts. Student logins are created automatically with each student."
        extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => setEdit({})}>Create user</Button>} />
      <Card size="small" styles={{ body: { padding: 0 } }} className="table-card">
        <div className="table-toolbar"><Input.Search allowClear placeholder="Search name, username, email, employee ID" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 320 }} /></div>
        <Table size="middle" rowKey="_id" loading={loading} dataSource={rows} scroll={{ x: 'max-content' }} pagination={{ pageSize: 20 }}
          columns={[{ title: 'Name', dataIndex: 'fullName' }, { title: 'Employee ID', dataIndex: 'employeeId' }, { title: 'Username', dataIndex: 'username' }, { title: 'Email', dataIndex: 'email' }, { title: 'Mobile', dataIndex: 'mobile' },
          { title: 'Role', dataIndex: 'role', render: (v) => <Tag color={meta?.adminRoles.includes(v) ? 'purple' : 'blue'}>{v}</Tag> }, { title: 'Portal', dataIndex: 'role', render: (v) => (meta?.adminRoles.includes(v) ? 'Leadership (read-only)' : 'TPO Office') },
          { title: 'Department', dataIndex: ['department', 'code'] }, { title: 'Designation', dataIndex: 'designation' }, { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> }, { title: 'Last login', dataIndex: 'lastLogin', render: fmtDateTime },
          { title: '', render: (_, u) => <Space><Button size="small" onClick={() => setEdit(u)}>Edit</Button><Button size="small" icon={<KeyOutlined />} onClick={() => reset(u)}>Reset</Button></Space> }]} />
      </Card>
      {meta && <UserDrawer user={edit} meta={meta} onClose={() => setEdit(null)} onSaved={load} canPerms={meta.superRoles.includes(me.role)} />}
    </>
  );
}

function UserDrawer({ user, meta, onClose, onSaved, canPerms }) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const role = Form.useWatch('role', form);
  const restricted = Form.useWatch('restricted', form);
  const isNew = user && !user._id;
  useEffect(() => {
    if (!user) return;
    form.resetFields();
    const perms = user.permissions || {};
    form.setFieldsValue({ status: 'Active', ...user, department: user.department?._id || user.department, restricted: Object.keys(perms).length > 0, permissions: perms });
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    const v = await form.validateFields();
    const { restricted: r, ...data } = v;
    if (canPerms && meta.tpoRoles.includes(data.role)) data.permissions = r ? data.permissions || {} : {};
    setBusy(true);
    try {
      if (isNew) await api.post('/system/users', data); else await api.put(`/system/users/${user._id}`, data);
      message.success('Saved'); onSaved(); onClose();
    } catch (e) { message.error(errMsg(e)); }
    setBusy(false);
  };
  const tpoRole = meta.tpoRoles.includes(role);
  return (
    <Drawer open={!!user} onClose={onClose} width={820} title={isNew ? 'Create user' : `Edit ${user?.fullName}`} extra={<Space><Button onClick={onClose}>Cancel</Button><Button type="primary" loading={busy} onClick={submit}>Save</Button></Space>}>
      <Form form={form} layout="vertical" requiredMark="optional">
        <Row gutter={12}>
          <Col span={12}><Form.Item name="fullName" label="Full Name" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="employeeId" label="Employee ID" rules={[{ required: true }]}><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="username" label="Username" rules={[{ required: true }, { pattern: /^[a-z0-9._-]+$/i, message: 'Letters, numbers, dot, dash only' }]}><Input disabled={!isNew} /></Form.Item></Col>
          <Col span={12}><Form.Item name="email" label="Email" rules={[{ required: true, type: 'email' }]}><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="mobile" label="Mobile" rules={[{ pattern: /^\d{10}$/, message: '10 digits' }]}><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="designation" label="Designation"><Input /></Form.Item></Col>
          <Col span={12}><Form.Item name="role" label="Role" rules={[{ required: true }]}><Select options={[{ label: 'TPO Office (can change data)', options: opts(meta.tpoRoles) }, { label: 'Leadership (read-only)', options: opts(meta.adminRoles) }]} /></Form.Item></Col>
          <Col span={12}><Form.Item name="department" label="Department" rules={[{ required: meta.deptScoped.includes(role), message: 'Required for department-scoped roles' }]} extra={meta.deptScoped.includes(role) && 'This user will only see their own department.'}><LookupSelect resource="departments" /></Form.Item></Col>
          {isNew && <><Col span={12}><Form.Item name="password" label="Password" rules={[{ required: true }, { min: 8 }]}><Input.Password /></Form.Item></Col><Col span={12}><Form.Item name="confirmPassword" label="Confirm Password" dependencies={['password']} rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_, v) => (v === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))) })]}><Input.Password /></Form.Item></Col></>}
          <Col span={12}><Form.Item name="status" label="Account Status"><Select options={opts(['Active', 'Inactive'])} /></Form.Item></Col>
        </Row>
        {tpoRole && canPerms && !meta.superRoles.includes(role) && (
          <>
            <Divider orientation="left" plain>Operational permissions</Divider>
            <Form.Item name="restricted" valuePropName="checked"><Checkbox>Restrict this user to specific modules and actions (otherwise full access)</Checkbox></Form.Item>
            {restricted && (
              <Table size="small" pagination={false} rowKey={(m) => m} dataSource={meta.modules} columns={[{ title: 'Module', render: (m) => <span style={{ textTransform: 'capitalize' }}>{m}</span> }, ...meta.actions.map((a) => ({ title: a, render: (m) => <Form.Item noStyle shouldUpdate>{({ getFieldValue, setFieldValue }) => { const list = getFieldValue(['permissions', m]) || []; return <Checkbox checked={list.includes(a)} onChange={(e) => setFieldValue(['permissions', m], e.target.checked ? [...new Set([...list, a, 'view'])] : list.filter((x) => x !== a))} />; }}</Form.Item> }))]} />
            )}
          </>
        )}
        {meta.adminRoles.includes(role) && <Alert type="info" showIcon message="Leadership accounts are read-only. The server blocks every create, edit and delete from these accounts." />}
      </Form>
    </Drawer>
  );
}

/** Page 32: Audit log */
export function AuditLog() {
  const [view, setView] = useState(null);
  return (
    <>
      <PageHeader title="Audit Log" subtitle="Every change, login and export — who did it, when and what changed. Records cannot be edited or deleted." />
      <DataTable
        resource="audit" exportTitle="Audit log" searchPlaceholder="Search user, action, module" onRowClick={setView}
        columns={[col('When', 'createdAt', { render: fmtDateTime, sorter: true }), col('User', 'userName'), col('Role', 'role'), col('Action', 'action'), col('Module', 'module'), col('Entity', 'entity'), col('Entity ID', 'entityId'), col('IP Address', 'ip'), col('Status', 'status', { render: (v) => <StatusTag value={v === 'Success' ? 'Completed' : v} /> }), col('Reason', 'reason')]}
        filters={[{ name: 'module', label: 'Module', options: ['auth', 'academics', 'students', 'companies', 'drives', 'eligibility', 'registration', 'rooms', 'attendance', 'rounds', 'results', 'selection', 'offers', 'placements', 'notifications', 'reports', 'settings', 'users'] }, { name: 'createdAt', label: 'Date', type: 'dateRange' }, { name: 'status', label: 'Status', options: ['Success', 'Failed'] }]}
      />
      <Drawer open={!!view} onClose={() => setView(null)} width={900} title={view && `${view.action} · ${view.module}`}>
        {view && <AuditDiff before={view.previousData} after={view.updatedData} />}
      </Drawer>
    </>
  );
}

function flatten(o, p = '', out = {}) {
  if (o && typeof o === 'object' && !Array.isArray(o)) { for (const [k, v] of Object.entries(o)) if (!['_id', '__v', 'createdAt', 'updatedAt', 'passwordHash'].includes(k)) flatten(v, p ? `${p}.${k}` : k, out); } else out[p] = Array.isArray(o) ? JSON.stringify(o) : o;
  return out;
}
function AuditDiff({ before, after }) {
  const a = flatten(before || {}); const b = flatten(after || {});
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const rows = keys.map((k) => ({ k, before: a[k], after: b[k], changed: JSON.stringify(a[k]) !== JSON.stringify(b[k]) }));
  const [onlyChanged, setOnly] = useState(true);
  if (!keys.length) return <Typography.Text type="secondary">No data snapshot for this event.</Typography.Text>;
  return (
    <>
      <Checkbox checked={onlyChanged} onChange={(e) => setOnly(e.target.checked)} style={{ marginBottom: 8 }}>Show changed fields only</Checkbox>
      <Table size="small" rowKey="k" pagination={false} dataSource={onlyChanged && before && after ? rows.filter((r) => r.changed) : rows} rowClassName={(r) => (r.changed && before && after ? 'row-changed' : '')}
        columns={[{ title: 'Field', dataIndex: 'k', width: 220 }, { title: 'Before', dataIndex: 'before', render: (v) => <span style={{ wordBreak: 'break-word' }}>{String(v ?? '—')}</span> }, { title: 'After', dataIndex: 'after', render: (v) => <span style={{ wordBreak: 'break-word' }}>{String(v ?? '—')}</span> }]} />
    </>
  );
}
