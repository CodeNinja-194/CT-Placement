import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from './api';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [college, setCollege] = useState({});
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!localStorage.getItem('token')) { setLoading(false); return; }
    try {
      const r = await api.get('/auth/me');
      setUser(r.data.user); setCollege(r.data.college || {});
    } catch { localStorage.removeItem('token'); setUser(null); }
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const login = async (identifier, password) => {
    const r = await api.post('/auth/login', { identifier, password });
    localStorage.setItem('token', r.data.token);
    setUser(r.data.user);
    const me = await api.get('/auth/me');
    setCollege(me.data.college || {});
    return r.data.user;
  };
  const logout = async () => {
    try { await api.post('/auth/logout'); } catch { /* ignore */ }
    localStorage.removeItem('token');
    setUser(null);
    window.location.href = '/login';
  };

  // Mirrors server-side permission rules to hide buttons (server still enforces)
  const can = (module, action = 'view') => {
    if (!user) return false;
    if (user.portal !== 'tpo') return action === 'view';
    if (['TPO Head', 'System Administrator'].includes(user.role)) return true;
    const p = user.permissions || {};
    if (!Object.keys(p).length) return true;
    return (p[module] || []).includes(action);
  };

  return <AuthCtx.Provider value={{ user, college, loading, login, logout, refresh, can, setUser }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
