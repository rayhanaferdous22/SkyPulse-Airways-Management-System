import React, { useState, useEffect } from 'react';
import Login from './components/Login';
import Register from './components/Register';
import Dashboard from './Dashboard';
import AdminDashboard from './AdminDashboard';
import api from './api';

function App() {
  const [authView, setAuthView] = useState('login');
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user')) || null);
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');

  useEffect(() => {
    document.body.className = theme === 'light' ? 'light-theme' : '';
    localStorage.setItem('theme', theme);
  }, [theme]);

  // 2-Step Forgot Password Modal States
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetStep, setResetStep] = useState(1); // 1: Verify Email, 2: New Password
  const [resetEmail, setResetEmail] = useState('');
  const [verifiedName, setVerifiedName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMsg, setResetMsg] = useState({ type: '', text: '' });

  const handleUserUpdate = (updatedUser) => {
    setUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(updatedUser));
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setAuthView('login');
  };

  const openResetModal = () => {
    setResetModalOpen(true);
    setResetStep(1);
    setResetEmail('');
    setVerifiedName('');
    setNewPassword('');
    setConfirmPassword('');
    setResetMsg({ type: '', text: '' });
  };

  const handleVerifyEmail = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMsg({ type: '', text: '' });

    try {
      const res = await api.post('/password/verify-email', { email: resetEmail });
      if (res.data.status) {
        setVerifiedName(res.data.name);
        setResetStep(2);
        setResetMsg({ type: 'success', text: res.data.message });
      }
    } catch (err) {
      setResetMsg({
        type: 'error',
        text: err.response?.data?.message || 'Unable to verify email address.',
      });
    } finally {
      setResetLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMsg({ type: '', text: '' });

    try {
      const res = await api.post('/password/reset', {
        email: resetEmail,
        new_password: newPassword,
        new_password_confirmation: confirmPassword,
      });

      if (res.data.status) {
        setResetMsg({ type: 'success', text: res.data.message });
        setTimeout(() => {
          setResetModalOpen(false);
          setAuthView('login');
        }, 1600);
      }
    } catch (err) {
      setResetMsg({
        type: 'error',
        text: err.response?.data?.message || 'Password reset failed. Please check inputs.',
      });
    } finally {
      setResetLoading(false);
    }
  };

  const getStrength = (pwd) => {
    if (!pwd) return { label: '', color: 'transparent', width: '0%' };
    let score = 0;
    if (pwd.length >= 6) score++;
    if (pwd.length >= 10) score++;
    if (/[A-Z]/.test(pwd) && /[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;

    if (score <= 1) return { label: 'Weak', color: '#f87171', width: '33%' };
    if (score <= 3) return { label: 'Medium', color: '#fbbf24', width: '66%' };
    return { label: 'Strong', color: '#34d399', width: '100%' };
  };

  const pwdStrength = getStrength(newPassword);

  return (
    <div className="sky-container">
      {/* Motion Background Elements */}
      <div className="flying-plane">✈️</div>
      <div className="cloud cloud-1"></div>
      <div className="cloud cloud-2"></div>
      <div className="cloud cloud-3"></div>

      {/* Top Glass Navbar */}
      <header style={{
        padding: '18px 40px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: theme === 'light' ? '1px solid rgba(15,23,42,0.12)' : '1px solid rgba(255,255,255,0.12)',
        zIndex: 10
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: theme === 'light' ? '#0f172a' : '#fff' }}>
          <span style={{ fontSize: '26px' }}>🌐</span>
          <h1 style={{ fontSize: '22px', letterSpacing: '1.5px', fontWeight: '700' }}>
            SKYPULSE <span style={{ color: theme === 'light' ? '#0284c7' : '#97feed', fontWeight: '300' }}>AIRWAYS</span>
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Global Light / Dark Theme Switcher */}
          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title="Switch Light / Dark Theme"
            style={{
              padding: '7px 14px',
              borderRadius: '20px',
              border: '1px solid rgba(151, 254, 237, 0.45)',
              background: theme === 'dark' ? 'rgba(255,255,255,0.12)' : '#0f172a',
              color: '#97feed',
              cursor: 'pointer',
              fontWeight: 'bold',
              fontSize: '0.82rem',
              transition: '0.2s'
            }}
          >
            {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
          </button>

          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
              <span style={{ color: theme === 'light' ? '#0284c7' : '#97feed', fontWeight: '600' }}>
                {user.role === 'admin' ? '🛡️' : '👤'} {user.name} ({user.role || 'passenger'})
              </span>
              <button
                onClick={handleLogout}
                style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', background: '#ff4d4d', color: '#fff', cursor: 'pointer', fontWeight: 'bold' }}
              >
                Logout
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => setAuthView('login')}
                style={{
                  padding: '8px 18px',
                  borderRadius: '6px',
                  border: '1px solid rgba(255,255,255,0.3)',
                  background: authView === 'login' ? 'rgba(255,255,255,0.2)' : 'transparent',
                  color: theme === 'light' ? '#0f172a' : '#fff',
                  cursor: 'pointer',
                  fontWeight: '600'
                }}
              >
                Login
              </button>
              <button
                onClick={() => setAuthView('register')}
                style={{
                  padding: '8px 18px',
                  borderRadius: '6px',
                  border: '1px solid rgba(255,255,255,0.3)',
                  background: authView === 'register' ? 'rgba(255,255,255,0.2)' : 'transparent',
                  color: theme === 'light' ? '#0f172a' : '#fff',
                  cursor: 'pointer',
                  fontWeight: '600'
                }}
              >
                Register
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: user ? 'flex-start' : 'center', padding: '20px', zIndex: 10, overflowY: 'auto' }}>
        {user ? (
          user.role === 'admin' ? (
            <AdminDashboard user={user} theme={theme} />
          ) : (
            <Dashboard
              user={user}
              onUserUpdate={handleUserUpdate}
              theme={theme}
              onLogout={handleLogout}
            />
          )
        ) : authView === 'login' ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
            <Login
              switchToRegister={() => setAuthView('register')}
              onLoginSuccess={(userData) => setUser(userData)}
            />
            <button
              type="button"
              onClick={openResetModal}
              style={{
                marginTop: '14px',
                background: 'rgba(11, 25, 44, 0.55)',
                border: '1px solid rgba(151, 254, 237, 0.35)',
                color: '#97feed',
                padding: '8px 18px',
                borderRadius: '20px',
                fontSize: '0.88rem',
                fontWeight: '600',
                cursor: 'pointer',
                backdropFilter: 'blur(6px)'
              }}
            >
              🔑 Forgot your password? Reset Account Security
            </button>
          </div>
        ) : (
          <Register switchToLogin={() => setAuthView('login')} />
        )}
      </main>

      {/* 2-STEP PASSWORD RECOVERY MODAL */}
      {resetModalOpen && (
        <div style={modalBackdropStyle} onClick={() => setResetModalOpen(false)}>
          <div
            className="glass-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '440px',
              width: '92%',
              padding: '28px',
              background: 'linear-gradient(165deg, #0b192c 0%, #102a43 100%)',
              border: '1px solid rgba(151, 254, 237, 0.4)',
              color: '#fff'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{ fontSize: '0.78rem', letterSpacing: '1.5px', color: '#97feed', fontWeight: 'bold' }}>
                ACCOUNT RECOVERY • STEP {resetStep} OF 2
              </span>
              <button
                onClick={() => setResetModalOpen(false)}
                style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', borderRadius: '6px', width: '28px', height: '28px', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <h3 style={{ margin: '0 0 6px 0', fontSize: '1.3rem' }}>
              {resetStep === 1 ? '🔐 Verify Your Identity' : '🛡️ Create New Password'}
            </h3>
            <p style={{ fontSize: '0.85rem', opacity: 0.8, marginBottom: '18px' }}>
              {resetStep === 1
                ? 'Enter the email address associated with your SkyPulse Airways account.'
                : `Identity confirmed for ${verifiedName}. Choose a strong new password.`}
            </p>

            {resetMsg.text && (
              <div style={{
                background: resetMsg.type === 'success' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)',
                border: resetMsg.type === 'success' ? '1px solid #34d399' : '1px solid #f87171',
                color: resetMsg.type === 'success' ? '#a7f3d0' : '#fecaca',
                padding: '10px 12px',
                borderRadius: '8px',
                marginBottom: '15px',
                fontSize: '0.85rem'
              }}>
                {resetMsg.type === 'success' ? '✓ ' : '⚠️ '} {resetMsg.text}
              </div>
            )}

            {resetStep === 1 ? (
              <form onSubmit={handleVerifyEmail}>
                <label style={{ display: 'block', fontSize: '0.84rem', marginBottom: '6px', opacity: 0.9 }}>
                  Registered Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  style={resetInputStyle}
                />
                <button type="submit" disabled={resetLoading} className="primary-btn">
                  {resetLoading ? 'Verifying Account...' : 'Verify & Continue ➔'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetPassword}>
                <label style={{ display: 'block', fontSize: '0.84rem', marginBottom: '6px', opacity: 0.9 }}>
                  New Password
                </label>
                <div style={{ position: 'relative', marginBottom: '8px' }}>
                  <input
                    type={showResetPwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Minimum 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    style={{ ...resetInputStyle, marginBottom: 0, paddingRight: '40px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPwd(!showResetPwd)}
                    style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1rem' }}
                  >
                    {showResetPwd ? '🙈' : '👁️'}
                  </button>
                </div>

                {newPassword && (
                  <div style={{ marginBottom: '14px' }}>
                    <div style={{ height: '5px', width: '100%', background: 'rgba(255,255,255,0.15)', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: pwdStrength.width, background: pwdStrength.color, transition: '0.3s' }} />
                    </div>
                    <span style={{ fontSize: '0.75rem', color: pwdStrength.color, fontWeight: 'bold' }}>
                      Strength: {pwdStrength.label}
                    </span>
                  </div>
                )}

                <label style={{ display: 'block', fontSize: '0.84rem', marginBottom: '6px', opacity: 0.9 }}>
                  Confirm New Password
                </label>
                <input
                  type={showResetPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  style={resetInputStyle}
                />

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => { setResetStep(1); setResetMsg({ type: '', text: '' }); }}
                    style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.25)', background: 'transparent', color: '#fff', cursor: 'pointer' }}
                  >
                    ← Back
                  </button>
                  <button type="submit" disabled={resetLoading} className="primary-btn" style={{ flex: 1 }}>
                    {resetLoading ? 'Resetting...' : 'Reset Password ✓'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const modalBackdropStyle = {
  position: 'fixed',
  top: 0,
  left: 0,
  width: '100vw',
  height: '100vh',
  background: 'rgba(4, 12, 24, 0.72)',
  backdropFilter: 'blur(6px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
};

const resetInputStyle = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid rgba(255,255,255,0.28)',
  background: 'rgba(255,255,255,0.12)',
  color: '#fff',
  outline: 'none',
  fontSize: '0.95rem',
  marginBottom: '15px',
};

export default App;