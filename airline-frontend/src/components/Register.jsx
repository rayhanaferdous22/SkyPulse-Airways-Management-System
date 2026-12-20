import React, { useState } from 'react';
import API from '../api';

const Register = ({ switchToLogin }) => {
    const [formData, setFormData] = useState({ name: '', email: '', password: '', role: 'user' });
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        setLoading(true);
        try {
            await API.post('/register', formData);
            setSuccess('Account created! Redirecting to login...');
            setTimeout(() => {
                switchToLogin();
            }, 1500);
        } catch (err) {
            setError(err.response?.data?.message || 'Registration failed. Try another email.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="glass-card">
            <h2 style={{ textAlign: 'center', marginBottom: '8px', fontSize: '26px' }}>Join SkyPulse</h2>
            <p style={{ textAlign: 'center', marginBottom: '25px', opacity: 0.8, fontSize: '14px' }}>
                Create an account to start booking flights
            </p>

            {error && (
                <div style={{ background: 'rgba(255, 77, 77, 0.25)', border: '1px solid #ff4d4d', padding: '10px', borderRadius: '6px', marginBottom: '15px', fontSize: '14px', textAlign: 'center' }}>
                    {error}
                </div>
            )}
            {success && (
                <div style={{ background: 'rgba(46, 204, 113, 0.25)', border: '1px solid #2ecc71', padding: '10px', borderRadius: '6px', marginBottom: '15px', fontSize: '14px', textAlign: 'center' }}>
                    {success}
                </div>
            )}

            <form onSubmit={handleSubmit}>
                <label style={{ fontSize: '13px', fontWeight: '600' }}>Full Name</label>
                <input 
                    type="text" 
                    placeholder="Enter your full name" 
                    value={formData.name} 
                    onChange={(e) => setFormData({...formData, name: e.target.value})} 
                    required 
                    className="glass-input"
                />

                <label style={{ fontSize: '13px', fontWeight: '600' }}>Email Address</label>
                <input 
                    type="email" 
                    placeholder="Enter your email" 
                    value={formData.email} 
                    onChange={(e) => setFormData({...formData, email: e.target.value})} 
                    required 
                    className="glass-input"
                />

                <label style={{ fontSize: '13px', fontWeight: '600' }}>Password</label>
                <input 
                    type="password" 
                    placeholder="Minimum 6 characters" 
                    value={formData.password} 
                    onChange={(e) => setFormData({...formData, password: e.target.value})} 
                    required 
                    className="glass-input"
                />

                <button type="submit" className="primary-btn" disabled={loading}>
                    {loading ? 'Creating Account...' : 'Register Now 🚀'}
                </button>
            </form>

            <p style={{ marginTop: '20px', textAlign: 'center', fontSize: '14px' }}>
                Already have an account?{' '}
                <span 
                    onClick={switchToLogin} 
                    style={{ color: '#97feed', cursor: 'pointer', fontWeight: 'bold', textDecoration: 'underline' }}>
                    Sign In
                </span>
            </p>
        </div>
    );
};

export default Register;