import { useEffect, useState } from 'react';
import { Form, Input, Button, Card, Typography, Alert, Collapse, Space, Tag } from 'antd';
import { UserOutlined, LockOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { api, errMsg } from '../api';

const DEMO = [
  ['TPO Head (full control)', 'tpo', 'Admin@123'], ['Placement Executive (restricted)', 'executive', 'Admin@123'],
  ['Principal (read-only)', 'principal', 'Admin@123'], ['HOD – CSE (own dept only)', 'hod.cse', 'Admin@123'], ['Student', 'student', 'Admin@123'],
];

export default function Login() {
  const { login, user } = useAuth();
  const nav = useNavigate();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [college, setCollege] = useState({});

  useEffect(() => { api.get('/auth/public').then((r) => setCollege(r.data)).catch(() => {}); }, []);
  useEffect(() => { if (user) nav(`/${user.portal}`, { replace: true }); }, [user, nav]);

  const submit = async (v) => {
    setBusy(true); setError(null);
    try { const u = await login(v.identifier, v.password); nav(`/${u.portal}`, { replace: true }); } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  };

  return (
    <div className="login-wrap">
      <div className="login-side">
        <div>
          <div className="brand-mark big">{(college.name || 'P')[0]}</div>
          <Typography.Title level={2} style={{ color: '#fff', marginTop: 24 }}>{college.name || 'Placement Portal'}</Typography.Title>
          <Typography.Paragraph style={{ color: 'rgba(255,255,255,.8)', fontSize: 16 }}>{college.office || 'Training & Placement Office'}</Typography.Paragraph>
          <ul className="login-points">
            <li>Every drive in one place, from eligibility to joining</li>
            <li>Results published once, with students notified automatically</li>
            <li>Live dashboards for the TPO, HODs and leadership</li>
          </ul>
        </div>
      </div>
      <div className="login-main">
        <Card style={{ width: '100%', maxWidth: 400 }} bordered={false}>
          <Typography.Title level={3} style={{ marginTop: 0 }}>Sign in</Typography.Title>
          <Typography.Paragraph type="secondary">Students can use their roll number.</Typography.Paragraph>
          {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
          <Form form={form} layout="vertical" onFinish={submit} requiredMark={false} size="large">
            <Form.Item name="identifier" label="Username, email or roll number" rules={[{ required: true, message: 'Enter your username or roll number' }]}>
              <Input prefix={<UserOutlined />} autoFocus autoComplete="username" />
            </Form.Item>
            <Form.Item name="password" label="Password" rules={[{ required: true, message: 'Enter your password' }]}>
              <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={busy}>Sign in</Button>
          </Form>
          <Collapse ghost style={{ marginTop: 16 }} items={[{ key: 'd', label: 'Demo accounts', children: (
            <Space direction="vertical" style={{ width: '100%' }}>
              {DEMO.map(([label, u, p]) => (
                <Button key={u} block onClick={() => { form.setFieldsValue({ identifier: u, password: p }); form.submit(); }} style={{ textAlign: 'left' }}>
                  <Tag>{u}</Tag>{label}
                </Button>
              ))}
            </Space>
          ) }]} />
        </Card>
      </div>
    </div>
  );
}
