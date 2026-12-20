import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import api from './api';

export default function FlightCrewPanel({ flights = [], theme = 'dark' }) {
  const isLight = theme === 'light';
  const assignSectionRef = useRef(null);

  const [crews, setCrews] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Search & Filter states for Readiness Monitor
  const [flightSearch, setFlightSearch] = useState('');
  const [readinessFilter, setReadinessFilter] = useState('all'); // 'all' | 'incomplete' | 'ready'
  const [crewSearch, setCrewSearch] = useState('');

  // Assign Form State
  const [assignForm, setAssignForm] = useState({
    flight_id: '',
    crew_id: '',
    duty_role: '',
  });
  const [roleFilterHint, setRoleFilterHint] = useState('');

  // Professional Modal State for Registering New Crew
  const [isCrewModalOpen, setIsCrewModalOpen] = useState(false);
  const [newCrew, setNewCrew] = useState({
    name: '',
    employee_id: '',
    role: 'Captain',
    license_number: '',
  });

  // Lock background scroll when modal is open
  useEffect(() => {
    if (isCrewModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isCrewModalOpen]);

  const notify = (type, text) => {
    setFeedback({ type, text });
    if (type === 'success') {
      setTimeout(() => setFeedback({ type: '', text: '' }), 4500);
    }
  };

  const fetchCrewData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/crews');
      setCrews(res.data?.crews || []);
      setAssignments(res.data?.assignments || []);
    } catch (err) {
      notify('error', err.response?.data?.message || 'Failed to load flight crew data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCrewData();
  }, []);

  // Active crews eligible for assignment
  const activeCrews = useMemo(
    () => crews.filter((c) => (c.status || 'active') === 'active'),
    [crews]
  );

  // Filtered active crews when quick-assigning a missing role
  const dropdownCrews = useMemo(() => {
    if (!roleFilterHint) return activeCrews;
    const matched = activeCrews.filter((c) =>
      c.role?.toLowerCase().includes(roleFilterHint.toLowerCase())
    );
    return matched.length > 0 ? matched : activeCrews;
  }, [activeCrews, roleFilterHint]);

  // Duty count per crew member
  const dutyCountMap = useMemo(() => {
    const map = {};
    assignments.forEach((a) => {
      map[a.crew_id] = (map[a.crew_id] || 0) + 1;
    });
    return map;
  }, [assignments]);

  // Flight-wise Crew Readiness Check
  const flightReadinessList = useMemo(() => {
    return flights.map((f) => {
      const assigned = assignments.filter((a) => String(a.flight_id) === String(f.id));
      const hasCaptain = assigned.some((a) =>
        (a.duty_role || a.crew_role)?.toLowerCase().includes('captain')
      );
      const hasFirstOfficer = assigned.some((a) =>
        (a.duty_role || a.crew_role)?.toLowerCase().includes('first officer')
      );
      const cabinCount = assigned.filter((a) =>
        (a.duty_role || a.crew_role)?.toLowerCase().includes('cabin')
      ).length;

      const missingRoles = [];
      if (!hasCaptain) missingRoles.push('Captain');
      if (!hasFirstOfficer) missingRoles.push('First Officer');
      if (cabinCount < 1) missingRoles.push('Cabin Crew');

      return {
        ...f,
        assignedList: assigned,
        assignedCount: assigned.length,
        isReady: missingRoles.length === 0,
        missingRoles,
      };
    });
  }, [flights, assignments]);

  // Filtered flights for display
  const displayedFlights = useMemo(() => {
    return flightReadinessList.filter((f) => {
      const matchesQuery =
        !flightSearch.trim() ||
        f.flight_number?.toLowerCase().includes(flightSearch.toLowerCase()) ||
        f.origin?.toLowerCase().includes(flightSearch.toLowerCase()) ||
        f.destination?.toLowerCase().includes(flightSearch.toLowerCase());

      const matchesStatus =
        readinessFilter === 'all' ||
        (readinessFilter === 'ready' && f.isReady) ||
        (readinessFilter === 'incomplete' && !f.isReady);

      return matchesQuery && matchesStatus;
    });
  }, [flightReadinessList, flightSearch, readinessFilter]);

  // Filtered roster list
  const filteredRoster = useMemo(() => {
    if (!crewSearch.trim()) return crews;
    return crews.filter(
      (c) =>
        c.name?.toLowerCase().includes(crewSearch.toLowerCase()) ||
        c.employee_id?.toLowerCase().includes(crewSearch.toLowerCase()) ||
        c.role?.toLowerCase().includes(crewSearch.toLowerCase())
    );
  }, [crews, crewSearch]);

  // Quick-click missing role pill on a Flight Card
  const handleQuickAssignRole = (flightId, missingRole) => {
    const suggestedCrew = activeCrews.find((c) =>
      c.role?.toLowerCase().includes(missingRole.toLowerCase())
    );
    setRoleFilterHint(missingRole);
    setAssignForm({
      flight_id: String(flightId),
      crew_id: suggestedCrew ? String(suggestedCrew.id) : '',
      duty_role: missingRole,
    });
    assignSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleAssignCrew = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    if (!assignForm.flight_id || !assignForm.crew_id) {
      notify('error', 'Please select both a flight and an active crew member.');
      return;
    }

    try {
      const res = await api.post('/admin/crews/assign', assignForm);
      notify('success', res.data?.message || 'Crew assigned successfully!');
      setAssignForm({ flight_id: '', crew_id: '', duty_role: '' });
      setRoleFilterHint('');
      fetchCrewData();
    } catch (err) {
      notify('error', err.response?.data?.message || 'Schedule overlap or assignment error.');
    }
  };

  const handleRemoveAssignment = async (id) => {
    try {
      await api.delete(`/admin/crews/assignments/${id}`);
      notify('success', 'Crew duty assignment removed.');
      fetchCrewData();
    } catch (err) {
      notify('error', 'Failed to remove assignment.');
    }
  };

  const handleToggleCrewStatus = async (crew) => {
    try {
      const res = await api.patch(`/admin/crews/${crew.id}/status`);
      notify('success', res.data?.message || 'Crew duty status updated.');
      fetchCrewData();
    } catch (err) {
      notify('error', err.response?.data?.message || 'Failed to update status.');
    }
  };

  const openProfessionalCrewModal = () => {
    const nextNum = String(crews.length + 1).padStart(2, '0');
    setNewCrew({
      name: '',
      employee_id: `SP-CR${nextNum}`,
      role: 'Captain',
      license_number: '',
    });
    setIsCrewModalOpen(true);
  };

  const handleAddCrew = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/admin/crews', newCrew);
      notify('success', res.data?.message || 'New crew member registered.');
      setIsCrewModalOpen(false);
      fetchCrewData();
    } catch (err) {
      notify('error', err.response?.data?.message || 'Could not register crew member.');
    }
  };

  const cardStyle = {
    padding: '20px',
    borderRadius: '16px',
    background: isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(15, 32, 58, 0.82)',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(151, 254, 237, 0.16)',
    boxShadow: '0 10px 28px rgba(0, 0, 0, 0.12)',
  };

  const inputStyle = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '10px',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.18)' : '1px solid rgba(151, 254, 237, 0.25)',
    background: isLight ? '#ffffff' : 'rgba(6, 15, 30, 0.8)',
    color: isLight ? '#0f172a' : '#f8fafc',
    outline: 'none',
    fontSize: '0.86rem',
    boxSizing: 'border-box',
  };

  const primaryBtn = {
    padding: '10px 18px',
    borderRadius: '10px',
    border: 'none',
    background: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
    color: '#fff',
    fontWeight: '700',
    cursor: 'pointer',
    fontSize: '0.85rem',
    boxShadow: '0 4px 12px rgba(2, 132, 199, 0.28)',
  };

  const getRoleBadgeStyle = (role) => {
    const r = (role || '').toLowerCase();
    if (r.includes('captain')) {
      return { bg: 'rgba(14, 165, 233, 0.16)', color: isLight ? '#0369a1' : '#38bdf8', icon: '👨‍✈️' };
    }
    if (r.includes('first officer')) {
      return { bg: 'rgba(139, 92, 246, 0.16)', color: isLight ? '#6d28d9' : '#c084fc', icon: '🛩️' };
    }
    return { bg: 'rgba(20, 184, 166, 0.16)', color: isLight ? '#0f766e' : '#2dd4bf', icon: '💼' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* Top Action Header Bar */}
      <div
        style={{
          ...cardStyle,
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em', opacity: 0.65, fontWeight: '700' }}>
            Aviation Dispatch & Crew Control
          </div>
          <div style={{ fontSize: '0.92rem', marginTop: '2px', opacity: 0.9 }}>
            Click any missing role pill on a flight card below to auto-fill duty dispatch, or onboard new personnel.
          </div>
        </div>
        <button type="button" onClick={openProfessionalCrewModal} style={primaryBtn}>
          + Register Crew Member
        </button>
      </div>

      {/* Feedback Alert */}
      {feedback.text && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            background: feedback.type === 'success' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)',
            border: feedback.type === 'success' ? '1px solid #34d399' : '1px solid #f87171',
            color: feedback.type === 'success' ? (isLight ? '#065f46' : '#a7f3d0') : (isLight ? '#991b1b' : '#fecaca'),
            fontWeight: '600',
            fontSize: '0.88rem',
          }}
        >
          {feedback.type === 'success' ? '✓ ' : '⚠️ '} {feedback.text}
        </div>
      )}

      {/* FLIGHT CREW READINESS MONITOR WITH FILTER & QUICK-ASSIGN PILLS */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>🛫 Flight Crew Readiness Monitor</h3>
            <div style={{ fontSize: '0.8rem', opacity: 0.72, marginTop: '2px' }}>
              Dispatch requirement: 1 Captain + 1 First Officer + 1 Cabin Crew
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Search flight / city..."
              value={flightSearch}
              onChange={(e) => setFlightSearch(e.target.value)}
              style={{ ...inputStyle, width: '185px', padding: '7px 11px', fontSize: '0.8rem' }}
            />
            {[
              { id: 'all', label: `All (${flightReadinessList.length})` },
              { id: 'ready', label: `✅ Ready (${flightReadinessList.filter((f) => f.isReady).length})` },
              { id: 'incomplete', label: `⚠️ Incomplete (${flightReadinessList.filter((f) => !f.isReady).length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setReadinessFilter(tab.id)}
                style={{
                  padding: '6px 11px',
                  borderRadius: '8px',
                  border: readinessFilter === tab.id ? '1px solid #0284c7' : '1px solid rgba(148,163,184,0.28)',
                  background: readinessFilter === tab.id ? 'rgba(2,132,199,0.16)' : 'transparent',
                  color: readinessFilter === tab.id ? (isLight ? '#0284c7' : '#38bdf8') : 'inherit',
                  fontSize: '0.76rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compact Scrollable Flight Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '12px',
            maxHeight: '340px',
            overflowY: 'auto',
            paddingRight: '4px',
          }}
        >
          {displayedFlights.map((f) => (
            <div
              key={f.id}
              style={{
                padding: '13px 14px',
                borderRadius: '12px',
                background: isLight ? 'rgba(15,23,42,0.025)' : 'rgba(255,255,255,0.035)',
                border: f.isReady ? '1px solid rgba(16,185,129,0.45)' : '1px solid rgba(245,158,11,0.42)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '8px',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: isLight ? '#0284c7' : '#97feed', fontSize: '0.95rem' }}>{f.flight_number}</strong>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: '800',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: f.isReady ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.18)',
                      color: f.isReady ? '#10b981' : '#d97706',
                    }}
                  >
                    {f.isReady ? '✅ READY' : `⚠️ ${f.assignedCount}/3 CREW`}
                  </span>
                </div>
                <div style={{ fontSize: '0.82rem', marginTop: '3px', opacity: 0.85, fontWeight: '500' }}>
                  {f.origin} &rarr; {f.destination}
                </div>
              </div>

              {/* Quick-Assign Missing Role Buttons */}
              {f.isReady ? (
                <div style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: '700' }}>
                  ✓ Full Crew Dispatched ({f.assignedCount} Assigned)
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.72rem', opacity: 0.7 }}>Add:</span>
                  {f.missingRoles.map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => handleQuickAssignRole(f.id, role)}
                      title={`Click to assign a ${role} to ${f.flight_number}`}
                      style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        border: '1px dashed #0284c7',
                        background: isLight ? 'rgba(2,132,199,0.08)' : 'rgba(56,189,248,0.14)',
                        color: isLight ? '#0369a1' : '#38bdf8',
                        fontSize: '0.72rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                      }}
                    >
                      + {role}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ASSIGN CREW & ROSTER MANAGEMENT */}
      <div ref={assignSectionRef} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
        {/* Assign Crew Form */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>📋 Flight Crew Dispatch Form</h3>
            {roleFilterHint && (
              <button
                type="button"
                onClick={() => setRoleFilterHint('')}
                style={{
                  fontSize: '0.72rem',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  border: '1px solid rgba(148,163,184,0.35)',
                  background: 'transparent',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                Filter: {roleFilterHint} ✕
              </button>
            )}
          </div>

          <form onSubmit={handleAssignCrew} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '0.78rem', opacity: 0.78, fontWeight: '600' }}>Target Scheduled Flight</label>
              <select
                required
                value={assignForm.flight_id}
                onChange={(e) => setAssignForm({ ...assignForm, flight_id: e.target.value })}
                style={inputStyle}
              >
                <option value="">-- Select Flight --</option>
                {flights.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.flight_number} ({f.origin} → {f.destination}) — {f.departure_time ? new Date(f.departure_time).toLocaleString() : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', opacity: 0.78, fontWeight: '600' }}>
                Available Crew Member ({dropdownCrews.length} Eligible)
              </label>
              <select
                required
                value={assignForm.crew_id}
                onChange={(e) => {
                  const selected = activeCrews.find((c) => String(c.id) === String(e.target.value));
                  setAssignForm({
                    ...assignForm,
                    crew_id: e.target.value,
                    duty_role: selected ? selected.role : assignForm.duty_role,
                  });
                }}
                style={inputStyle}
              >
                <option value="">-- Select Active Pilot / Cabin Crew --</option>
                {dropdownCrews.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} [{c.employee_id}] — {c.role} ({dutyCountMap[c.id] || 0} duties)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: '0.78rem', opacity: 0.78, fontWeight: '600' }}>Assigned Duty Role</label>
              <select
                value={assignForm.duty_role}
                onChange={(e) => setAssignForm({ ...assignForm, duty_role: e.target.value })}
                style={inputStyle}
              >
                <option value="">-- Auto from Crew Profile --</option>
                <option value="Captain">Captain (Pilot in Command)</option>
                <option value="First Officer">First Officer (Co-Pilot)</option>
                <option value="Senior Cabin Crew">Senior Cabin Crew (Purser)</option>
                <option value="Cabin Crew">Cabin Crew</option>
              </select>
            </div>

            <button type="submit" style={primaryBtn}>
              ✓ Confirm Crew Dispatch
            </button>
          </form>
        </div>

        {/* Crew Roster & Status Toggle */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>🧑‍✈️ Active Crew Roster ({crews.length})</h3>
            <input
              type="text"
              placeholder="Search name / ID / role..."
              value={crewSearch}
              onChange={(e) => setCrewSearch(e.target.value)}
              style={{ ...inputStyle, width: '175px', padding: '6px 10px', fontSize: '0.78rem' }}
            />
          </div>

          <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {loading ? (
              <div style={{ opacity: 0.7, fontSize: '0.88rem' }}>Loading crew roster...</div>
            ) : (
              filteredRoster.map((c) => {
                const isActive = (c.status || 'active') === 'active';
                const dutyCount = dutyCountMap[c.id] || 0;
                const badge = getRoleBadgeStyle(c.role);
                return (
                  <div
                    key={c.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: isLight ? 'rgba(15,23,42,0.035)' : 'rgba(255,255,255,0.04)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      fontSize: '0.84rem',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: '700', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{c.name}</span>
                        <span style={{ opacity: 0.6, fontSize: '0.74rem', fontFamily: 'monospace' }}>
                          [{c.employee_id}]
                        </span>
                      </div>
                      <div style={{ fontSize: '0.75rem', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            padding: '2px 7px',
                            borderRadius: '6px',
                            background: badge.bg,
                            color: badge.color,
                            fontWeight: '700',
                          }}
                        >
                          {badge.icon} {c.role}
                        </span>
                        <span style={{ opacity: 0.78 }}>
                          • <strong>{dutyCount}</strong> Flight{dutyCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleCrewStatus(c)}
                      title="Click to toggle Active / On Leave"
                      style={{
                        padding: '5px 10px',
                        borderRadius: '999px',
                        border: 'none',
                        fontSize: '0.71rem',
                        fontWeight: '800',
                        cursor: 'pointer',
                        background: isActive ? 'rgba(16,185,129,0.18)' : 'rgba(244,63,94,0.18)',
                        color: isActive ? '#10b981' : '#f43f5e',
                      }}
                    >
                      {isActive ? '● ACTIVE' : '⏸ ON LEAVE'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ACTIVE DUTY ASSIGNMENTS TABLE */}
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0, fontSize: '1.05rem' }}>🗓️ Active Flight Crew Assignments ({assignments.length})</h3>
        {assignments.length === 0 ? (
          <p style={{ opacity: 0.65, fontSize: '0.88rem', margin: 0 }}>No crew members assigned to any flight yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                  <th style={{ padding: '10px 8px' }}>Flight</th>
                  <th style={{ padding: '10px 8px' }}>Route</th>
                  <th style={{ padding: '10px 8px' }}>Crew Member</th>
                  <th style={{ padding: '10px 8px' }}>Duty Role</th>
                  <th style={{ padding: '10px 8px' }}>Schedule</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((a) => (
                  <tr key={a.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                    <td style={{ padding: '10px 8px', fontWeight: '700', color: isLight ? '#0284c7' : '#97feed' }}>
                      {a.flight_number}
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      {a.origin} &rarr; {a.destination}
                    </td>
                    <td style={{ padding: '10px 8px', fontWeight: '600' }}>
                      {a.crew_name} ({a.employee_id})
                    </td>
                    <td style={{ padding: '10px 8px' }}>{a.duty_role}</td>
                    <td style={{ padding: '10px 8px', fontSize: '0.8rem' }}>
                      {a.departure_time ? new Date(a.departure_time).toLocaleString() : 'N/A'}
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => handleRemoveAssignment(a.id)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '8px',
                          border: '1px solid rgba(244,63,94,0.45)',
                          background: 'transparent',
                          color: '#f43f5e',
                          fontSize: '0.78rem',
                          fontWeight: '600',
                          cursor: 'pointer',
                        }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* VIEWPORT-CENTERED PORTAL MODAL FOR CREW ONBOARDING */}
      {isCrewModalOpen &&
        createPortal(
          <div
            onClick={() => setIsCrewModalOpen(false)}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: '100vw',
              height: '100vh',
              background: 'rgba(2, 6, 23, 0.72)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 99999,
              padding: '16px',
              boxSizing: 'border-box',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '460px',
                borderRadius: '18px',
                padding: '24px',
                background: isLight ? '#ffffff' : '#0f172a',
                color: isLight ? '#0f172a' : '#f8fafc',
                border: isLight ? '1px solid rgba(15,23,42,0.12)' : '1px solid rgba(56,189,248,0.3)',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem' }}>🧑‍✈️ Aviation Personnel Onboarding</h3>
                  <div style={{ fontSize: '0.78rem', opacity: 0.7, marginTop: '2px' }}>
                    Register certified cockpit or cabin crew into SkyPulse roster
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCrewModalOpen(false)}
                  style={{
                    border: 'none',
                    background: 'rgba(148,163,184,0.16)',
                    color: 'inherit',
                    width: '30px',
                    height: '30px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: '700',
                  }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleAddCrew} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: '700', opacity: 0.85, display: 'block', marginBottom: '5px' }}>
                    Full Legal Name *
                  </label>
                  <input
                    required
                    autoFocus
                    placeholder="e.g., Capt. Nayeem Hasan"
                    value={newCrew.name}
                    onChange={(e) => setNewCrew({ ...newCrew, name: e.target.value })}
                    style={inputStyle}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: '700', opacity: 0.85, display: 'block', marginBottom: '5px' }}>
                      Employee ID *
                    </label>
                    <input
                      required
                      placeholder="SP-CR07"
                      value={newCrew.employee_id}
                      onChange={(e) => setNewCrew({ ...newCrew, employee_id: e.target.value })}
                      style={{ ...inputStyle, fontFamily: 'monospace' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: '700', opacity: 0.85, display: 'block', marginBottom: '5px' }}>
                      Designation / Rank *
                    </label>
                    <select
                      value={newCrew.role}
                      onChange={(e) => setNewCrew({ ...newCrew, role: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="Captain">Captain (PIC)</option>
                      <option value="First Officer">First Officer</option>
                      <option value="Senior Cabin Crew">Senior Cabin Crew</option>
                      <option value="Cabin Crew">Cabin Crew</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: '700', opacity: 0.85, display: 'block', marginBottom: '5px' }}>
                    Aviation License / Certification ID
                  </label>
                  <input
                    placeholder="e.g., CAAB-ATPL-90421 / Cabin Safety Cert"
                    value={newCrew.license_number}
                    onChange={(e) => setNewCrew({ ...newCrew, license_number: e.target.value })}
                    style={inputStyle}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setIsCrewModalOpen(false)}
                    style={{
                      padding: '10px 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148,163,184,0.35)',
                      background: 'transparent',
                      color: 'inherit',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" style={primaryBtn}>
                    ✓ Complete Registration
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}