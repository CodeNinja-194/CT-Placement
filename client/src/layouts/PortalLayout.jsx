import { useEffect, useState } from 'react';
import { Layout, Menu, Avatar, Dropdown, Badge, Button, Typography, Tag, Drawer, Grid, Modal, Form, Input, message, Alert } from 'antd';
import { BellOutlined, LogoutOutlined, KeyOutlined, MenuOutlined, UserOutlined, EyeOutlined } from '@ant-design/icons';
import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { api, errMsg } from '../api';

const { Sider, Header, Content } = Layout;

export default function PortalLayout({ menu, portal }) {
  const { user, college, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const screens = Grid.useBreakpoint();
  const mobile = !screens.lg;
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [pwdOpen, setPwdOpen] = useState(false);

  useEffect(() => {
    if (portal !== 'student') return undefined;
    const load = () => api.get('/me/notifications').then((r) => setUnread(r.data.unread)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [portal, loc.pathname]);

  useEffect(() => { if (user?.mustChangePassword) setPwdOpen(true); }, [user]);

  // Highlight the deepest matching menu item
  const flat = menu.flatMap((g) => (g.children ? g.children : [g])).filter((x) => x.key);
  const selected = flat.map((x) => x.key).filter((k) => loc.pathname === k || loc.pathname.startsWith(`${k}/`)).sort((a, b) => b.length - a.length)[0];
  const items = menu.map((g) => (g.children ? { type: 'group', label: g.label, children: g.children.map((c) => ({ key: c.key, icon: c.icon, label: c.label })) } : { key: g.key, icon: g.icon, label: g.label }));

  const menuEl = <Menu mode="inline" selectedKeys={[selected]} items={items} onClick={({ key }) => { nav(key); setOpen(false); }} style={{ borderInlineEnd: 0 }} />;
  const brand = (
    <div className="brand">
      <div className="brand-mark">{(college.name || 'P')[0]}</div>
      <div style={{ minWidth: 0 }}>
        <div className="brand-name">{college.name || 'Placement Portal'}</div>
        <div className="brand-sub">{portal === 'tpo' ? 'TPO Office' : portal === 'admin' ? 'Leadership (view only)' : 'Student Portal'}</div>
      </div>
    </div>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!mobile && <Sider width={248} theme="light" className="sider">{brand}{menuEl}</Sider>}
      <Drawer open={open && mobile} onClose={() => setOpen(false)} placement="left" width={270} styles={{ body: { padding: 0 } }} title={brand}>{menuEl}</Drawer>
      <Layout>
        <Header className="topbar">
          {mobile ? <Button type="text" icon={<MenuOutlined />} onClick={() => setOpen(true)} aria-label="Menu" /> : <span />}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {portal === 'admin' && <Tag icon={<EyeOutlined />} color="purple">Read-only access</Tag>}
            {portal === 'student' && (
              <Badge count={unread} size="small">
                <Button type="text" shape="circle" icon={<BellOutlined />} onClick={() => nav('/student/notifications')} aria-label="Notifications" />
              </Badge>
            )}
            <Dropdown menu={{ items: [
              { key: 'who', label: <div><b>{user?.fullName}</b><br /><Typography.Text type="secondary">{user?.role}</Typography.Text></div>, disabled: true },
              { type: 'divider' },
              ...(portal === 'student' ? [{ key: 'profile', icon: <UserOutlined />, label: 'My profile', onClick: () => nav('/student/profile') }] : []),
              { key: 'pwd', icon: <KeyOutlined />, label: 'Change password', onClick: () => setPwdOpen(true) },
              { key: 'out', icon: <LogoutOutlined />, label: 'Sign out', danger: true, onClick: logout },
            ] }}>
              <Button type="text" style={{ height: 40 }}>
                <Avatar size="small" style={{ background: '#1a56db' }}>{(user?.fullName || '?')[0]}</Avatar>
                {!mobile && <span style={{ marginLeft: 8 }}>{user?.fullName}</span>}
              </Button>
            </Dropdown>
          </div>
        </Header>
        <Content className="content"><Outlet /></Content>
      </Layout>
      <ChangePassword open={pwdOpen} forced={user?.mustChangePassword} onClose={() => setPwdOpen(false)} />
    </Layout>
  );
}

function ChangePassword({ open, onClose, forced }) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();
  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      await api.post('/auth/change-password', v);
      message.success('Password changed');
      form.resetFields(); await refresh(); onClose();
    } catch (e) { message.error(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Modal open={open} title="Change password" onOk={submit} confirmLoading={busy} onCancel={forced ? undefined : onClose} closable={!forced} maskClosable={!forced} cancelButtonProps={{ style: forced ? { display: 'none' } : undefined }} okText="Save password">
      {forced && <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Welcome! Please set your own password before you continue." />}
      <Form form={form} layout="vertical">
        <Form.Item name="currentPassword" label="Current password" rules={[{ required: true }]}><Input.Password autoFocus /></Form.Item>
        <Form.Item name="newPassword" label="New password" rules={[{ required: true }, { min: 8, message: 'At least 8 characters' }, { pattern: /(?=.*[A-Za-z])(?=.*\d)/, message: 'Use letters and numbers' }]} hasFeedback><Input.Password /></Form.Item>
        <Form.Item name="confirm" label="Confirm new password" dependencies={['newPassword']} hasFeedback rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_, v) => (!v || v === getFieldValue('newPassword') ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))) })]}><Input.Password /></Form.Item>
      </Form>
    </Modal>
  );
}

export const NotFound = () => <div style={{ padding: 48, textAlign: 'center' }}><Typography.Title level={4}>Page not found</Typography.Title><Link to="/">Go home</Link></div>;
