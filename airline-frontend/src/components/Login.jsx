import React, { useState } from 'react';
import API from '../api';

const Login = ({ switchToRegister, onLoginSuccess }) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const response = await API.post('/login', { email, password });
            localStorage.setItem('token', response.data.access_token);
            localStorage.setItem('user', JSON.stringify(response.data.user));
            
            if (onLoginSuccess) {
                onLoginSuccess(response.data.user);
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Invalid email or password!');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="glass-card">
            <h2 style={{ textAlign: 'center', marginBottom: '8px', fontSize: '26px' }}>Welcome Back</h2>
            <p style={{ textAlign: 'center', marginBottom: '25px', opacity: 0.8, fontSize: '14px' }}>
                Sign in to manage your SkyPulse flights
            </p>
            
            {error && (
                <div style={{ background: 'rgba(255, 77, 77, 0.25)', border: '1px solid #ff4d4d', padding: '10px', borderRadius: '6px', marginBottom: '15px', fontSize: '14px', textAlign: 'center' }}>
                    {error}
                </div>
            )}

            <form onSubmit={handleLogin}>
                <label style={{ fontSize: '13px', fontWeight: '600' }}>Email Address</label>
                <input 
                    type="email" 
                    placeholder="e.g. user@gmail.com"
                    value={email} 
                    onChange={(e) => setEmail(e.target.value)} 
                    required 
                    className="glass-input"
                />

                <label style={{ fontSize: '13px', fontWeight: '600' }}>Password</label>
                <input 
                    type="password" 
                    placeholder="••••••••"
                    value={password} 
                    onChange={(e) => setPassword(e.target.value)} 
                    required 
                    className="glass-input"
                />

                <button type="submit" className="primary-btn" disabled={loading}>
                    {loading ? 'Signing in...' : 'Sign In ✈️'}
                </button>
            </form>

            <p style={{ marginTop: '20px', textAlign: 'center', fontSize: '14px' }}>
                Don't have an account?{' '}
                <span 
                    onClick={switchToRegister} 
                    style={{ color: '#97feed', cursor: 'pointer', fontWeight: 'bold', textDecoration: 'underline' }}>
                    Create Account
                </span>
            </p>
        </div>
    );
};

export default Login;