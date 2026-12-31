import { useState, useEffect, useRef } from 'react';
import api from './api';

export default function AccountDrawer({
  isOpen,
  onClose,
  user,
  onUserUpdate,
  onAccountDeleted,
  theme = 'dark',
}) {
  const [activeSection, setActiveSection] = useState('profile');
  const [loading, setLoading] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const fileInputRef = useRef(null);

  // Profile & Travel Preference States
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [passportNumber, setPassportNumber] = useState(user?.passport_number || '');
  const [nationality, setNationality] = useState(user?.nationality || '');
  const [dateOfBirth, setDateOfBirth] = useState(user?.date_of_birth || '');
  const [seatPreference, setSeatPreference] = useState(user?.seat_preference || 'Any');
  const [mealPreference, setMealPreference] = useState(user?.meal_preference || 'Standard');

  // Password Change States
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Account Deletion States
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmDeleteCheck, setConfirmDeleteCheck] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setPassportNumber(user.passport_number || '');
      setNationality(user.nationality || '');
      setDateOfBirth(user.date_of_birth ? user.date_of_birth.split('T')[0] : '');
      setSeatPreference(user.seat_preference || 'Any');
      setMealPreference(user.meal_preference || 'Standard');
    }
  }, [user, isOpen]);

  if (!isOpen) return null;

  const isLight = theme === 'light';

  const initials = (user?.name || 'U')
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  // 1. Upload Profile Photo
  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('avatar', file);

    setPhotoLoading(true);
    setMessage({ type: '', text: '' });

    try {
      const res = await api.post(`/users/${user.id}/avatar`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data.status) {
        const updatedUser = res.data.user;
        localStorage.setItem('user', JSON.stringify(updatedUser));
        onUserUpdate(updatedUser);
        setMessage({ type: 'success', text: 'Profile photo updated!' });
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Failed to upload photo (Max 2MB, JPG/PNG).',
      });
    } finally {
      setPhotoLoading(false);
    }
  };

  // 2. Remove Profile Photo
  const handleRemovePhoto = async () => {
    setPhotoLoading(true);
    setMessage({ type: '', text: '' });
    try {
      const res = await api.delete(`/users/${user.id}/avatar`);
      if (res.data.status) {
        const updatedUser = res.data.user;
        localStorage.setItem('user', JSON.stringify(updatedUser));
        onUserUpdate(updatedUser);
        setMessage({ type: 'success', text: 'Profile photo removed.' });
      }
    } catch (err) {
      setMessage({ type: 'error', text: 'Could not remove photo.' });
    } finally {
      setPhotoLoading(false);
    }
  };

  // 3. Save Profile & Travel Preferences
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: '', text: '' });

    try {
      const res = await api.put(`/users/${user.id}/profile`, {
        name,
        phone,
        passport_number: passportNumber,
        nationality,
        date_of_birth: dateOfBirth || null,
        seat_preference: seatPreference,
        meal_preference: mealPreference,
      });

      if (res.data.status) {
        const updatedUser = res.data.user;
        localStorage.setItem('user', JSON.stringify(updatedUser));
        onUserUpdate(updatedUser);
        setMessage({ type: 'success', text: 'Profile & travel preferences saved!' });
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Failed to save changes.',
      });
    } finally {
      setLoading(false);
    }
  };

  // 4. Update Password
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: '', text: '' });

    try {
      const res = await api.put(`/users/${user.id}/password`, {
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: confirmPassword,
      });

      if (res.data.status) {
        setMessage({ type: 'success', text: 'Password updated successfully!' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Password update failed.',
      });
    } finally {
      setLoading(false);
    }
  };

  // 5. Delete Account Permanently
  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (!confirmDeleteCheck) {
      setMessage({ type: 'error', text: 'Please check the confirmation box first.' });
      return;
    }

    if (!deletePassword.trim()) {
      setMessage({ type: 'error', text: 'Please enter your password to confirm.' });
      return;
    }

    setLoading(true);
    setMessage({ type: '', text: '' });

    try {
      const res = await api.delete(`/users/${user.id}`, {
        params: { password: deletePassword },
        data: { password: deletePassword },
      });

      if (res.data?.status || res.status === 200) {
        alert(res.data?.message || 'Your account has been permanently deleted.');
        localStorage.removeItem('user');
        localStorage.removeItem('token');
        setDeletePassword('');
        setConfirmDeleteCheck(false);
        onClose();
        if (onAccountDeleted) {
          onAccountDeleted();
        } else {
          window.location.reload();
        }
      } else {
        setMessage({
          type: 'error',
          text: res.data?.message || 'Could not delete account. Please try again.',
        });
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Incorrect password or server error. Account not deleted.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={backdropStyle} onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '450px',
          height: '100vh',
          background: isLight ? '#f8fafc' : 'linear-gradient(180deg, #0b192c 0%, #102a43 100%)',
          color: isLight ? '#0f172a' : '#fff',
          borderLeft: '1px solid rgba(151, 254, 237, 0.35)',
          padding: '24px',
          overflowY: 'auto',
          boxShadow: '-12px 0 35px rgba(0,0,0,0.45)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
          <h3 style={{ margin: 0, color: isLight ? '#0284c7' : '#97feed' }}>
            ⚙️ Account & Traveler Center
          </h3>
          <button
            onClick={onClose}
            style={{
              background: '#ef4444',
              border: 'none',
              color: '#fff',
              borderRadius: '8px',
              padding: '5px 11px',
              cursor: 'pointer',
              fontWeight: 'bold',
            }}
          >
            ✕
          </button>
        </div>

        {/* Profile Photo Upload Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            padding: '15px',
            borderRadius: '14px',
            background: isLight ? '#ffffff' : 'rgba(255,255,255,0.07)',
            border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.15)',
            marginBottom: '18px',
          }}
        >
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt="Avatar"
              style={{
                width: '66px',
                height: '66px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2px solid #00d2ff',
              }}
            />
          ) : (
            <div
              style={{
                width: '66px',
                height: '66px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #97feed, #00d2ff)',
                color: '#0b192c',
                fontWeight: 'bold',
                fontSize: '1.3rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {initials}
            </div>
          )}

          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 'bold', fontSize: '1.05rem' }}>{user?.name}</div>
            <div style={{ fontSize: '0.8rem', opacity: 0.75, marginBottom: '8px' }}>{user?.email}</div>

            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              onChange={handlePhotoUpload}
              style={{ display: 'none' }}
            />

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={photoLoading}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  padding: '5px 11px',
                  borderRadius: '6px',
                  border: 'none',
                  background: '#0284c7',
                  color: '#fff',
                  fontSize: '0.78rem',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                }}
              >
                {photoLoading ? 'Uploading...' : '📷 Upload Photo'}
              </button>

              {user?.avatar_url && (
                <button
                  type="button"
                  disabled={photoLoading}
                  onClick={handleRemovePhoto}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: '1px solid #ef4444',
                    background: 'transparent',
                    color: '#ef4444',
                    fontSize: '0.78rem',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                  }}
                >
                  🗑️ Remove
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 3 Navigation Tabs */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '18px' }}>
          {[
            { id: 'profile', label: '👤 Profile' },
            { id: 'travel', label: '🍽️ Travel & Meal' },
            { id: 'security', label: '🔒 Security' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveSection(tab.id);
                setMessage({ type: '', text: '' });
              }}
              style={{
                padding: '9px 6px',
                borderRadius: '8px',
                border: activeSection === tab.id ? '2px solid #00d2ff' : '1px solid rgba(151,254,237,0.3)',
                background: activeSection === tab.id ? '#0b192c' : '#132a46',
                color: '#97feed',
                fontWeight: 'bold',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Status Alert */}
        {message.text && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              marginBottom: '15px',
              fontSize: '0.85rem',
              background: message.type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
              border: message.type === 'success' ? '1px solid #10b981' : '1px solid #ef4444',
              color: message.type === 'success' ? (isLight ? '#065f46' : '#a7f3d0') : (isLight ? '#991b1b' : '#fecaca'),
            }}
          >
            {message.type === 'success' ? '✓ ' : '⚠️ '} {message.text}
          </div>
        )}

        {/* TAB 1: PERSONAL PROFILE */}
        {activeSection === 'profile' && (
          <form onSubmit={handleSaveProfile}>
            <label style={labelStyle}>Full Name</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} style={fieldStyle(isLight)} />

            <label style={labelStyle}>Phone Number</label>
            <input type="text" placeholder="+880 1XXX-XXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} style={fieldStyle(isLight)} />

            <label style={labelStyle}>Passport Number</label>
            <input type="text" placeholder="e.g. A01234567" value={passportNumber} onChange={(e) => setPassportNumber(e.target.value)} style={fieldStyle(isLight)} />

            <label style={labelStyle}>Nationality</label>
            <input type="text" placeholder="e.g. Bangladeshi" value={nationality} onChange={(e) => setNationality(e.target.value)} style={fieldStyle(isLight)} />

            <label style={labelStyle}>Date of Birth</label>
            <input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} style={fieldStyle(isLight)} />

            <button type="submit" disabled={loading} className="primary-btn">
              {loading ? 'Saving...' : 'Save Personal Details ✓'}
            </button>
          </form>
        )}

        {/* TAB 2: TRAVEL & MEAL PREFERENCES */}
        {activeSection === 'travel' && (
          <form onSubmit={handleSaveProfile}>
            <label style={labelStyle}>💺 Preferred Cabin Seat</label>
            <select value={seatPreference} onChange={(e) => setSeatPreference(e.target.value)} style={fieldStyle(isLight)}>
              <option value="Any">No Preference (Any)</option>
              <option value="Window">Window Seat</option>
              <option value="Aisle">Aisle Seat</option>
              <option value="Extra Legroom">Extra Legroom / Exit Row</option>
            </select>

            <label style={labelStyle}>🍽️ In-Flight Meal Preference</label>
            <select value={mealPreference} onChange={(e) => setMealPreference(e.target.value)} style={fieldStyle(isLight)}>
              <option value="Standard">Standard Meal</option>
              <option value="Halal">Halal Meal (MOML)</option>
              <option value="Vegetarian">Vegetarian (VGML)</option>
              <option value="Vegan">Strict Vegan</option>
              <option value="Diabetic">Diabetic Friendly (DBML)</option>
              <option value="Gluten-Free">Gluten-Free (GFML)</option>
              <option value="Seafood">Seafood Platter (SFML)</option>
            </select>

            <div
              style={{
                padding: '12px',
                borderRadius: '10px',
                background: isLight ? '#e0f2fe' : 'rgba(151,254,237,0.1)',
                fontSize: '0.82rem',
                marginBottom: '16px',
              }}
            >
              ℹ️ Your saved seat & meal preferences will automatically apply to your upcoming SkyPulse Airways reservations.
            </div>

            <button type="submit" disabled={loading} className="primary-btn">
              {loading ? 'Saving Preferences...' : 'Save Travel & Meal Preferences ✓'}
            </button>
          </form>
        )}

        {/* TAB 3: SECURITY & ACCOUNT DELETION */}
        {activeSection === 'security' && (
          <div>
            <form onSubmit={handleChangePassword} style={{ marginBottom: '26px' }}>
              <h4 style={{ marginBottom: '10px', color: isLight ? '#0284c7' : '#97feed' }}>🔑 Change Password</h4>

              <label style={labelStyle}>Current Password</label>
              <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} style={fieldStyle(isLight)} />

              <label style={labelStyle}>New Password (min 6 chars)</label>
              <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} style={fieldStyle(isLight)} />

              <label style={labelStyle}>Confirm New Password</label>
              <input type="password" required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} style={fieldStyle(isLight)} />

              <button type="submit" disabled={loading} className="primary-btn">
                {loading ? 'Updating...' : 'Update Password ✓'}
              </button>
            </form>

            {/* Danger Zone */}
            <div
              style={{
                padding: '16px',
                borderRadius: '12px',
                border: '1px solid #ef4444',
                background: isLight ? '#fef2f2' : 'rgba(239, 68, 68, 0.12)',
              }}
            >
              <h4 style={{ color: '#ef4444', marginBottom: '6px' }}>⚠️ Danger Zone: Delete Account</h4>
              <p style={{ fontSize: '0.8rem', opacity: 0.85, marginBottom: '12px' }}>
                Permanently deletes your profile and booking history. This cannot be undone.
              </p>

              <form onSubmit={handleDeleteAccount}>
                <input
                  type="password"
                  required
                  placeholder="Enter password to confirm"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  style={fieldStyle(isLight)}
                />

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', marginBottom: '12px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={confirmDeleteCheck}
                    onChange={(e) => setConfirmDeleteCheck(e.target.checked)}
                  />
                  I understand my account will be permanently deleted.
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#dc2626',
                    color: '#fff',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                  }}
                >
                  {loading ? 'Deleting...' : 'Permanently Delete Account'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const backdropStyle = {
  position: 'fixed',
  top: 0,
  left: 0,
  width: '100vw',
  height: '100vh',
  background: 'rgba(0, 0, 0, 0.65)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  justifyContent: 'flex-end',
  zIndex: 1100,
};

const labelStyle = {
  display: 'block',
  fontSize: '0.82rem',
  marginBottom: '5px',
  fontWeight: '600',
  opacity: 0.9,
};

const fieldStyle = (isLight) => ({
  width: '100%',
  padding: '10px 12px',
  borderRadius: '8px',
  border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.28)',
  background: isLight ? '#ffffff' : '#132a46',
  color: isLight ? '#0f172a' : '#fff',
  outline: 'none',
  fontSize: '0.9rem',
  marginBottom: '14px',
});