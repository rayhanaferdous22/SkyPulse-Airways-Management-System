import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import api from './api';
import FlightCrewPanel from './FlightCrewPanel';
import * as XLSX from 'xlsx';

// Helper: Calculate exact paid, fee, net refunded & percentages for Admin views
function getRefundBreakdown(booking) {
  const paid = Number(booking?.total_price || 0);
  const fee = Number(booking?.cancellation_fee || 0);
  const refundedRaw = Number(booking?.refunded_amount || 0);
  const refunded = refundedRaw > 0 || fee > 0 ? refundedRaw : paid;
  const feePercent = paid > 0 ? Math.round((fee / paid) * 100) : 0;
  const refundPercent = paid > 0 ? Math.round((refunded / paid) * 100) : 100;
  return { paid, fee, refunded, feePercent, refundPercent };
}

export default function AdminDashboard({ user, theme = 'dark' }) {
  const isLight = theme === 'light';

  // Live Google Sheet URL moved to .env (with fallback to avoid breaking if .env isn't set yet)
  const LIVE_GOOGLE_SHEET_URL =
    import.meta.env.VITE_GOOGLE_SHEET_URL ||
    'https://docs.google.com/spreadsheets/d/1v_QkBxuA8CNDYAZ0O0eNdatTo58Il3PRysQdOMhirDs/edit?gid=0#gid=0';

  // Active Sidebar Segment
  const [activeSegment, setActiveSegment] = useState('overview');

  // Core Data States
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState(null);
  const [flights, setFlights] = useState([]);
  const [airports, setAirports] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [users, setUsers] = useState([]);
  const [failedTransactions, setFailedTransactions] = useState([]);

  // Feedback Banner & Live Refund Pop-up States
  const [toast, setToast] = useState({ type: '', text: '' });
  const [liveRefundPopup, setLiveRefundPopup] = useState(null);
  const seenPendingIdsRef = useRef(new Set());
  const isFirstLoadRef = useRef(true);

  const showToast = (type, text) => {
    setToast({ type, text });
    if (type === 'success') {
      setTimeout(() => setToast({ type: '', text: '' }), 4500);
    }
  };

  // Refund Reject Reason Modal States
  const [rejectModalBooking, setRejectModalBooking] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  // Pagination States
  const ITEMS_PER_PAGE = 10;
  const [flightPage, setFlightPage] = useState(1);
  const [bookingPage, setBookingPage] = useState(1);

  // Flight Modal, Delete Confirmation Modal & Search States
  const [flightSearch, setFlightSearch] = useState('');
  const [flightScheduleFilter, setFlightScheduleFilter] = useState('upcoming');
  const [flightModalOpen, setFlightModalOpen] = useState(false);
  const [editingFlightId, setEditingFlightId] = useState(null);
  const [deleteConfirmFlight, setDeleteConfirmFlight] = useState(null);
  const [deletingFlightId, setDeletingFlightId] = useState(null);
  const [flightForm, setFlightForm] = useState({
    flight_number: '',
    airline: 'SkyPulse Airways',
    origin: '',
    destination: '',
    departure_time: '',
    arrival_time: '',
    price: '',
    business_price: '',
    first_class_price: '',
    available_seats: 24,
  });

  // Flight Status / Delay / Reschedule / Cancel Protection Modal States
  const [statusModalFlight, setStatusModalFlight] = useState(null);
  const [cancelFlightConfirm, setCancelFlightConfirm] = useState(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusForm, setStatusForm] = useState({
    status: 'delayed',
    delay_reason: '',
    departure_time: '',
    arrival_time: '',
  });

  // Read-Only Cabin Seat Map Preview Modal States
  const [seatMapFlight, setSeatMapFlight] = useState(null);
  const [seatMapData, setSeatMapData] = useState([]);
  const [seatMapLoading, setSeatMapLoading] = useState(false);

  // Booking Details & E-Ticket Print Modal State
  const [selectedBookingDetails, setSelectedBookingDetails] = useState(null);

  // Airport Form & Edit/Delete States
  const [airportForm, setAirportForm] = useState({ name: '', code: '', city: '', country: '' });
  const [editingAirportId, setEditingAirportId] = useState(null);
  const [deleteConfirmAirport, setDeleteConfirmAirport] = useState(null);

  // Promo Code Management States
  const [promos, setPromos] = useState([]);
  const [editingPromoId, setEditingPromoId] = useState(null);
  const [promoForm, setPromoForm] = useState({
    code: '',
    type: 'percentage',
    value: '',
    max_discount: '',
    expires_at: '',
    is_active: true,
  });

  // Revenue Report Date-Range & Payment-Status Filters
  const [reportStartDate, setReportStartDate] = useState('');
  const [reportEndDate, setReportEndDate] = useState('');
  const [reportPaymentStatus, setReportPaymentStatus] = useState('all');

  // Booking & User Filters
  const [bookingFilter, setBookingFilter] = useState('all');
  const [bookingSearch, setBookingSearch] = useState('');
  const [manifestFlightFilter, setManifestFlightFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');

  // Fetch All Admin Data
  const fetchAllData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const [analyticsRes, flightsRes, airportsRes, bookingsRes, usersRes, promoRes, failedRes] = await Promise.all([
        api.get('/admin/analytics').catch(() => ({ data: {} })),
        api.get('/admin/flights').catch(() => ({ data: [] })),
        api.get('/airports').catch(() => ({ data: [] })),
        api.get('/admin/bookings').catch(() => ({ data: [] })),
        api.get('/admin/users').catch(() => ({ data: [] })),
        api.get('/admin/promos').catch(() => null),
        api.get('/admin/failed-transactions').catch(() => ({ data: [] })),
      ]);

      const latestBookings = Array.isArray(bookingsRes.data)
        ? bookingsRes.data
        : bookingsRes.data?.bookings || [];

      const newRequest = latestBookings.find(
        (b) => b.status === 'cancel_requested' && !seenPendingIdsRef.current.has(b.id)
      );
      latestBookings.forEach((b) => {
        if (b.status === 'cancel_requested') seenPendingIdsRef.current.add(b.id);
      });

      if (newRequest && !isFirstLoadRef.current) {
        setLiveRefundPopup(newRequest);
      }
      isFirstLoadRef.current = false;

      setAnalytics(analyticsRes.data || {});
      setFlights(Array.isArray(flightsRes.data) ? flightsRes.data : flightsRes.data?.flights || []);
      setAirports(Array.isArray(airportsRes.data) ? airportsRes.data : airportsRes.data?.airports || []);
      setBookings(latestBookings);
      setUsers(Array.isArray(usersRes.data) ? usersRes.data : usersRes.data?.users || []);
      setFailedTransactions(
        Array.isArray(failedRes.data)
          ? failedRes.data
          : failedRes.data?.failed_transactions || []
      );

      if (promoRes?.data) {
        const list = Array.isArray(promoRes.data) ? promoRes.data : promoRes.data.promos || [];
        setPromos(list);
      }
    } catch (err) {
      if (showLoader) {
        showToast('error', err.response?.data?.message || 'Failed to load admin workspace data.');
      }
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData(true);

    // Optimized 30-second background polling
    const pollInterval = setInterval(() => {
      fetchAllData(false);
    }, 30000);

    return () => clearInterval(pollInterval);
  }, []);

  // Reset pagination when search/filters change
  useEffect(() => {
    setFlightPage(1);
  }, [flightSearch, flightScheduleFilter]);

  useEffect(() => {
    setBookingPage(1);
  }, [bookingFilter, bookingSearch, manifestFlightFilter]);

  // Build dynamic city/airport list
  const availableLocations = useMemo(() => {
    const locSet = new Set([
      'Dhaka (DAC)',
      "Cox's Bazar (CXB)",
      'Chattogram (CGP)',
      'Sylhet (ZYL)',
      'Dubai (DXB)',
      'Singapore (SIN)',
      'London (LHR)',
      'Kuala Lumpur (KUL)',
    ]);
    airports.forEach((a) => {
      if (a.city && a.code) locSet.add(`${a.city} (${a.code})`);
      else if (a.city) locSet.add(a.city);
    });
    flights.forEach((f) => {
      if (f.origin) locSet.add(f.origin);
      if (f.destination) locSet.add(f.destination);
    });
    return Array.from(locSet);
  }, [airports, flights]);

  // Upcoming vs Past flight filter anchor
  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  // Dashboard Alert Notifications Data
  const pendingRefunds = useMemo(
    () => bookings.filter((b) => b.status === 'cancel_requested'),
    [bookings]
  );

  // Only show Low-Seat Alert for Upcoming non-cancelled flights
  const lowSeatFlights = useMemo(
    () =>
      flights.filter((f) => {
        if ((f.status || 'on_time') === 'cancelled') return false;
        const depDate = new Date((f.departure_time || '').replace(' ', 'T'));
        const isUpcoming = isNaN(depDate.getTime()) || depDate >= todayStart;
        return isUpcoming && Number(f.available_seats ?? 24) <= 5;
      }),
    [flights, todayStart]
  );

  // Sidebar Menu Definition
  const menuItems = [
    { id: 'overview', icon: '📊', label: 'Executive Overview', desc: 'High-level KPIs, system alerts & daily sales trend' },
    { id: 'revenue', icon: '💰', label: 'Revenue & Reports', desc: 'Date-range financial filters, refund approvals & exports' },
    { id: 'promos', icon: '🏷️', label: 'Promo & Discounts', desc: 'Create promo codes, set discount %, max cap, expiry & status' },
    { id: 'flights', icon: '✈️', label: 'Flight Management', desc: 'Schedule, delay, reschedule, cancel protection & fleet exports' },
    { id: 'crew', icon: '🧑‍✈️', label: 'Flight Crew Operations', desc: 'Assign Captains & Cabin Crew with schedule overlap checks' },
    { id: 'network', icon: '🌍', label: 'Airports & Routes', desc: 'Register, edit or delete airports and monitor active corridors' },
    { id: 'bookings', icon: '🎫', label: 'Booking Operations', desc: 'Track PNRs, passenger details, payment methods & manifests' },
    { id: 'failed', icon: '🚫', label: 'Failed Transactions', desc: 'Audit log of declined payments & released seats' },
    { id: 'users', icon: '👥', label: 'User & Role Control', desc: 'Manage passenger accounts and admin permissions' },
  ];

  const currentMenu = menuItems.find((m) => m.id === activeSegment) || menuItems[0];

  // Computed KPI Metrics
  const overviewData = analytics?.overview || {};
  const netConfirmedRevenue = Number(overviewData.total_revenue ?? 0);
  const totalRefundedAmount = Number(overviewData.total_refunded ?? 0);
  const totalCancellationFees = Number(overviewData.total_cancellation_fees ?? 0);
  const confirmedCount = overviewData.confirmed_count ?? bookings.filter((b) => b.status === 'confirmed').length;

  // Filtered Financial Transactions for Revenue & Reports
  const filteredReportBookings = useMemo(() => {
    return bookings.filter((b) => {
      const bookingDate = b.created_at ? b.created_at.slice(0, 10) : '';
      if (reportStartDate && bookingDate && bookingDate < reportStartDate) return false;
      if (reportEndDate && bookingDate && bookingDate > reportEndDate) return false;

      if (reportPaymentStatus === 'paid' && !['confirmed', 'cancel_requested'].includes(b.status)) return false;
      if (reportPaymentStatus === 'refund_pending' && b.status !== 'cancel_requested') return false;
      if (reportPaymentStatus === 'refunded' && b.status !== 'cancelled') return false;

      return true;
    });
  }, [bookings, reportStartDate, reportEndDate, reportPaymentStatus]);

  const filteredReportTotal = useMemo(
    () => filteredReportBookings.reduce((sum, b) => sum + Number(b.total_price || 0), 0),
    [filteredReportBookings]
  );

  const filteredFlights = useMemo(() => {
    const q = flightSearch.toLowerCase();
    return flights.filter((f) => {
      const matchesSearch =
        f.flight_number?.toLowerCase().includes(q) ||
        f.airline?.toLowerCase().includes(q) ||
        f.origin?.toLowerCase().includes(q) ||
        f.destination?.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      const depDate = new Date((f.departure_time || '').replace(' ', 'T'));
      const isPast = !isNaN(depDate.getTime()) && depDate < todayStart;

      if (flightScheduleFilter === 'upcoming' && isPast) return false;
      if (flightScheduleFilter === 'history' && !isPast) return false;
      return true;
    });
  }, [flights, flightSearch, flightScheduleFilter, todayStart]);

  const totalFlightPages = Math.max(1, Math.ceil(filteredFlights.length / ITEMS_PER_PAGE));
  const paginatedFlights = useMemo(() => {
    const safePage = Math.min(flightPage, totalFlightPages);
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredFlights.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredFlights, flightPage, totalFlightPages]);

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      const matchesStatus = bookingFilter === 'all' || b.status === bookingFilter;
      const matchesFlight = manifestFlightFilter === 'all' || String(b.flight_id) === String(manifestFlightFilter);
      const q = bookingSearch.toLowerCase();
      const matchesQuery =
        !q ||
        b.booking_reference?.toLowerCase().includes(q) ||
        b.user?.name?.toLowerCase().includes(q) ||
        b.passenger_name?.toLowerCase().includes(q) ||
        b.payment_method?.toLowerCase().includes(q) ||
        b.flight?.flight_number?.toLowerCase().includes(q);
      return matchesStatus && matchesFlight && matchesQuery;
    });
  }, [bookings, bookingFilter, manifestFlightFilter, bookingSearch]);

  const totalBookingPages = Math.max(1, Math.ceil(filteredBookings.length / ITEMS_PER_PAGE));
  const paginatedBookings = useMemo(() => {
    const safePage = Math.min(bookingPage, totalBookingPages);
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredBookings.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredBookings, bookingPage, totalBookingPages]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.toLowerCase();
    return users.filter(
      (u) => u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  // Read-Only Seat Map Preview Handler
  const openSeatMapPreview = async (flight) => {
    setSeatMapFlight(flight);
    setSeatMapData([]);
    setSeatMapLoading(true);
    try {
      const res = await api.get(`/flights/${flight.id}/seats`);
      if (res.data?.status && Array.isArray(res.data.seats)) {
        setSeatMapData(res.data.seats);
      } else {
        showToast('error', 'Could not load seat map for this flight.');
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Unable to fetch seat map.');
    } finally {
      setSeatMapLoading(false);
    }
  };

  // Flight Status / Delay / Reschedule Modal Handlers
  const openStatusModal = (flight) => {
    setStatusModalFlight(flight);
    setStatusForm({
      status: flight.status && flight.status !== 'on_time' ? flight.status : 'delayed',
      delay_reason: flight.delay_reason || '',
      departure_time: flight.departure_time ? flight.departure_time.replace(' ', 'T').slice(0, 16) : '',
      arrival_time: flight.arrival_time ? flight.arrival_time.replace(' ', 'T').slice(0, 16) : '',
    });
  };

  const handleUpdateFlightStatus = async (e) => {
    e.preventDefault();
    if (!statusModalFlight) return;

    setStatusSubmitting(true);
    try {
      const res = await api.post(`/admin/flights/${statusModalFlight.id}/status`, statusForm);
      showToast('success', res.data?.message || 'Flight status updated successfully.');
      setStatusModalFlight(null);
      await fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update flight status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

  const handleCancelFlightAndRefund = async () => {
    if (!cancelFlightConfirm) return;
    const reason = statusForm.delay_reason.trim() || 'Operational cancellation by airline';

    setStatusSubmitting(true);
    try {
      const res = await api.post(`/admin/flights/${cancelFlightConfirm.id}/cancel-and-refund`, {
        delay_reason: reason,
      });
      showToast('success', res.data?.message || 'Flight cancelled and all active bookings auto-refunded.');
      setCancelFlightConfirm(null);
      setStatusModalFlight(null);
      await fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to cancel flight and refund bookings.');
      setCancelFlightConfirm(null);
    } finally {
      setStatusSubmitting(false);
    }
  };

  // Print E-Ticket & Payment Receipt (Admin Copy)
  const handlePrintAdminReceipt = (booking) => {
    const printWindow = window.open('', '_blank', 'width=820,height=900');
    if (!printWindow) {
      showToast('error', 'Please allow pop-ups in your browser to print the E-Ticket.');
      return;
    }

    const isCancelled = booking.status === 'cancelled';
    const isHolding = booking.status === 'cancel_requested';
    const issuedDate = booking.created_at ? new Date(booking.created_at).toLocaleString() : new Date().toLocaleString();
    const { paid, fee, refunded, feePercent, refundPercent } = getRefundBreakdown(booking);
    const refundRef = booking.refund_reference || `RFD-${booking.booking_reference}`;

    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Admin Copy - E-Ticket ${booking.booking_reference}</title>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; background: #e2e8f0; color: #0f172a; padding: 24px; }
          .card { max-width: 720px; margin: 0 auto; background: #fff; border-radius: 12px; overflow: hidden; border: 1px solid #94a3b8; }
          .hdr { background: #0f172a; color: #fff; padding: 20px 28px; display: flex; justify-content: space-between; align-items: center; }
          .status { padding: 8px 28px; font-weight: 700; font-size: 13px; background: ${isCancelled ? '#fee2e2' : isHolding ? '#fef3c7' : '#dcfce7'}; color: ${isCancelled ? '#991b1b' : isHolding ? '#92400e' : '#166534'}; }
          .sec { padding: 18px 28px; border-bottom: 1px dashed #cbd5e1; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 14px; }
          .lbl { font-size: 11px; color: #475569; text-transform: uppercase; }
          .val { font-weight: 700; margin-top: 2px; }
          @media print { .noprint { display: none; } body { background: #fff; padding: 0; } }
        </style>
      </head>
      <body>
        <div class="noprint" style="text-align:center; margin-bottom:14px;">
          <button onclick="window.print()" style="padding:10px 22px; background:#0284c7; color:#fff; border:none; border-radius:8px; font-weight:bold; cursor:pointer;">🖨️ Print / Save PDF</button>
        </div>
        <div class="card">
          <div class="hdr">
            <div><strong style="font-size:20px; color:#5eead4;">✈️ SKYPULSE AIRLINES</strong><div style="font-size:12px; color:#cbd5e1;">Official E-Ticket & Payment Slip (Admin Copy)</div></div>
            <div style="text-align:right;"><div style="font-size:11px; color:#94a3b8;">PNR</div><div style="font-size:19px; font-weight:800;">${booking.booking_reference}</div></div>
          </div>
          <div class="status">STATUS: ${booking.status.toUpperCase()} | ISSUED: ${issuedDate}</div>
          <div class="sec">
            <div class="grid">
              <div><div class="lbl">Passenger Name</div><div class="val">${booking.passenger_name || booking.user?.name || 'N/A'}</div></div>
              <div><div class="lbl">Flight & Route</div><div class="val">${booking.flight?.flight_number || 'N/A'} (${booking.flight?.origin || ''} → ${booking.flight?.destination || ''})</div></div>
              <div><div class="lbl">Passport / NID</div><div class="val">${booking.passport_nid || 'N/A'}</div></div>
              <div><div class="lbl">Phone & Emergency</div><div class="val">${booking.passenger_phone || 'N/A'} ${booking.emergency_contact ? `/ ${booking.emergency_contact}` : ''}</div></div>
              <div><div class="lbl">Assigned Seat(s)</div><div class="val">${booking.seat_numbers || 'N/A'}</div></div>
              <div><div class="lbl">Baggage Allowance</div><div class="val">${booking.baggage_allowance || '20kg Standard'}</div></div>
            </div>
          </div>
          <div class="sec" style="border-bottom:none;">
            <div class="grid">
              <div><div class="lbl">Payment Method</div><div class="val">${booking.payment_method || 'Card'}</div></div>
              <div><div class="lbl">Transaction ID</div><div class="val" style="font-family:monospace;">${booking.transaction_id || 'TXN-VERIFIED'}</div></div>
              <div><div class="lbl">Promo Discount</div><div class="val">${booking.promo_code ? `${booking.promo_code} (-৳${Number(booking.discount_amount || 0).toLocaleString()})` : 'None'}</div></div>
              <div><div class="lbl">Original Paid Amount</div><div class="val" style="font-size:16px;">৳${paid.toLocaleString()}</div></div>
              ${isCancelled || isHolding ? `
                <div><div class="lbl">Refund Reference ID</div><div class="val" style="font-family:monospace; color:#0369a1;">${refundRef}</div></div>
                <div><div class="lbl">Cancellation Reason</div><div class="val">${booking.cancel_reason || 'N/A'}</div></div>
                <div><div class="lbl">Cancellation Fee (${feePercent}%)</div><div class="val" style="color:${fee > 0 ? '#dc2626' : '#059669'};">- ৳${fee.toLocaleString()}</div></div>
                <div><div class="lbl">Net Refunded (${refundPercent}%)</div><div class="val" style="color:#059669; font-size:18px;">৳${refunded.toLocaleString()}</div></div>
              ` : ''}
            </div>
          </div>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // STRUCTURED SPREADSHEET EXPORT HELPERS (REAL .XLSX & CSV)
  const downloadFile = (content, filename, mimeType) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportToXlsx = (sheetName, headers, rows, summaryRows, filename) => {
    const aoa = [headers, ...rows];
    if (summaryRows.length > 0) {
      aoa.push([]);
      aoa.push(...summaryRows);
    }

    const worksheet = XLSX.utils.aoa_to_sheet(aoa);
    worksheet['!cols'] = headers.map((h) => ({ wch: Math.max(String(h).length + 6, 16) }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    XLSX.writeFile(workbook, filename);
  };

  // SALES REPORT EXPORT (With Refund Fee, Net Refund & % Breakdown)
  const handleExportSalesReport = (format = 'excel') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const headers = [
      'PNR Reference',
      'Passenger Name',
      'Flight No',
      'Route',
      'Seats',
      'Payment Method',
      'Promo / Discount',
      'Status',
      'Booking Date',
      'Paid Amount (BDT)',
      'Cancel Fee (BDT)',
      'Refunded (BDT)',
      'Refund %',
      'Refund Ref',
    ];

    const rows = filteredReportBookings.map((b) => {
      const isRef = ['cancel_requested', 'cancelled'].includes(b.status);
      const { paid, fee, refunded, refundPercent } = getRefundBreakdown(b);
      return [
        b.booking_reference || 'N/A',
        b.passenger_name || b.user?.name || 'Passenger',
        b.flight?.flight_number || 'N/A',
        `${b.flight?.origin || 'DAC'} -> ${b.flight?.destination || 'DXB'}`,
        b.seat_numbers || '-',
        b.payment_method || 'Card',
        b.promo_code ? `${b.promo_code} (-${Number(b.discount_amount || 0)})` : 'None',
        (b.status || 'confirmed').toUpperCase(),
        b.created_at ? new Date(b.created_at).toLocaleDateString() : 'N/A',
        paid,
        isRef ? fee : 0,
        isRef ? refunded : 0,
        isRef ? `${refundPercent}%` : '-',
        isRef ? (b.refund_reference || `RFD-${b.booking_reference}`) : '-',
      ];
    });

    const summaryRows = [
      ['', '', '', '', '', '', '', '', 'FILTERED GROSS (BDT)', Number(filteredReportTotal.toFixed(2)), '', '', '', ''],
      ['', '', '', '', '', '', '', '', 'OVERALL CONFIRMED REVENUE (BDT)', Number(netConfirmedRevenue.toFixed(2)), '', '', '', ''],
      ['', '', '', '', '', '', '', '', 'TOTAL CANCELLATION FEES (BDT)', Number(totalCancellationFees.toFixed(2)), '', '', '', ''],
    ];

    if (format === 'excel') {
      exportToXlsx('Sales Report', headers, rows, summaryRows, `SkyPulse_Sales_Report_${dateStamp}.xlsx`);
      showToast('success', 'Real Excel (.xlsx) Sales Report downloaded.');
    } else {
      const csvLines = [
        `"SKYPULSE AIRWAYS - SALES REPORT (${dateStamp})"`,
        headers.join(','),
        ...rows.map((r) => r.map((v) => `"${v}"`).join(',')),
        '',
        `"","","","","","","","","FILTERED GROSS (BDT)","${filteredReportTotal.toFixed(2)}"`,
      ];
      downloadFile(csvLines.join('\n'), `SkyPulse_Sales_Report_${dateStamp}.csv`, 'text/csv;charset=utf-8;');
      showToast('success', 'CSV Sales Report downloaded.');
    }
  };

  // FLIGHT LIST EXPORT
  const handleExportFlightList = (format = 'excel') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const headers = [
      'Flight No',
      'Airline',
      'Origin',
      'Destination',
      'Departure Time',
      'Status',
      'Available Seats',
      'Economy (BDT)',
      'Business (BDT)',
      'First Class (BDT)',
    ];

    const rows = filteredFlights.map((f) => {
      const eco = Number(f.price || 0);
      const bus = Number(f.business_price || Math.round(eco * 1.6));
      const fst = Number(f.first_class_price || Math.round(eco * 2.4));
      return [
        f.flight_number || 'N/A',
        f.airline || 'SkyPulse Airways',
        f.origin || 'N/A',
        f.destination || 'N/A',
        f.departure_time ? new Date(f.departure_time).toLocaleString() : 'N/A',
        (f.status || 'on_time').toUpperCase(),
        Number(f.available_seats ?? 24),
        eco,
        bus,
        fst,
      ];
    });

    const totalSeats = filteredFlights.reduce((sum, f) => sum + Number(f.available_seats ?? 24), 0);
    const summaryRows = [
      ['', '', '', '', '', 'TOTAL SCHEDULED FLIGHTS', `${filteredFlights.length} Flights`, 'AVAILABLE SEATS', `${totalSeats} Seats`, ''],
    ];

    if (format === 'excel') {
      exportToXlsx('Flight List', headers, rows, summaryRows, `SkyPulse_Flight_List_${dateStamp}.xlsx`);
      showToast('success', 'Real Excel (.xlsx) Flight List downloaded.');
    } else {
      const csvLines = [
        `"SKYPULSE AIRWAYS - FLIGHT LIST (${dateStamp})"`,
        headers.join(','),
        ...rows.map((r) => r.map((v) => `"${v}"`).join(',')),
        '',
        `"","","","","","TOTAL FLIGHTS: ${filteredFlights.length}","AVAILABLE SEATS: ${totalSeats}","","",""`,
      ];
      downloadFile(csvLines.join('\n'), `SkyPulse_Flight_List_${dateStamp}.csv`, 'text/csv;charset=utf-8;');
      showToast('success', 'CSV Flight List downloaded.');
    }
  };

  // PASSENGER MANIFEST EXPORT
  const handleExportPassengerManifest = (format = 'excel') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const manifestRowsData = filteredBookings.filter((b) => b.status === 'confirmed');
    const selectedFlightObj = flights.find((f) => String(f.id) === String(manifestFlightFilter));
    const flightLabel = selectedFlightObj ? `${selectedFlightObj.flight_number}` : 'ALL_FLIGHTS';

    const headers = [
      'SL',
      'PNR Code',
      'Passenger Full Name',
      'Passport / NID',
      'Phone',
      'Flight No',
      'Assigned Seat(s)',
      'Payment Method',
      'Paid Fare (BDT)',
    ];

    const rows = manifestRowsData.map((b, idx) => [
      idx + 1,
      b.booking_reference || 'N/A',
      b.passenger_name || b.user?.name || 'Passenger',
      b.passport_nid || 'N/A',
      b.passenger_phone || 'N/A',
      b.flight?.flight_number || 'N/A',
      b.seat_numbers || 'Unassigned',
      b.payment_method || 'Card',
      Number(b.total_price || 0),
    ]);

    const manifestTotal = manifestRowsData.reduce((sum, b) => sum + Number(b.total_price || 0), 0);
    const summaryRows = [
      ['', '', '', '', '', '', 'CONFIRMED PASSENGERS', `${manifestRowsData.length} Pax`, Number(manifestTotal.toFixed(2))],
    ];

    if (format === 'excel') {
      exportToXlsx('Passenger Manifest', headers, rows, summaryRows, `SkyPulse_Passenger_Manifest_${flightLabel}_${dateStamp}.xlsx`);
      showToast('success', `Passenger Manifest (${flightLabel}) exported to .xlsx.`);
    } else {
      const csvLines = [
        `"SKYPULSE AIRWAYS - PASSENGER MANIFEST [${flightLabel}] (${dateStamp})"`,
        headers.join(','),
        ...rows.map((r) => r.map((v) => `"${v}"`).join(',')),
        '',
        `"","","","","","","TOTAL PASSENGERS: ${manifestRowsData.length}","MANIFEST VALUE (BDT)","${manifestTotal.toFixed(2)}"`,
      ];
      downloadFile(csvLines.join('\n'), `SkyPulse_Passenger_Manifest_${flightLabel}_${dateStamp}.csv`, 'text/csv;charset=utf-8;');
      showToast('success', `Passenger Manifest (${flightLabel}) exported to CSV.`);
    }
  };

  // REFUND APPROVAL & REJECTION WORKFLOW (WITH REASON MODAL)
  const handleApproveRefund = async (booking) => {
    try {
      const res = await api.post(`/admin/bookings/${booking.id}/approve-refund`);
      showToast('success', res.data?.message || 'Refund approved and seats restored to inventory.');
      fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to approve refund.');
    }
  };

  const openRejectModal = (booking) => {
    setRejectReason('');
    setRejectModalBooking(booking);
  };

  const handleConfirmRejectRefund = async (e) => {
    e.preventDefault();
    if (!rejectModalBooking) return;
    const finalReason = rejectReason.trim() || 'Declined by Admin.';
    setRejectSubmitting(true);

    try {
      const res = await api.post(`/admin/bookings/${rejectModalBooking.id}/reject-refund`, {
        reason: finalReason,
      });
      showToast('success', res.data?.message || 'Cancellation request rejected.');
      setRejectModalBooking(null);
      setRejectReason('');
      fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to reject request.');
    } finally {
      setRejectSubmitting(false);
    }
  };

  // FLIGHT CRUD
  const openAddFlightModal = () => {
    setToast({ type: '', text: '' });
    setEditingFlightId(null);
    setFlightForm({
      flight_number: '',
      airline: 'SkyPulse Airways',
      origin: '',
      destination: '',
      departure_time: '',
      arrival_time: '',
      price: '',
      business_price: '',
      first_class_price: '',
      available_seats: 24,
    });
    setFlightModalOpen(true);
  };

  const openEditFlightModal = (flight) => {
    setToast({ type: '', text: '' });
    setEditingFlightId(flight.id);
    const eco = Number(flight.price || 0);
    setFlightForm({
      flight_number: flight.flight_number || '',
      airline: flight.airline || 'SkyPulse Airways',
      origin: flight.origin || '',
      destination: flight.destination || '',
      departure_time: flight.departure_time ? flight.departure_time.replace(' ', 'T').slice(0, 16) : '',
      arrival_time: flight.arrival_time ? flight.arrival_time.replace(' ', 'T').slice(0, 16) : '',
      price: flight.price || '',
      business_price: flight.business_price || (eco ? Math.round(eco * 1.6) : ''),
      first_class_price: flight.first_class_price || (eco ? Math.round(eco * 2.4) : ''),
      available_seats: flight.available_seats ?? 24,
    });
    setFlightModalOpen(true);
  };

  const handleEcoPriceChange = (val) => {
    const eco = Number(val);
    setFlightForm((prev) => ({
      ...prev,
      price: val,
      business_price: eco > 0 ? Math.round(eco * 1.6) : '',
      first_class_price: eco > 0 ? Math.round(eco * 2.4) : '',
    }));
  };

  const handleSaveFlight = async (e) => {
    e.preventDefault();
    setToast({ type: '', text: '' });

    if (flightForm.origin.trim().toLowerCase() === flightForm.destination.trim().toLowerCase()) {
      showToast('error', 'Origin and Destination cannot be the same.');
      return;
    }

    const newDep = new Date(flightForm.departure_time).getTime();
    const newArr = new Date(flightForm.arrival_time).getTime();

    if (newArr <= newDep) {
      showToast('error', 'Arrival time must be after departure time.');
      return;
    }

    const bufferMs = 45 * 60 * 1000;
    const conflictingFlight = flights.find((f) => {
      if (editingFlightId && String(f.id) === String(editingFlightId)) return false;
      const sameAirline = f.airline?.trim().toLowerCase() === flightForm.airline.trim().toLowerCase();
      const sameOrigin = f.origin?.trim().toLowerCase() === flightForm.origin.trim().toLowerCase();
      const sameDest = f.destination?.trim().toLowerCase() === flightForm.destination.trim().toLowerCase();
      if (!sameAirline || !sameOrigin || !sameDest) return false;
      const existingDep = new Date(f.departure_time).getTime();
      return Math.abs(existingDep - newDep) < bufferMs;
    });

    if (conflictingFlight) {
      showToast(
        'error',
        `Schedule Overlap Conflict: Flight ${conflictingFlight.flight_number} (${conflictingFlight.origin} → ${conflictingFlight.destination}) already departs within 45 minutes.`
      );
      return;
    }

    try {
      if (editingFlightId) {
        await api.put(`/admin/flights/${editingFlightId}`, flightForm);
        showToast('success', `Flight ${flightForm.flight_number} updated with class-wise fares.`);
      } else {
        await api.post('/admin/flights', flightForm);
        showToast('success', `Flight ${flightForm.flight_number} scheduled with class-wise fares & 24 seats.`);
      }
      setFlightModalOpen(false);
      fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Unable to save flight schedule.');
    }
  };

  const executeDeleteFlight = async () => {
    if (!deleteConfirmFlight) return;
    const target = deleteConfirmFlight;
    setDeletingFlightId(target.id);
    setToast({ type: '', text: '' });

    try {
      const res = await api.delete(`/admin/flights/${target.id}`);
      if (res.data?.status !== false) {
        setFlights((prev) => prev.filter((f) => f.id !== target.id));
        setDeleteConfirmFlight(null);
        showToast('success', res.data?.message || `Flight ${target.flight_number} deleted permanently.`);
        fetchAllData(false);
      } else {
        setDeleteConfirmFlight(null);
        showToast('error', res.data?.message || 'Unable to delete flight.');
      }
    } catch (err) {
      setDeleteConfirmFlight(null);
      showToast('error', err.response?.data?.message || 'Server error while deleting flight.');
    } finally {
      setDeletingFlightId(null);
    }
  };

  // Airport Add / Update / Delete Handlers
  const handleAddAirport = async (e) => {
    e.preventDefault();
    try {
      if (editingAirportId) {
        await api.put(`/admin/airports/${editingAirportId}`, airportForm).catch(() => null);
        setAirports((prev) =>
          prev.map((a) => (a.id === editingAirportId ? { ...a, ...airportForm } : a))
        );
        showToast('success', `Airport ${airportForm.code} updated successfully.`);
        setEditingAirportId(null);
      } else {
        const res = await api.post('/admin/airports', airportForm).catch(() => null);
        const created = res?.data?.airport || { ...airportForm, id: Date.now() };
        setAirports((prev) => [...prev, created]);
        showToast('success', 'Airport registered and synchronized with flight dropdowns.');
      }
      setAirportForm({ name: '', code: '', city: '', country: '' });
      fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to save airport.');
    }
  };

  const handleEditAirport = (airport) => {
    setEditingAirportId(airport.id);
    setAirportForm({
      name: airport.name || '',
      code: airport.code || '',
      city: airport.city || '',
      country: airport.country || '',
    });
  };

  const handleDeleteAirport = async () => {
    if (!deleteConfirmAirport) return;
    try {
      await api.delete(`/admin/airports/${deleteConfirmAirport.id}`).catch(() => null);
      setAirports((prev) => prev.filter((a) => a.id !== deleteConfirmAirport.id));
      showToast('success', `Airport ${deleteConfirmAirport.code} deleted.`);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to delete airport.');
    } finally {
      setDeleteConfirmAirport(null);
    }
  };

  // Promo Code CRUD Handlers
  const handleSavePromo = async (e) => {
    e.preventDefault();
    const payload = {
      code: promoForm.code.trim().toUpperCase(),
      type: promoForm.type,
      value: Number(promoForm.value || 0),
      max_discount:
        promoForm.max_discount !== '' && promoForm.max_discount !== null
          ? Number(promoForm.max_discount)
          : null,
      expires_at: promoForm.expires_at || null,
      is_active: Boolean(promoForm.is_active),
    };

    if (!payload.code || payload.value <= 0) {
      showToast('error', 'Please enter a valid promo code and discount value.');
      return;
    }

    if (payload.type === 'percentage' && payload.value > 100) {
      showToast('error', 'Percentage discount cannot exceed 100%.');
      return;
    }

    try {
      if (editingPromoId) {
        await api.put(`/admin/promos/${editingPromoId}`, payload);
        showToast('success', `Promo code ${payload.code} updated in database.`);
        setEditingPromoId(null);
      } else {
        await api.post('/admin/promos', payload);
        showToast('success', `Promo code ${payload.code} saved to database.`);
      }
      setPromoForm({
        code: '',
        type: 'percentage',
        value: '',
        max_discount: '',
        expires_at: '',
        is_active: true,
      });
      await fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to save promo code to database.');
    }
  };

  const handleEditPromo = (promo) => {
    setEditingPromoId(promo.id);
    setPromoForm({
      code: promo.code || '',
      type: promo.type || 'percentage',
      value: promo.value ?? '',
      max_discount: promo.max_discount ?? '',
      expires_at: promo.expires_at ? promo.expires_at.slice(0, 10) : '',
      is_active: Boolean(promo.is_active),
    });
  };

  const handleTogglePromoStatus = async (promo) => {
    const updatedStatus = !promo.is_active;
    try {
      await api.patch(`/admin/promos/${promo.id}`, { is_active: updatedStatus });
      showToast('success', `${promo.code} is now ${updatedStatus ? 'Active' : 'Inactive'}.`);
      await fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update promo status.');
    }
  };

  const handleDeletePromo = async (promo) => {
    try {
      await api.delete(`/admin/promos/${promo.id}`);
      showToast('success', `Promo code ${promo.code} removed from database.`);
      await fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to delete promo code.');
    }
  };

  // User Role Handler
  const handleRoleToggle = async (targetUser) => {
    try {
      await api.post(`/admin/users/${targetUser.id}/toggle-role`).catch(() =>
        api.patch(`/admin/users/${targetUser.id}/role`, {
          role: targetUser.role === 'admin' ? 'user' : 'admin',
        })
      );
      showToast('success', `Updated role for ${targetUser.name}.`);
      fetchAllData(false);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update user role.');
    }
  };

  // Helper: Status badge colors for flights
  const getFlightStatusBadge = (status) => {
    switch (status) {
      case 'delayed':
        return { label: 'DELAYED', bg: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b' };
      case 'rescheduled':
        return { label: 'RESCHEDULED', bg: 'rgba(14, 165, 233, 0.2)', color: '#0ea5e9' };
      case 'cancelled':
        return { label: 'CANCELLED', bg: 'rgba(239, 68, 68, 0.2)', color: '#ef4444' };
      default:
        return { label: 'ON TIME', bg: 'rgba(16, 185, 129, 0.16)', color: '#10b981' };
    }
  };

  // Hybrid Glassmorphism Surfaces
  const glassShellStyle = {
    width: '100%',
    maxWidth: '1420px',
    minHeight: '78vh',
    display: 'grid',
    gridTemplateColumns: '260px 1fr',
    borderRadius: '20px',
    overflow: 'hidden',
    background: isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(9, 20, 38, 0.78)',
    backdropFilter: 'blur(18px)',
    WebkitBackdropFilter: 'blur(18px)',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.12)' : '1px solid rgba(151, 254, 237, 0.22)',
    boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
    color: isLight ? '#0f172a' : '#f8fafc',
  };

  const sidebarStyle = {
    padding: '24px 16px',
    background: isLight ? 'rgba(241, 245, 249, 0.85)' : 'rgba(6, 15, 30, 0.88)',
    borderRight: isLight ? '1px solid rgba(15, 23, 42, 0.1)' : '1px solid rgba(151, 254, 237, 0.14)',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  };

  const cardStyle = {
    padding: '20px',
    borderRadius: '14px',
    background: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(15, 32, 58, 0.76)',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(151, 254, 237, 0.16)',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
  };

  const inputStyle = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '10px',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.2)' : '1px solid rgba(151, 254, 237, 0.28)',
    background: isLight ? '#ffffff' : 'rgba(6, 15, 30, 0.75)',
    color: isLight ? '#0f172a' : '#f8fafc',
    outline: 'none',
    fontSize: '0.9rem',
  };

  const primaryBtnStyle = {
    padding: '9px 14px',
    borderRadius: '10px',
    border: 'none',
    background: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
    color: '#fff',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '0.84rem',
  };

  const excelBtnStyle = {
    padding: '9px 14px',
    borderRadius: '10px',
    border: 'none',
    background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
    color: '#fff',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '0.84rem',
  };

  const csvBtnStyle = {
    padding: '9px 14px',
    borderRadius: '10px',
    border: isLight ? '1px solid rgba(5, 150, 105, 0.45)' : '1px solid rgba(52, 211, 153, 0.45)',
    background: 'transparent',
    color: isLight ? '#047857' : '#34d399',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '0.84rem',
  };

  const dailySales = analytics?.daily_sales || [];
  const maxDailyRev = Math.max(...dailySales.map((d) => Number(d.revenue || 0)), 1);

  return (
    <div style={glassShellStyle}>
      {/* LEFT VERTICAL SIDEBAR */}
      <aside style={sidebarStyle}>
        <div>
          <div style={{ padding: '0 10px 18px', borderBottom: isLight ? '1px solid rgba(15,23,42,0.08)' : '1px solid rgba(255,255,255,0.08)', marginBottom: '16px' }}>
            <span style={{ fontSize: '0.7rem', letterSpacing: '1.6px', fontWeight: '800', color: isLight ? '#0284c7' : '#97feed' }}>
              ADMIN CONTROL CENTER
            </span>
            <div style={{ fontSize: '0.82rem', opacity: 0.75, marginTop: '4px' }}>
              {user?.email || 'admin@skypulse.com'}
            </div>
          </div>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {menuItems.map((item) => {
              const isActive = activeSegment === item.id;
              const badgeCount =
                item.id === 'revenue'
                  ? pendingRefunds.length
                  : item.id === 'flights'
                  ? lowSeatFlights.length
                  : item.id === 'failed'
                  ? failedTransactions.length
                  : 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSegment(item.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: isActive ? '1px solid rgba(14, 165, 233, 0.55)' : '1px solid transparent',
                    background: isActive
                      ? isLight
                        ? 'rgba(2, 132, 199, 0.14)'
                        : 'linear-gradient(90deg, rgba(14, 165, 233, 0.28) 0%, rgba(151, 254, 237, 0.08) 100%)'
                      : 'transparent',
                    color: isActive ? (isLight ? '#0369a1' : '#97feed') : isLight ? '#334155' : '#cbd5e1',
                    fontWeight: isActive ? '700' : '500',
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: '0.2s',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.1rem' }}>{item.icon}</span>
                    <span>{item.label}</span>
                  </span>

                  {badgeCount > 0 && (
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: '999px',
                        fontSize: '0.72rem',
                        fontWeight: '800',
                        background: item.id === 'revenue' ? '#f59e0b' : '#ef4444',
                        color: '#fff',
                      }}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Bottom Status */}
        <div style={{ padding: '12px', borderRadius: '12px', background: isLight ? 'rgba(2,132,199,0.08)' : 'rgba(151,254,237,0.07)', fontSize: '0.78rem' }}>
          <div style={{ fontWeight: '700', color: isLight ? '#0284c7' : '#97feed' }}>● System Online</div>
          <div style={{ opacity: 0.75, marginTop: '3px' }}>
            {flights.length} Flights • {bookings.length} Bookings
          </div>
          <div style={{ opacity: 0.6, marginTop: '2px', fontSize: '0.7rem' }}>
            Auto-sync: every 30s
          </div>
        </div>
      </aside>

      {/* RIGHT FOCUSED WORKSPACE */}
      <section style={{ padding: '28px 32px', overflowY: 'auto' }}>
        {/* Top Context Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px', paddingBottom: '16px', borderBottom: isLight ? '1px solid rgba(15,23,42,0.1)' : '1px solid rgba(255,255,255,0.1)' }}>
          <div>
            <div style={{ fontSize: '0.75rem', opacity: 0.65, marginBottom: '4px' }}>
              Control Center &rsaquo; {currentMenu.label}
            </div>
            <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700' }}>
              {currentMenu.icon} {currentMenu.label}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem', opacity: 0.75 }}>{currentMenu.desc}</p>
          </div>

          {/* Contextual Action & Export Buttons */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            {activeSegment === 'revenue' && (
              <>
                <button
                  type="button"
                  onClick={() => window.open(LIVE_GOOGLE_SHEET_URL, '_blank', 'noopener,noreferrer')}
                  style={{
                    ...excelBtnStyle,
                    background: 'linear-gradient(135deg, #16a34a 0%, #22c55e 100%)',
                  }}
                >
                  🟢 Live Revenue Sheet
                </button>
                <button type="button" onClick={() => handleExportSalesReport('excel')} style={excelBtnStyle}>
                  📊 Sales Report (.xlsx)
                </button>
                <button type="button" onClick={() => handleExportSalesReport('csv')} style={csvBtnStyle}>
                  📄 Sales Report (CSV)
                </button>
                <button type="button" onClick={() => window.print()} style={primaryBtnStyle}>
                  🖨️ Print PDF
                </button>
              </>
            )}

            {activeSegment === 'flights' && (
              <>
                <button type="button" onClick={() => handleExportFlightList('excel')} style={excelBtnStyle}>
                  📊 Export Flight List (.xlsx)
                </button>
                <button type="button" onClick={() => handleExportFlightList('csv')} style={csvBtnStyle}>
                  📄 CSV
                </button>
                <button type="button" onClick={openAddFlightModal} style={primaryBtnStyle}>
                  + Schedule New Flight
                </button>
              </>
            )}

            {activeSegment === 'bookings' && (
              <>
                <button type="button" onClick={() => handleExportPassengerManifest('excel')} style={excelBtnStyle}>
                  📋 Export Passenger Manifest (.xlsx)
                </button>
                <button type="button" onClick={() => handleExportPassengerManifest('csv')} style={csvBtnStyle}>
                  📄 CSV
                </button>
              </>
            )}
          </div>
        </div>

        {/* Toast Feedback */}
        {toast.text && !flightModalOpen && (
          <div style={{
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '18px',
            background: toast.type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
            border: toast.type === 'success' ? '1px solid #34d399' : '1px solid #f87171',
            color: toast.type === 'success' ? (isLight ? '#065f46' : '#a7f3d0') : (isLight ? '#991b1b' : '#fecaca'),
            fontWeight: '600',
            fontSize: '0.88rem',
          }}>
            {toast.type === 'success' ? '✓ ' : '⚠️ '} {toast.text}
          </div>
        )}

        {loading ? (
          <div style={{ padding: '60px', textAlign: 'center', opacity: 0.75 }}>Loading workspace data...</div>
        ) : (
          <>
            {/* SEGMENT 1: EXECUTIVE OVERVIEW */}
            {activeSegment === 'overview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                {(pendingRefunds.length > 0 || lowSeatFlights.length > 0) && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
                    {pendingRefunds.length > 0 && (
                      <div
                        style={{
                          padding: '16px 18px',
                          borderRadius: '14px',
                          background: isLight ? '#fffbeb' : 'rgba(245, 158, 11, 0.16)',
                          border: '1px solid #f59e0b',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: '800', fontSize: '0.88rem', color: isLight ? '#b45309' : '#fcd34d' }}>
                            🔔 {pendingRefunds.length} Pending Refund Approval{pendingRefunds.length > 1 ? 's' : ''}
                          </div>
                          <div style={{ fontSize: '0.8rem', opacity: 0.85, marginTop: '3px' }}>
                            Passenger cancellation requests awaiting review & seat release.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSegment('revenue')}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#f59e0b',
                            color: '#fff',
                            fontWeight: '700',
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Review Now &rarr;
                        </button>
                      </div>
                    )}

                    {lowSeatFlights.length > 0 && (
                      <div
                        style={{
                          padding: '16px 18px',
                          borderRadius: '14px',
                          background: isLight ? '#fef2f2' : 'rgba(239, 68, 68, 0.16)',
                          border: '1px solid #ef4444',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: '800', fontSize: '0.88rem', color: isLight ? '#b91c1c' : '#fca5a5' }}>
                            ⚠️ Low-Seat Alert: {lowSeatFlights.length} Upcoming Flight{lowSeatFlights.length > 1 ? 's' : ''} (&le;5 Seats)
                          </div>
                          <div style={{ fontSize: '0.8rem', opacity: 0.85, marginTop: '3px' }}>
                            {lowSeatFlights.map((f) => `${f.flight_number} (${f.available_seats} left)`).join(', ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSegment('flights')}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#ef4444',
                            color: '#fff',
                            fontWeight: '700',
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Manage Fleet &rarr;
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '18px' }}>
                  <div style={cardStyle}>
                    <div style={{ fontSize: '0.78rem', opacity: 0.7, fontWeight: '700' }}>NET CONFIRMED REVENUE</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: '800', color: '#10b981', marginTop: '8px' }}>
                      ৳{netConfirmedRevenue.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '0.78rem', opacity: 0.65, marginTop: '4px' }}>From active confirmed tickets</div>
                  </div>

                  <div style={cardStyle}>
                    <div style={{ fontSize: '0.78rem', opacity: 0.7, fontWeight: '700' }}>TOTAL REFUNDED</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: '800', color: '#f43f5e', marginTop: '8px' }}>
                      ৳{totalRefundedAmount.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '0.78rem', opacity: 0.75, marginTop: '4px' }}>
                      Fees Earned: <strong style={{ color: '#f59e0b' }}>৳{totalCancellationFees.toLocaleString()}</strong>
                    </div>
                  </div>

                  <div style={cardStyle}>
                    <div style={{ fontSize: '0.78rem', opacity: 0.7, fontWeight: '700' }}>CONFIRMED TICKETS</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: '800', color: '#0ea5e9', marginTop: '8px' }}>
                      {confirmedCount}
                    </div>
                    <div style={{ fontSize: '0.78rem', opacity: 0.65, marginTop: '4px' }}>Issued boarding passes</div>
                  </div>

                  <div style={cardStyle}>
                    <div style={{ fontSize: '0.78rem', opacity: 0.7, fontWeight: '700' }}>ACTIVE FLEET SCHEDULES</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: '800', color: '#a855f7', marginTop: '8px' }}>
                      {flights.length}
                    </div>
                    <div style={{ fontSize: '0.78rem', opacity: 0.65, marginTop: '4px' }}>Live scheduled flights</div>
                  </div>
                </div>

                <div style={cardStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>📈 Daily Sales Trend</h3>
                    <button
                      type="button"
                      onClick={() => setActiveSegment('revenue')}
                      style={{ background: 'none', border: 'none', color: isLight ? '#0284c7' : '#97feed', cursor: 'pointer', fontWeight: '600', fontSize: '0.84rem' }}
                    >
                      View Detailed Breakdown &rarr;
                    </button>
                  </div>

                  {dailySales.length === 0 ? (
                    <p style={{ opacity: 0.65, fontSize: '0.9rem' }}>No daily sales records available yet.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {dailySales.slice(0, 7).map((day, idx) => {
                        const rev = Number(day.revenue || 0);
                        const pct = Math.max((rev / maxDailyRev) * 100, 4);
                        return (
                          <div key={idx} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 120px', alignItems: 'center', gap: '14px', fontSize: '0.86rem' }}>
                            <span style={{ opacity: 0.8, fontWeight: '600' }}>{day.date}</span>
                            <div style={{ height: '12px', borderRadius: '999px', background: isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', borderRadius: '999px', background: 'linear-gradient(90deg, #0284c7, #38bdf8)' }} />
                            </div>
                            <span style={{ textAlign: 'right', fontWeight: '700', color: '#10b981' }}>৳{rev.toLocaleString()}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SEGMENT 2: REVENUE, DATE-RANGE FILTERS & REFUND APPROVALS */}
            {activeSegment === 'revenue' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div style={{ ...cardStyle, border: pendingRefunds.length > 0 ? '1px solid #f59e0b' : cardStyle.border }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
                      ↩️ Refund & Cancellation Approval Queue ({pendingRefunds.length} Pending)
                    </h3>
                  </div>

                  {bookings.filter((b) => ['cancel_requested', 'cancelled'].includes(b.status)).length === 0 ? (
                    <p style={{ opacity: 0.65, fontSize: '0.88rem', margin: 0 }}>No refund or cancellation requests found.</p>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                        <thead>
                          <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                            <th style={{ padding: '10px 6px' }}>PNR</th>
                            <th style={{ padding: '10px 6px' }}>Passenger</th>
                            <th style={{ padding: '10px 6px' }}>Flight & Seats</th>
                            <th style={{ padding: '10px 6px' }}>Paid</th>
                            <th style={{ padding: '10px 6px' }}>Refund Breakdown (%)</th>
                            <th style={{ padding: '10px 6px' }}>Status</th>
                            <th style={{ padding: '10px 6px', textAlign: 'right' }}>Admin Decision</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bookings
                            .filter((b) => ['cancel_requested', 'cancelled'].includes(b.status))
                            .map((b) => {
                              const { paid, fee, refunded, feePercent, refundPercent } = getRefundBreakdown(b);
                              const refId = b.refund_reference || `RFD-${b.booking_reference}`;
                              return (
                                <tr key={b.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                                  <td style={{ padding: '10px 6px', fontWeight: '700' }}>
                                    <div>{b.booking_reference}</div>
                                    <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: isLight ? '#0369a1' : '#38bdf8' }}>
                                      {refId}
                                    </div>
                                  </td>
                                  <td style={{ padding: '10px 6px' }}>
                                    <div>{b.passenger_name || b.user?.name || 'Passenger'}</div>
                                    <div style={{ fontSize: '0.74rem', opacity: 0.7 }}>{b.payment_method || 'Card'}</div>
                                  </td>
                                  <td style={{ padding: '10px 6px' }}>
                                    {b.flight?.flight_number || 'N/A'} ({b.seat_numbers})
                                  </td>
                                  <td style={{ padding: '10px 6px', fontWeight: '700' }}>
                                    ৳{paid.toLocaleString()}
                                  </td>
                                  <td style={{ padding: '10px 6px' }}>
                                    <div style={{ fontWeight: '800', color: '#10b981' }}>
                                      ৳{refunded.toLocaleString()} ({refundPercent}%)
                                    </div>
                                    <div style={{ fontSize: '0.74rem', color: fee > 0 ? '#f43f5e' : '#10b981', fontWeight: '600' }}>
                                      Fee: {fee > 0 ? `৳${fee.toLocaleString()} (${feePercent}%)` : '৳0 (0% Waived)'}
                                    </div>
                                    {b.cancel_reason && (
                                      <div style={{ fontSize: '0.72rem', opacity: 0.75, marginTop: '2px' }}>
                                        Reason: {b.cancel_reason}
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ padding: '10px 6px' }}>
                                    <span
                                      style={{
                                        padding: '3px 10px',
                                        borderRadius: '999px',
                                        fontSize: '0.74rem',
                                        fontWeight: '700',
                                        background: b.status === 'cancel_requested' ? 'rgba(245,158,11,0.2)' : 'rgba(244,63,94,0.18)',
                                        color: b.status === 'cancel_requested' ? '#f59e0b' : '#f43f5e',
                                      }}
                                    >
                                      {b.status === 'cancel_requested' ? 'PENDING APPROVAL' : 'REFUNDED'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '10px 6px', textAlign: 'right' }}>
                                    {b.status === 'cancel_requested' ? (
                                      <div style={{ display: 'inline-flex', gap: '8px' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleApproveRefund(b)}
                                          style={{
                                            padding: '6px 11px',
                                            borderRadius: '8px',
                                            border: 'none',
                                            background: '#10b981',
                                            color: '#fff',
                                            fontWeight: '700',
                                            fontSize: '0.78rem',
                                            cursor: 'pointer',
                                          }}
                                        >
                                          ✓ Approve & Restore Seats
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => openRejectModal(b)}
                                          style={{
                                            padding: '6px 11px',
                                            borderRadius: '8px',
                                            border: '1px solid rgba(244,63,94,0.45)',
                                            background: 'transparent',
                                            color: '#f43f5e',
                                            fontWeight: '700',
                                            fontSize: '0.78rem',
                                            cursor: 'pointer',
                                          }}
                                        >
                                          ✕ Reject
                                        </button>
                                      </div>
                                    ) : (
                                      <span style={{ fontSize: '0.78rem', opacity: 0.65 }}>Processed & Seats Restored</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Financial Transaction Ledger */}
                <div style={cardStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.05rem' }}>📅 Financial Transaction Ledger (Date-Range & Status Filter)</h3>
                      <div style={{ fontSize: '0.8rem', opacity: 0.7, marginTop: '3px' }}>
                        Showing {filteredReportBookings.length} transactions • Filtered Total: <strong style={{ color: '#10b981' }}>৳{filteredReportTotal.toLocaleString()}</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', opacity: 0.7 }}>From Date</label>
                        <input
                          type="date"
                          value={reportStartDate}
                          onChange={(e) => setReportStartDate(e.target.value)}
                          style={{ ...inputStyle, padding: '7px 10px', width: 'auto' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', opacity: 0.7 }}>To Date</label>
                        <input
                          type="date"
                          value={reportEndDate}
                          onChange={(e) => setReportEndDate(e.target.value)}
                          style={{ ...inputStyle, padding: '7px 10px', width: 'auto' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', opacity: 0.7 }}>Payment Status</label>
                        <select
                          value={reportPaymentStatus}
                          onChange={(e) => setReportPaymentStatus(e.target.value)}
                          style={{ ...inputStyle, padding: '8px 10px', width: 'auto' }}
                        >
                          <option value="all">All Transactions</option>
                          <option value="paid">Paid / Confirmed</option>
                          <option value="refund_pending">Refund Pending</option>
                          <option value="refunded">Refunded / Cancelled</option>
                        </select>
                      </div>
                      {(reportStartDate || reportEndDate || reportPaymentStatus !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setReportStartDate('');
                            setReportEndDate('');
                            setReportPaymentStatus('all');
                          }}
                          style={{ marginTop: '14px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: '0.8rem' }}
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                          <th style={{ padding: '10px 6px' }}>PNR</th>
                          <th style={{ padding: '10px 6px' }}>Passenger</th>
                          <th style={{ padding: '10px 6px' }}>Flight</th>
                          <th style={{ padding: '10px 6px' }}>Payment Method</th>
                          <th style={{ padding: '10px 6px' }}>Promo</th>
                          <th style={{ padding: '10px 6px' }}>Date</th>
                          <th style={{ padding: '10px 6px' }}>Status</th>
                          <th style={{ padding: '10px 6px', textAlign: 'right' }}>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredReportBookings.map((b) => {
                          const isRef = ['cancel_requested', 'cancelled'].includes(b.status);
                          const { paid, fee, refunded, refundPercent } = getRefundBreakdown(b);
                          return (
                            <tr key={b.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                              <td style={{ padding: '10px 6px', fontWeight: '700' }}>{b.booking_reference}</td>
                              <td style={{ padding: '10px 6px' }}>{b.passenger_name || b.user?.name || 'Passenger'}</td>
                              <td style={{ padding: '10px 6px' }}>{b.flight?.flight_number || 'N/A'}</td>
                              <td style={{ padding: '10px 6px', fontSize: '0.8rem' }}>{b.payment_method || 'Card'}</td>
                              <td style={{ padding: '10px 6px', fontSize: '0.78rem', color: b.promo_code ? '#10b981' : 'inherit' }}>
                                {b.promo_code ? `${b.promo_code} (-৳${Number(b.discount_amount || 0)})` : '—'}
                              </td>
                              <td style={{ padding: '10px 6px' }}>{b.created_at ? new Date(b.created_at).toLocaleDateString() : 'N/A'}</td>
                              <td style={{ padding: '10px 6px' }}>
                                <span
                                  style={{
                                    padding: '3px 9px',
                                    borderRadius: '999px',
                                    fontSize: '0.73rem',
                                    fontWeight: '700',
                                    background:
                                      b.status === 'cancelled'
                                        ? 'rgba(244,63,94,0.18)'
                                        : b.status === 'cancel_requested'
                                        ? 'rgba(245,158,11,0.2)'
                                        : 'rgba(16,185,129,0.18)',
                                    color:
                                      b.status === 'cancelled'
                                        ? '#f43f5e'
                                        : b.status === 'cancel_requested'
                                        ? '#f59e0b'
                                        : '#10b981',
                                  }}
                                >
                                  {b.status === 'cancelled'
                                    ? 'REFUNDED'
                                    : b.status === 'cancel_requested'
                                    ? 'REFUND PENDING'
                                    : 'PAID'}
                                </span>
                              </td>
                              <td style={{ padding: '10px 6px', textAlign: 'right', fontWeight: '700' }}>
                                <div>৳{paid.toLocaleString()}</div>
                                {isRef && (
                                  <div style={{ fontSize: '0.72rem', color: '#f43f5e', fontWeight: '600' }}>
                                    Ref: ৳{refunded.toLocaleString()} ({refundPercent}%) {fee > 0 ? `• Fee: ৳${fee.toLocaleString()}` : ''}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
                  <div style={cardStyle}>
                    <h3 style={{ marginTop: 0, fontSize: '1.05rem' }}>🏢 Airline-Wise Revenue</h3>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                          <th style={{ padding: '10px 6px' }}>Airline</th>
                          <th style={{ padding: '10px 6px' }}>Tickets</th>
                          <th style={{ padding: '10px 6px', textAlign: 'right' }}>Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(analytics?.airline_sales || []).map((item, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                            <td style={{ padding: '10px 6px', fontWeight: '600' }}>{item.airline}</td>
                            <td style={{ padding: '10px 6px' }}>{item.total_tickets || 0}</td>
                            <td style={{ padding: '10px 6px', textAlign: 'right', color: '#10b981', fontWeight: '700' }}>
                              ৳{Number(item.revenue || 0).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div style={cardStyle}>
                    <h3 style={{ marginTop: 0, fontSize: '1.05rem' }}>🛫 Top Performing Routes</h3>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                          <th style={{ padding: '10px 6px' }}>Route</th>
                          <th style={{ padding: '10px 6px' }}>Tickets</th>
                          <th style={{ padding: '10px 6px', textAlign: 'right' }}>Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(analytics?.route_sales || []).map((r, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                            <td style={{ padding: '10px 6px', fontWeight: '600' }}>{r.origin} &rarr; {r.destination}</td>
                            <td style={{ padding: '10px 6px' }}>{r.total_tickets || 0}</td>
                            <td style={{ padding: '10px 6px', textAlign: 'right', color: '#0ea5e9', fontWeight: '700' }}>
                              ৳{Number(r.revenue || 0).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* SEGMENT: PROMO CODE & DISCOUNT MANAGEMENT */}
            {activeSegment === 'promos' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
                <div style={cardStyle}>
                  <h3 style={{ marginTop: 0 }}>
                    {editingPromoId ? '✏️ Edit Promo Code' : '🏷️ Create New Promo Code'}
                  </h3>
                  <form onSubmit={handleSavePromo} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '0.76rem', opacity: 0.75 }}>Promo Code</label>
                      <input
                        required
                        placeholder="e.g., EID2027"
                        value={promoForm.code}
                        onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value.toUpperCase() })}
                        style={inputStyle}
                      />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label style={{ fontSize: '0.76rem', opacity: 0.75 }}>Discount Type</label>
                        <select
                          value={promoForm.type}
                          onChange={(e) => setPromoForm({ ...promoForm, type: e.target.value })}
                          style={inputStyle}
                        >
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed">Fixed Amount (৳)</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: '0.76rem', opacity: 0.75 }}>
                          Discount Value ({promoForm.type === 'percentage' ? '%' : 'BDT'})
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          max={promoForm.type === 'percentage' ? 100 : undefined}
                          placeholder={promoForm.type === 'percentage' ? 'e.g., 10' : 'e.g., 500'}
                          value={promoForm.value}
                          onChange={(e) => setPromoForm({ ...promoForm, value: e.target.value })}
                          style={inputStyle}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label style={{ fontSize: '0.76rem', opacity: 0.75 }}>Max Discount Cap (৳, Optional)</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="e.g., 1500"
                          value={promoForm.max_discount}
                          onChange={(e) => setPromoForm({ ...promoForm, max_discount: e.target.value })}
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.76rem', opacity: 0.75 }}>Expiry Date</label>
                        <input
                          type="date"
                          value={promoForm.expires_at}
                          onChange={(e) => setPromoForm({ ...promoForm, expires_at: e.target.value })}
                          style={inputStyle}
                        />
                      </div>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={promoForm.is_active}
                        onChange={(e) => setPromoForm({ ...promoForm, is_active: e.target.checked })}
                      />
                      Active immediately
                    </label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button type="submit" style={{ ...primaryBtnStyle, flex: 1 }}>
                        {editingPromoId ? 'Update Promo Code' : '+ Create Promo Code'}
                      </button>
                      {editingPromoId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPromoId(null);
                            setPromoForm({ code: '', type: 'percentage', value: '', max_discount: '', expires_at: '', is_active: true });
                          }}
                          style={{ padding: '9px 14px', borderRadius: '10px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                <div style={cardStyle}>
                  <h3 style={{ marginTop: 0 }}>🎟️ Active & Scheduled Promos ({promos.length})</h3>
                  {promos.length === 0 ? (
                    <p style={{ opacity: 0.7, fontSize: '0.88rem', margin: 0 }}>
                      No promo codes found in database. Create your first promo code on the left.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {promos.map((p) => (
                        <div
                          key={p.id}
                          style={{
                            padding: '12px 14px',
                            borderRadius: '12px',
                            background: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.04)',
                            border: p.is_active ? '1px solid rgba(16,185,129,0.4)' : '1px solid rgba(148,163,184,0.25)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '10px',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: '800', fontSize: '0.96rem', color: isLight ? '#0284c7' : '#97feed' }}>
                              {p.code}{' '}
                              <span
                                style={{
                                  marginLeft: '6px',
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  fontSize: '0.7rem',
                                  background: p.is_active ? 'rgba(16,185,129,0.18)' : 'rgba(244,63,94,0.18)',
                                  color: p.is_active ? '#10b981' : '#f43f5e',
                                }}
                              >
                                {p.is_active ? 'ACTIVE' : 'INACTIVE'}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.8rem', opacity: 0.78, marginTop: '3px' }}>
                              {p.type === 'percentage' ? `${p.value}% Off Total Bill` : `৳${p.value} Flat Off`}
                              {p.max_discount ? ` • Up to ৳${Number(p.max_discount).toLocaleString()}` : ''}
                              {p.expires_at ? ` • Expires: ${p.expires_at}` : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => handleTogglePromoStatus(p)}
                              style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: '0.76rem', fontWeight: '600' }}
                            >
                              {p.is_active ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditPromo(p)}
                              style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(14,165,233,0.45)', background: 'transparent', color: '#0ea5e9', cursor: 'pointer', fontSize: '0.76rem', fontWeight: '600' }}
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePromo(p)}
                              style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(244,63,94,0.45)', background: 'transparent', color: '#f43f5e', cursor: 'pointer', fontSize: '0.76rem', fontWeight: '600' }}
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SEGMENT 3: FLIGHT MANAGEMENT */}
            {activeSegment === 'flights' && (
              <div>
                {/* Low-Seat Alert Banner (only for Upcoming flights) */}
                {lowSeatFlights.length > 0 && (
                  <div
                    style={{
                      padding: '14px 18px',
                      borderRadius: '12px',
                      marginBottom: '16px',
                      background: isLight ? '#fef2f2' : 'rgba(239, 68, 68, 0.16)',
                      border: '1px solid #ef4444',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: '800', fontSize: '0.88rem', color: isLight ? '#b91c1c' : '#fca5a5' }}>
                        ⚠️ Low-Seat Alert ({lowSeatFlights.length} Upcoming Flight{lowSeatFlights.length > 1 ? 's' : ''} with &le;5 Seats Left)
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                        {lowSeatFlights.map((lf) => (
                          <button
                            key={lf.id}
                            type="button"
                            onClick={() => {
                              setFlightScheduleFilter('upcoming');
                              setFlightSearch(lf.flight_number);
                            }}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              border: '1px solid rgba(239, 68, 68, 0.5)',
                              background: isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.6)',
                              color: isLight ? '#b91c1c' : '#fecaca',
                              fontSize: '0.78rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                            }}
                            title="Click to find this flight in the table"
                          >
                            ✈️ {lf.flight_number} ({lf.origin} → {lf.destination}) • {lf.available_seats} left
                          </button>
                        ))}
                      </div>
                    </div>

                    {flightSearch && (
                      <button
                        type="button"
                        onClick={() => setFlightSearch('')}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '8px',
                          border: '1px solid #ef4444',
                          background: 'transparent',
                          color: isLight ? '#b91c1c' : '#fca5a5',
                          fontSize: '0.78rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                        }}
                      >
                        Show All Flights
                      </button>
                    )}
                  </div>
                )}

                <div style={cardStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', marginBottom: '16px', gap: '12px' }}>
                    <input
                      type="text"
                      placeholder="🔍 Search by flight number, airline, origin, or destination..."
                      value={flightSearch}
                      onChange={(e) => setFlightSearch(e.target.value)}
                      style={{ ...inputStyle, maxWidth: '380px' }}
                    />

                    {/* Upcoming / Past History / All Flights Filter Tabs */}
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      {[
                        { id: 'upcoming', label: '🟢 Upcoming' },
                        { id: 'history', label: '📜 Past History' },
                        { id: 'all', label: 'All Flights' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFlightScheduleFilter(tab.id)}
                          style={{
                            padding: '7px 14px',
                            borderRadius: '8px',
                            border: '1px solid rgba(14,165,233,0.4)',
                            background: flightScheduleFilter === tab.id ? '#0284c7' : 'transparent',
                            color: flightScheduleFilter === tab.id ? '#fff' : 'inherit',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                          }}
                        >
                          {tab.label}
                        </button>
                      ))}
                      <span style={{ fontSize: '0.82rem', opacity: 0.75, marginLeft: '6px' }}>
                        ({filteredFlights.length})
                      </span>
                    </div>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                          <th style={{ padding: '12px 8px' }}>Flight & Status</th>
                          <th style={{ padding: '12px 8px' }}>Airline</th>
                          <th style={{ padding: '12px 8px' }}>Route</th>
                          <th style={{ padding: '12px 8px' }}>Departure</th>
                          <th style={{ padding: '12px 8px' }}>Class Fares (Eco / Bus / 1st)</th>
                          <th style={{ padding: '12px 8px' }}>Seats</th>
                          <th style={{ padding: '12px 8px', textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedFlights.map((f) => {
                          const eco = Number(f.price || 0);
                          const bus = Number(f.business_price || Math.round(eco * 1.6));
                          const fst = Number(f.first_class_price || Math.round(eco * 2.4));
                          const seatsLeft = f.available_seats ?? 24;
                          const depDate = new Date((f.departure_time || '').replace(' ', 'T'));
                          const isPast = !isNaN(depDate.getTime()) && depDate < todayStart;
                          const badge = getFlightStatusBadge(f.status || 'on_time');

                          return (
                            <tr key={f.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)', opacity: isPast || f.status === 'cancelled' ? 0.75 : 1 }}>
                              <td style={{ padding: '12px 8px', fontWeight: '700', color: isLight ? '#0284c7' : '#97feed' }}>
                                <div>{f.flight_number}</div>
                                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                                  <span
                                    title={f.delay_reason || ''}
                                    style={{
                                      display: 'inline-block',
                                      padding: '2px 7px',
                                      borderRadius: '999px',
                                      fontSize: '0.66rem',
                                      fontWeight: '800',
                                      background: badge.bg,
                                      color: badge.color,
                                    }}
                                  >
                                    {badge.label}
                                  </span>
                                  {isPast && (
                                    <span style={{ display: 'inline-block', padding: '2px 6px', borderRadius: '999px', fontSize: '0.66rem', background: 'rgba(100,116,139,0.25)', color: '#94a3b8' }}>
                                      DEPARTED
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: '12px 8px' }}>{f.airline || 'SkyPulse Airways'}</td>
                              <td style={{ padding: '12px 8px' }}>
                                {f.origin} &rarr; {f.destination}
                              </td>
                              <td style={{ padding: '12px 8px', fontSize: '0.82rem' }}>
                                <div>{f.departure_time ? new Date(f.departure_time).toLocaleString() : 'N/A'}</div>
                                {f.original_departure_time && (f.status === 'delayed' || f.status === 'rescheduled') && (
                                  <div style={{ fontSize: '0.72rem', opacity: 0.65, textDecoration: 'line-through' }}>
                                    Was: {new Date(f.original_departure_time).toLocaleString()}
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '12px 8px', fontSize: '0.82rem' }}>
                                <span style={{ fontWeight: '700', color: '#10b981' }}>৳{eco.toLocaleString()}</span>
                                <span style={{ opacity: 0.6 }}> / </span>
                                <span style={{ fontWeight: '600', color: '#0ea5e9' }}>৳{bus.toLocaleString()}</span>
                                <span style={{ opacity: 0.6 }}> / </span>
                                <span style={{ fontWeight: '600', color: '#a855f7' }}>৳{fst.toLocaleString()}</span>
                              </td>
                              <td style={{ padding: '12px 8px', fontWeight: '700', color: !isPast && f.status !== 'cancelled' && seatsLeft <= 5 ? '#ef4444' : 'inherit' }}>
                                {seatsLeft} / 24 {!isPast && f.status !== 'cancelled' && seatsLeft <= 5 ? '⚠️' : ''}
                              </td>
                              <td style={{ padding: '12px 8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                <div
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    flexWrap: 'nowrap',
                                    justifyContent: 'flex-end',
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => openStatusModal(f)}
                                    title="Update Status / Reschedule"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '6px 10px',
                                      borderRadius: '8px',
                                      border: isLight ? '1px solid #fcd34d' : '1px solid rgba(245,158,11,0.45)',
                                      background: isLight ? '#fffbeb' : 'rgba(245,158,11,0.12)',
                                      color: isLight ? '#b45309' : '#fbbf24',
                                      cursor: 'pointer',
                                      fontSize: '0.76rem',
                                      fontWeight: '700',
                                      whiteSpace: 'nowrap',
                                      transition: 'all 0.15s ease',
                                    }}
                                  >
                                    <span>⏱️</span> Status
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openSeatMapPreview(f)}
                                    title="View Cabin Seat Map"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '6px 10px',
                                      borderRadius: '8px',
                                      border: isLight ? '1px solid #a7f3d0' : '1px solid rgba(16,185,129,0.4)',
                                      background: isLight ? '#ecfdf5' : 'rgba(16,185,129,0.12)',
                                      color: isLight ? '#047857' : '#34d399',
                                      cursor: 'pointer',
                                      fontSize: '0.76rem',
                                      fontWeight: '700',
                                      whiteSpace: 'nowrap',
                                      transition: 'all 0.15s ease',
                                    }}
                                  >
                                    <span>💺</span> Seats
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openEditFlightModal(f)}
                                    title="Edit Flight"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '6px 10px',
                                      borderRadius: '8px',
                                      border: isLight ? '1px solid #bae6fd' : '1px solid rgba(14,165,233,0.4)',
                                      background: isLight ? '#f0f9ff' : 'rgba(14,165,233,0.12)',
                                      color: isLight ? '#0369a1' : '#38bdf8',
                                      cursor: 'pointer',
                                      fontSize: '0.76rem',
                                      fontWeight: '700',
                                      whiteSpace: 'nowrap',
                                      transition: 'all 0.15s ease',
                                    }}
                                  >
                                    <span>✏️</span> Edit
                                  </button>

                                  <button
                                    type="button"
                                    disabled={deletingFlightId === f.id}
                                    onClick={() => setDeleteConfirmFlight(f)}
                                    title="Delete Flight"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '6px 10px',
                                      borderRadius: '8px',
                                      border: isLight ? '1px solid #fecdd3' : '1px solid rgba(244,63,94,0.4)',
                                      background: isLight ? '#fff1f2' : 'rgba(244,63,94,0.12)',
                                      color: isLight ? '#be123c' : '#fb7185',
                                      cursor: deletingFlightId === f.id ? 'not-allowed' : 'pointer',
                                      fontSize: '0.76rem',
                                      fontWeight: '700',
                                      whiteSpace: 'nowrap',
                                      transition: 'all 0.15s ease',
                                    }}
                                  >
                                    <span>🗑️</span> {deletingFlightId === f.id ? '...' : 'Delete'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Flight Table Pagination */}
                  {totalFlightPages > 1 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid rgba(148,163,184,0.16)' }}>
                      <span style={{ fontSize: '0.82rem', opacity: 0.75 }}>
                        Page {Math.min(flightPage, totalFlightPages)} of {totalFlightPages} ({filteredFlights.length} flights)
                      </span>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          disabled={flightPage <= 1}
                          onClick={() => setFlightPage((p) => Math.max(1, p - 1))}
                          style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: 'inherit', cursor: flightPage <= 1 ? 'not-allowed' : 'pointer', opacity: flightPage <= 1 ? 0.5 : 1, fontSize: '0.8rem', fontWeight: '600' }}
                        >
                          ← Prev
                        </button>
                        <button
                          type="button"
                          disabled={flightPage >= totalFlightPages}
                          onClick={() => setFlightPage((p) => Math.min(totalFlightPages, p + 1))}
                          style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: 'inherit', cursor: flightPage >= totalFlightPages ? 'not-allowed' : 'pointer', opacity: flightPage >= totalFlightPages ? 0.5 : 1, fontSize: '0.8rem', fontWeight: '600' }}
                        >
                          Next →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SEGMENT: FLIGHT CREW OPERATIONS */}
            {activeSegment === 'crew' && (
              <FlightCrewPanel flights={flights} theme={theme} />
            )}

            {/* SEGMENT 4: AIRPORTS & ROUTES (WITH EDIT & DELETE) */}
            {activeSegment === 'network' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
                  <div style={cardStyle}>
                    <h3 style={{ marginTop: 0 }}>
                      {editingAirportId ? '✏️ Edit Airport' : '🛬 Register New Airport'}
                    </h3>
                    <form onSubmit={handleAddAirport} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <input
                        required
                        placeholder="Airport Name (e.g., Hazrat Shahjalal Intl)"
                        value={airportForm.name}
                        onChange={(e) => setAirportForm({ ...airportForm, name: e.target.value })}
                        style={inputStyle}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <input
                          required
                          maxLength={4}
                          placeholder="IATA Code (e.g., DAC)"
                          value={airportForm.code}
                          onChange={(e) => setAirportForm({ ...airportForm, code: e.target.value.toUpperCase() })}
                          style={inputStyle}
                        />
                        <input
                          required
                          placeholder="City (e.g., Dhaka)"
                          value={airportForm.city}
                          onChange={(e) => setAirportForm({ ...airportForm, city: e.target.value })}
                          style={inputStyle}
                        />
                      </div>
                      <input
                        required
                        placeholder="Country (e.g., Bangladesh)"
                        value={airportForm.country}
                        onChange={(e) => setAirportForm({ ...airportForm, country: e.target.value })}
                        style={inputStyle}
                      />
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button type="submit" style={{ ...primaryBtnStyle, flex: 1 }}>
                          {editingAirportId ? 'Update Airport' : '+ Save & Synchronize Airport'}
                        </button>
                        {editingAirportId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAirportId(null);
                              setAirportForm({ name: '', code: '', city: '', country: '' });
                            }}
                            style={{ padding: '9px 14px', borderRadius: '10px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </form>
                  </div>

                  <div style={cardStyle}>
                    <h3 style={{ marginTop: 0 }}>🧭 Active Synchronized Locations ({availableLocations.length})</h3>
                    <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {availableLocations.map((loc, idx) => (
                        <div key={idx} style={{ padding: '10px 12px', borderRadius: '10px', background: isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.04)', display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
                          <span style={{ fontWeight: '600' }}>✈️ {loc}</span>
                          <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: '700' }}>ACTIVE</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Registered Airports Table with Edit/Delete */}
                <div style={cardStyle}>
                  <h3 style={{ marginTop: 0 }}>📋 Registered Airports Directory ({airports.length})</h3>
                  {airports.length === 0 ? (
                    <p style={{ opacity: 0.7, fontSize: '0.88rem', margin: 0 }}>No custom airports registered yet.</p>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                        <thead>
                          <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                            <th style={{ padding: '10px 8px' }}>IATA Code</th>
                            <th style={{ padding: '10px 8px' }}>Airport Name</th>
                            <th style={{ padding: '10px 8px' }}>City</th>
                            <th style={{ padding: '10px 8px' }}>Country</th>
                            <th style={{ padding: '10px 8px', textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {airports.map((a) => (
                            <tr key={a.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                              <td style={{ padding: '10px 8px', fontWeight: '800', color: isLight ? '#0284c7' : '#97feed' }}>{a.code}</td>
                              <td style={{ padding: '10px 8px' }}>{a.name}</td>
                              <td style={{ padding: '10px 8px' }}>{a.city}</td>
                              <td style={{ padding: '10px 8px' }}>{a.country}</td>
                              <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                                <div style={{ display: 'inline-flex', gap: '6px' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleEditAirport(a)}
                                    style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(14,165,233,0.45)', background: 'transparent', color: '#0ea5e9', cursor: 'pointer', fontSize: '0.78rem', fontWeight: '600' }}
                                  >
                                    ✏️ Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteConfirmAirport(a)}
                                    style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid rgba(244,63,94,0.45)', background: 'transparent', color: '#f43f5e', cursor: 'pointer', fontSize: '0.78rem', fontWeight: '600' }}
                                  >
                                    🗑️ Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SEGMENT 5: BOOKING OPERATIONS & PASSENGER MANIFEST */}
            {activeSegment === 'bookings' && (
              <div style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', flex: 1 }}>
                    <input
                      type="text"
                      placeholder="🔍 Search PNR, passenger, payment method..."
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                      style={{ ...inputStyle, maxWidth: '280px' }}
                    />

                    <select
                      value={manifestFlightFilter}
                      onChange={(e) => setManifestFlightFilter(e.target.value)}
                      style={{ ...inputStyle, maxWidth: '250px' }}
                    >
                      <option value="all">✈️ All Flights (Manifest)</option>
                      {flights.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.flight_number} ({f.origin} → {f.destination})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {['all', 'confirmed', 'cancel_requested', 'cancelled'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setBookingFilter(st)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '8px',
                          border: '1px solid rgba(14,165,233,0.4)',
                          background: bookingFilter === st ? '#0284c7' : 'transparent',
                          color: bookingFilter === st ? '#fff' : 'inherit',
                          cursor: 'pointer',
                          fontSize: '0.82rem',
                          fontWeight: '600',
                          textTransform: 'capitalize',
                        }}
                      >
                        {st === 'cancel_requested' ? 'Pending Refund' : st}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                        <th style={{ padding: '12px 8px' }}>PNR</th>
                        <th style={{ padding: '12px 8px' }}>Passenger</th>
                        <th style={{ padding: '12px 8px' }}>Flight</th>
                        <th style={{ padding: '12px 8px' }}>Seats</th>
                        <th style={{ padding: '12px 8px' }}>Payment Method</th>
                        <th style={{ padding: '12px 8px' }}>Amount</th>
                        <th style={{ padding: '12px 8px' }}>Status</th>
                        <th style={{ padding: '12px 8px', textAlign: 'right' }}>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedBookings.map((b) => (
                        <tr key={b.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                          <td style={{ padding: '12px 8px', fontWeight: '700' }}>{b.booking_reference}</td>
                          <td style={{ padding: '12px 8px' }}>{b.passenger_name || b.user?.name || 'Passenger'}</td>
                          <td style={{ padding: '12px 8px' }}>{b.flight?.flight_number || 'N/A'}</td>
                          <td style={{ padding: '12px 8px' }}>{b.seat_numbers}</td>
                          <td style={{ padding: '12px 8px', fontSize: '0.8rem' }}>
                            {b.payment_method || 'Card'}
                            {b.promo_code && (
                              <span style={{ display: 'block', fontSize: '0.72rem', color: '#10b981', fontWeight: '700' }}>
                                🏷️ {b.promo_code}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '12px 8px', fontWeight: '700' }}>৳{Number(b.total_price).toLocaleString()}</td>
                          <td style={{ padding: '12px 8px' }}>
                            <span style={{
                              padding: '3px 10px',
                              borderRadius: '999px',
                              fontSize: '0.75rem',
                              fontWeight: '700',
                              background:
                                b.status === 'confirmed'
                                  ? 'rgba(16,185,129,0.18)'
                                  : b.status === 'cancel_requested'
                                  ? 'rgba(245,158,11,0.2)'
                                  : 'rgba(244,63,94,0.18)',
                              color:
                                b.status === 'confirmed'
                                  ? '#10b981'
                                  : b.status === 'cancel_requested'
                                  ? '#f59e0b'
                                  : '#f43f5e',
                            }}>
                              {b.status === 'cancel_requested' ? 'PENDING REFUND' : b.status.toUpperCase()}
                            </span>
                          </td>
                          <td style={{ padding: '12px 8px', textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => setSelectedBookingDetails(b)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '7px 14px',
                                borderRadius: '999px',
                                border: isLight ? '1px solid #bae6fd' : '1px solid rgba(56, 189, 248, 0.35)',
                                background: isLight ? '#f0f9ff' : 'rgba(14, 165, 233, 0.14)',
                                color: isLight ? '#0369a1' : '#7dd3fc',
                                fontSize: '0.78rem',
                                fontWeight: '700',
                                whiteSpace: 'nowrap',
                                cursor: 'pointer',
                                boxShadow: isLight ? '0 1px 2px rgba(2, 132, 199, 0.08)' : 'none',
                                transition: 'all 0.2s ease',
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.background = '#0284c7';
                                e.currentTarget.style.color = '#ffffff';
                                e.currentTarget.style.borderColor = '#0284c7';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.background = isLight ? '#f0f9ff' : 'rgba(14, 165, 233, 0.14)';
                                e.currentTarget.style.color = isLight ? '#0369a1' : '#7dd3fc';
                                e.currentTarget.style.borderColor = isLight ? '#bae6fd' : 'rgba(56, 189, 248, 0.35)';
                              }}
                            >
                              <span>Details</span>
                              <span style={{ fontSize: '0.9rem', lineHeight: 1 }}>&rarr;</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Booking Table Pagination */}
                {totalBookingPages > 1 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid rgba(148,163,184,0.16)' }}>
                    <span style={{ fontSize: '0.82rem', opacity: 0.75 }}>
                      Page {Math.min(bookingPage, totalBookingPages)} of {totalBookingPages} ({filteredBookings.length} bookings)
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={bookingPage <= 1}
                        onClick={() => setBookingPage((p) => Math.max(1, p - 1))}
                        style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: 'inherit', cursor: bookingPage <= 1 ? 'not-allowed' : 'pointer', opacity: bookingPage <= 1 ? 0.5 : 1, fontSize: '0.8rem', fontWeight: '600' }}
                      >
                        ← Prev
                      </button>
                      <button
                        type="button"
                        disabled={bookingPage >= totalBookingPages}
                        onClick={() => setBookingPage((p) => Math.min(totalBookingPages, p + 1))}
                        style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)', background: 'transparent', color: 'inherit', cursor: bookingPage >= totalBookingPages ? 'not-allowed' : 'pointer', opacity: bookingPage >= totalBookingPages ? 0.5 : 1, fontSize: '0.8rem', fontWeight: '600' }}
                      >
                        Next →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SEGMENT: FAILED TRANSACTIONS AUDIT LOG */}
            {activeSegment === 'failed' && (
              <div style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
                      🚫 Failed Payment Attempts ({failedTransactions.length})
                    </h3>
                    <div style={{ fontSize: '0.8rem', opacity: 0.7, marginTop: '3px' }}>
                      All declined payment attempts are logged here and locked seats are automatically released.
                    </div>
                  </div>
                </div>

                {failedTransactions.length === 0 ? (
                  <p style={{ opacity: 0.7, fontSize: '0.9rem', margin: 0 }}>
                    No failed transactions recorded yet. 🎉
                  </p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                          <th style={{ padding: '10px 8px' }}>Date & Time</th>
                          <th style={{ padding: '10px 8px' }}>Passenger</th>
                          <th style={{ padding: '10px 8px' }}>Flight & Seats</th>
                          <th style={{ padding: '10px 8px' }}>Method / Account</th>
                          <th style={{ padding: '10px 8px' }}>Attempted Amount</th>
                          <th style={{ padding: '10px 8px' }}>Error Code</th>
                          <th style={{ padding: '10px 8px' }}>Failure Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {failedTransactions.map((ft) => (
                          <tr key={ft.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                            <td style={{ padding: '10px 8px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                              {ft.created_at ? new Date(ft.created_at).toLocaleString() : 'N/A'}
                            </td>
                            <td style={{ padding: '10px 8px' }}>
                              <div style={{ fontWeight: '700' }}>{ft.passenger_name || ft.user?.name || 'Guest'}</div>
                              {ft.user?.email && (
                                <div style={{ fontSize: '0.74rem', opacity: 0.7 }}>{ft.user.email}</div>
                              )}
                            </td>
                            <td style={{ padding: '10px 8px' }}>
                              <div style={{ fontWeight: '600' }}>{ft.flight?.flight_number || 'N/A'}</div>
                              <div style={{ fontSize: '0.74rem', opacity: 0.75 }}>Seats: {ft.seat_numbers || '—'}</div>
                            </td>
                            <td style={{ padding: '10px 8px' }}>
                              <div>{ft.payment_method || 'Card'}</div>
                              {ft.payment_account && (
                                <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', opacity: 0.75 }}>
                                  {ft.payment_account}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '10px 8px', fontWeight: '700', color: '#f43f5e' }}>
                              ৳{Number(ft.attempted_amount || 0).toLocaleString()}
                            </td>
                            <td style={{ padding: '10px 8px' }}>
                              <span
                                style={{
                                  padding: '3px 9px',
                                  borderRadius: '999px',
                                  fontSize: '0.72rem',
                                  fontWeight: '700',
                                  background: 'rgba(239, 68, 68, 0.18)',
                                  color: '#ef4444',
                                }}
                              >
                                {ft.error_code || 'PAYMENT_DECLINED'}
                              </span>
                            </td>
                            <td style={{ padding: '10px 8px', fontSize: '0.8rem', opacity: 0.85, maxWidth: '240px' }}>
                              {ft.failure_reason || 'Declined by gateway'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* SEGMENT 6: USER & ROLE CONTROL */}
            {activeSegment === 'users' && (
              <div style={cardStyle}>
                <div style={{ marginBottom: '16px' }}>
                  <input
                    type="text"
                    placeholder="🔍 Search registered users by name or email..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    style={{ ...inputStyle, maxWidth: '380px' }}
                  />
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.25)' }}>
                        <th style={{ padding: '12px 8px' }}>Name</th>
                        <th style={{ padding: '12px 8px' }}>Email</th>
                        <th style={{ padding: '12px 8px' }}>Current Role</th>
                        <th style={{ padding: '12px 8px', textAlign: 'right' }}>Permission Control</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => (
                        <tr key={u.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                          <td style={{ padding: '12px 8px', fontWeight: '600' }}>{u.name}</td>
                          <td style={{ padding: '12px 8px' }}>{u.email}</td>
                          <td style={{ padding: '12px 8px' }}>
                            <span style={{
                              padding: '3px 10px',
                              borderRadius: '999px',
                              fontSize: '0.75rem',
                              fontWeight: '700',
                              background: u.role === 'admin' ? 'rgba(168,85,247,0.2)' : 'rgba(14,165,233,0.18)',
                              color: u.role === 'admin' ? '#c084fc' : '#38bdf8',
                            }}>
                              {(u.role || 'passenger').toUpperCase()}
                            </span>
                          </td>
                          <td style={{ padding: '12px 8px', textAlign: 'right' }}>
                            {u.email !== user?.email && (
                              <button
                                type="button"
                                onClick={() => handleRoleToggle(u)}
                                style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '600' }}
                              >
                                Switch to {u.role === 'admin' ? 'Passenger' : 'Admin'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* MODAL: REJECT REFUND REASON */}
      {rejectModalBooking &&
        createPortal(
          <div
            onClick={() => !rejectSubmitting && setRejectModalBooking(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100006,
            }}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmRejectRefund}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '440px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '1.5px solid #ef4444',
                boxShadow: '0 25px 60px rgba(0, 0, 0, 0.7)',
                color: isLight ? '#0f172a' : '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, color: '#ef4444' }}>✕ Reject Refund Request</h3>
                <button
                  type="button"
                  onClick={() => setRejectModalBooking(null)}
                  style={{ background: 'transparent', border: 'none', color: 'inherit', fontSize: '1.1rem', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: '0 0 12px', fontSize: '0.84rem', opacity: 0.85 }}>
                PNR: <strong>{rejectModalBooking.booking_reference}</strong> • Passenger:{' '}
                <strong>{rejectModalBooking.passenger_name || rejectModalBooking.user?.name || 'Passenger'}</strong>
              </p>

              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '700', marginBottom: '6px' }}>
                Reason for Rejection (shown to passenger)
              </label>
              <textarea
                rows={3}
                placeholder="e.g., Flight is within 2 hours, non-refundable under policy."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                style={{ ...inputStyle, resize: 'vertical', marginBottom: '16px' }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  disabled={rejectSubmitting}
                  onClick={() => setRejectModalBooking(null)}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', cursor: 'pointer', fontWeight: '600' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rejectSubmitting}
                  style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#ef4444', color: '#fff', cursor: rejectSubmitting ? 'wait' : 'pointer', fontWeight: '700' }}
                >
                  {rejectSubmitting ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL: FLIGHT STATUS, DELAY, RESCHEDULE & CANCEL PROTECTION */}
      {statusModalFlight &&
        createPortal(
          <div
            onClick={() => setStatusModalFlight(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100004,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '500px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '1.5px solid #f59e0b',
                color: isLight ? '#0f172a' : '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0 }}>⏱️ Flight Status — {statusModalFlight.flight_number}</h3>
                <button type="button" onClick={() => setStatusModalFlight(null)} style={{ background: 'transparent', border: 'none', color: 'inherit', fontSize: '1.1rem', cursor: 'pointer' }}>✕</button>
              </div>
              <p style={{ fontSize: '0.82rem', opacity: 0.78, marginTop: 0 }}>
                {statusModalFlight.origin} → {statusModalFlight.destination}
              </p>

              <form onSubmit={handleUpdateFlightStatus} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', opacity: 0.8 }}>Update Status</label>
                  <select
                    value={statusForm.status}
                    onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })}
                    style={inputStyle}
                  >
                    <option value="on_time">🟢 On Time</option>
                    <option value="delayed">🟡 Delayed (Keep tickets synced)</option>
                    <option value="rescheduled">🔵 Rescheduled (New Date/Time)</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', opacity: 0.8 }}>Reason / Note (Optional)</label>
                  <input
                    placeholder="e.g., Bad Weather, Technical Maintenance"
                    value={statusForm.delay_reason}
                    onChange={(e) => setStatusForm({ ...statusForm, delay_reason: e.target.value })}
                    style={inputStyle}
                  />
                </div>

                {(statusForm.status === 'delayed' || statusForm.status === 'rescheduled') && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '0.76rem', opacity: 0.8 }}>New Departure Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={statusForm.departure_time}
                        onChange={(e) => setStatusForm({ ...statusForm, departure_time: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.76rem', opacity: 0.8 }}>New Arrival Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={statusForm.arrival_time}
                        onChange={(e) => setStatusForm({ ...statusForm, arrival_time: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setStatusModalFlight(null)}
                    style={{ padding: '9px 14px', borderRadius: '10px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', cursor: 'pointer', fontWeight: '600' }}
                  >
                    Close
                  </button>
                  <button type="submit" disabled={statusSubmitting} style={primaryBtnStyle}>
                    {statusSubmitting ? 'Saving...' : 'Save Status Update'}
                  </button>
                </div>
              </form>

              <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px dashed rgba(239,68,68,0.4)' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#ef4444', marginBottom: '6px' }}>
                  🚨 CANCEL PROTECTION (AUTO-REFUND)
                </div>
                <p style={{ fontSize: '0.78rem', opacity: 0.8, margin: '0 0 10px' }}>
                  Cancels this flight, auto-refunds all active passenger bookings, and restores seat availability.
                </p>
                <button
                  type="button"
                  disabled={statusSubmitting}
                  onClick={() => setCancelFlightConfirm(statusModalFlight)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#ef4444',
                    color: '#fff',
                    fontWeight: '800',
                    cursor: 'pointer',
                    fontSize: '0.84rem',
                  }}
                >
                  {statusSubmitting ? 'Processing...' : 'Cancel Flight & Auto-Refund All'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* IN-APP CONFIRMATION MODAL FOR CANCEL FLIGHT & AUTO-REFUND ALL */}
      {cancelFlightConfirm &&
        createPortal(
          <div
            onClick={() => !statusSubmitting && setCancelFlightConfirm(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.82)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100005,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '440px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '2px solid #ef4444',
                boxShadow: '0 25px 60px rgba(0, 0, 0, 0.75)',
                color: isLight ? '#0f172a' : '#f8fafc',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '2.2rem', marginBottom: '8px' }}>🚨</div>
              <h3 style={{ margin: '0 0 8px', color: '#ef4444' }}>
                Cancel Flight {cancelFlightConfirm.flight_number} & Refund All?
              </h3>
              <p style={{ fontSize: '0.88rem', lineHeight: '1.5', opacity: 0.9, margin: '0 0 18px' }}>
                Are you sure you want to cancel <strong>{cancelFlightConfirm.flight_number}</strong> ({cancelFlightConfirm.origin} &rarr; {cancelFlightConfirm.destination})? This will automatically initiate refunds for all active confirmed bookings and restore their seats.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
                <button
                  type="button"
                  disabled={statusSubmitting}
                  onClick={() => setCancelFlightConfirm(null)}
                  style={{ padding: '9px 16px', borderRadius: '10px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', fontWeight: '700', cursor: 'pointer' }}
                >
                  Keep Flight
                </button>
                <button
                  type="button"
                  disabled={statusSubmitting}
                  onClick={handleCancelFlightAndRefund}
                  style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: '#ef4444', color: '#fff', fontWeight: '800', cursor: 'pointer' }}
                >
                  {statusSubmitting ? 'Cancelling...' : 'Yes, Cancel & Refund All'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL: BOOKING DETAILS & ADMIN E-TICKET PRINT */}
      {selectedBookingDetails && (() => {
        const isRef = ['cancel_requested', 'cancelled'].includes(selectedBookingDetails.status);
        const { fee, refunded, feePercent, refundPercent } = getRefundBreakdown(selectedBookingDetails);
        return createPortal(
          <div
            onClick={() => setSelectedBookingDetails(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100003,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '520px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '1.5px solid #0ea5e9',
                color: isLight ? '#0f172a' : '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(148,163,184,0.25)', paddingBottom: '10px', marginBottom: '14px' }}>
                <h3 style={{ margin: 0 }}>🎫 Booking Details — {selectedBookingDetails.booking_reference}</h3>
                <button type="button" onClick={() => setSelectedBookingDetails(null)} style={{ background: 'transparent', border: 'none', color: 'inherit', fontSize: '1.1rem', cursor: 'pointer' }}>✕</button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '0.86rem', marginBottom: '16px' }}>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>PASSENGER NAME</div><strong>{selectedBookingDetails.passenger_name || selectedBookingDetails.user?.name || 'N/A'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>EMAIL</div><strong>{selectedBookingDetails.passenger_email || selectedBookingDetails.user?.email || 'N/A'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>PASSPORT / NID</div><strong>{selectedBookingDetails.passport_nid || 'N/A'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>CONTACT PHONE</div><strong>{selectedBookingDetails.passenger_phone || 'N/A'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>EMERGENCY CONTACT</div><strong>{selectedBookingDetails.emergency_contact || 'N/A'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>BAGGAGE ALLOWANCE</div><strong>{selectedBookingDetails.baggage_allowance || '20kg Standard'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>FLIGHT & SEATS</div><strong>{selectedBookingDetails.flight?.flight_number || 'N/A'} • {selectedBookingDetails.seat_numbers}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>PAYMENT METHOD</div><strong>{selectedBookingDetails.payment_method || 'Card'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>TRANSACTION ID</div><strong style={{ fontFamily: 'monospace' }}>{selectedBookingDetails.transaction_id || 'TXN-VERIFIED'}</strong></div>
                <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>PROMO / DISCOUNT</div><strong style={{ color: '#10b981' }}>{selectedBookingDetails.promo_code ? `${selectedBookingDetails.promo_code} (-৳${Number(selectedBookingDetails.discount_amount || 0)})` : 'None'}</strong></div>
                {isRef && (
                  <>
                    <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>REFUND REF ID</div><strong style={{ fontFamily: 'monospace', color: '#38bdf8' }}>{selectedBookingDetails.refund_reference || `RFD-${selectedBookingDetails.booking_reference}`}</strong></div>
                    <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>CANCEL REASON</div><strong>{selectedBookingDetails.cancel_reason || 'N/A'}</strong></div>
                    <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>CANCELLATION FEE ({feePercent}%)</div><strong style={{ color: '#f43f5e' }}>- ৳{fee.toLocaleString()}</strong></div>
                    <div><div style={{ opacity: 0.65, fontSize: '0.72rem' }}>NET REFUND ({refundPercent}%)</div><strong style={{ color: '#10b981' }}>৳{refunded.toLocaleString()}</strong></div>
                  </>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px dashed rgba(148,163,184,0.3)', paddingTop: '12px' }}>
                <div>
                  <span style={{ fontSize: '0.76rem', opacity: 0.7 }}>Total Paid: </span>
                  <strong style={{ fontSize: '1.2rem', color: '#10b981' }}>৳{Number(selectedBookingDetails.total_price || 0).toLocaleString()}</strong>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" onClick={() => setSelectedBookingDetails(null)} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', fontWeight: '700', cursor: 'pointer' }}>Close</button>
                  <button type="button" onClick={() => handlePrintAdminReceipt(selectedBookingDetails)} style={primaryBtnStyle}>🖨️ Print E-Ticket</button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* MODAL: READ-ONLY CABIN SEAT MAP PREVIEW */}
      {seatMapFlight &&
        createPortal(
          <div
            onClick={() => setSeatMapFlight(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100003,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '460px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '1.5px solid #10b981',
                color: isLight ? '#0f172a' : '#f8fafc',
                textAlign: 'center',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0 }}>💺 Live Cabin Seat Map — {seatMapFlight.flight_number}</h3>
                <button type="button" onClick={() => setSeatMapFlight(null)} style={{ background: 'transparent', border: 'none', color: 'inherit', fontSize: '1.1rem', cursor: 'pointer' }}>✕</button>
              </div>
              <p style={{ fontSize: '0.82rem', opacity: 0.75, marginTop: 0 }}>
                {seatMapFlight.origin} → {seatMapFlight.destination} ({seatMapFlight.available_seats ?? 0} Available)
              </p>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '14px', fontSize: '0.76rem', marginBottom: '14px' }}>
                <span><span style={{ display: 'inline-block', width: '10px', height: '10px', background: '#059669', borderRadius: '2px', marginRight: '4px' }} />Available</span>
                <span><span style={{ display: 'inline-block', width: '10px', height: '10px', background: '#f59e0b', borderRadius: '2px', marginRight: '4px' }} />Locked</span>
                <span><span style={{ display: 'inline-block', width: '10px', height: '10px', background: '#dc2626', borderRadius: '2px', marginRight: '4px' }} />Booked</span>
              </div>

              {seatMapLoading ? (
                <div style={{ padding: '30px' }}>Loading seat layout...</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '8px', padding: '12px', borderRadius: '12px', background: isLight ? '#f1f5f9' : 'rgba(15,23,42,0.7)' }}>
                  {seatMapData.map((s) => (
                    <div
                      key={s.id}
                      title={`${s.seat_number} (${s.class}) — ${s.status}`}
                      style={{
                        padding: '10px 4px',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        fontWeight: '800',
                        color: '#fff',
                        background: s.status === 'booked' ? '#dc2626' : s.status === 'locked' ? '#f59e0b' : '#059669',
                      }}
                    >
                      {s.seat_number}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* IN-APP CONFIRMATION MODAL FOR FLIGHT DELETION */}
      {deleteConfirmFlight &&
        createPortal(
          <div
            onClick={() => setDeleteConfirmFlight(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100002,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '430px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '2px solid #ef4444',
                boxShadow: '0 25px 60px rgba(0, 0, 0, 0.7)',
                color: isLight ? '#0f172a' : '#f8fafc',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '2.2rem', marginBottom: '8px' }}>🗑️</div>
              <h3 style={{ margin: '0 0 8px', color: '#ef4444' }}>Delete Flight {deleteConfirmFlight.flight_number}?</h3>
              <p style={{ fontSize: '0.9rem', lineHeight: '1.5', opacity: 0.9, margin: '0 0 18px' }}>
                Are you sure you want to permanently remove <strong>{deleteConfirmFlight.flight_number}</strong> ({deleteConfirmFlight.origin} &rarr; {deleteConfirmFlight.destination})? Flights with active bookings are protected—use Status / Cancel & Auto-Refund instead.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmFlight(null)}
                  style={{ padding: '9px 16px', borderRadius: '10px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', fontWeight: '700', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingFlightId === deleteConfirmFlight.id}
                  onClick={executeDeleteFlight}
                  style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: '#ef4444', color: '#fff', fontWeight: '800', cursor: 'pointer' }}
                >
                  {deletingFlightId === deleteConfirmFlight.id ? 'Deleting...' : 'Yes, Delete Flight'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* IN-APP CONFIRMATION MODAL FOR AIRPORT DELETION */}
      {deleteConfirmAirport &&
        createPortal(
          <div
            onClick={() => setDeleteConfirmAirport(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100002,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '420px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '2px solid #ef4444',
                textAlign: 'center',
              }}
            >
              <h3 style={{ margin: '0 0 8px', color: '#ef4444' }}>Delete Airport {deleteConfirmAirport.code}?</h3>
              <p style={{ fontSize: '0.88rem', opacity: 0.85, marginBottom: '18px' }}>
                Are you sure you want to remove <strong>{deleteConfirmAirport.name}</strong> ({deleteConfirmAirport.city})?
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmAirport(null)}
                  style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', fontWeight: '700', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAirport}
                  style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#ef4444', color: '#fff', fontWeight: '700', cursor: 'pointer' }}
                >
                  Yes, Delete
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* LIVE ADMIN POP-UP NOTIFICATION FOR NEW REFUND REQUEST */}
      {liveRefundPopup && (() => {
        const { paid, fee, refunded, feePercent, refundPercent } = getRefundBreakdown(liveRefundPopup);
        return createPortal(
          <div
            onClick={() => setLiveRefundPopup(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100001,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '460px',
                background: isLight ? '#ffffff' : '#0b192c',
                border: '2px solid #f59e0b',
                boxShadow: '0 25px 60px rgba(0, 0, 0, 0.7)',
                color: isLight ? '#0f172a' : '#f8fafc',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '2.4rem', marginBottom: '8px' }}>🔔</div>
              <h3 style={{ margin: '0 0 8px', color: '#f59e0b' }}>New Cancellation & Refund Request!</h3>
              <p style={{ fontSize: '0.9rem', lineHeight: '1.5', opacity: 0.9, margin: '0 0 18px' }}>
                Passenger <strong>{liveRefundPopup.user?.name || liveRefundPopup.passenger_name}</strong> has requested a refund for <strong>PNR {liveRefundPopup.booking_reference}</strong> (Seats: <strong>{liveRefundPopup.seat_numbers}</strong>).
                <br />
                Paid: <strong>৳{paid.toLocaleString()}</strong> • Fee ({feePercent}%): <strong style={{ color: '#f43f5e' }}>৳{fee.toLocaleString()}</strong> • Refund ({refundPercent}%): <strong style={{ color: '#10b981' }}>৳{refunded.toLocaleString()}</strong>
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setLiveRefundPopup(null);
                    setActiveSegment('revenue');
                  }}
                  style={{ padding: '10px 16px', borderRadius: '10px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', fontWeight: '700', cursor: 'pointer' }}
                >
                  Open Queue
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = liveRefundPopup;
                    setLiveRefundPopup(null);
                    handleApproveRefund(target);
                  }}
                  style={{ padding: '10px 18px', borderRadius: '10px', border: 'none', background: '#10b981', color: '#fff', fontWeight: '800', cursor: 'pointer' }}
                >
                  ✓ Approve & Restore Seats
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* MODAL FOR ADD / EDIT FLIGHT WITH CLASS-WISE PRICING */}
      {flightModalOpen &&
        createPortal(
          <div
            onClick={() => setFlightModalOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(4, 12, 24, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 99999,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                ...cardStyle,
                width: '100%',
                maxWidth: '520px',
                maxHeight: '90vh',
                overflowY: 'auto',
                background: isLight ? '#ffffff' : '#0b192c',
                border: isLight ? '1px solid #cbd5e1' : '1px solid #38bdf8',
                boxShadow: '0 25px 60px rgba(0, 0, 0, 0.65)',
                color: isLight ? '#0f172a' : '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0 }}>{editingFlightId ? '✏️ Edit Flight & Class Fares' : '✈️ Schedule Flight & Class Fares'}</h3>
                <button
                  type="button"
                  onClick={() => setFlightModalOpen(false)}
                  style={{ background: 'transparent', border: 'none', color: 'inherit', fontSize: '1.1rem', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              {toast.type === 'error' && toast.text && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '10px',
                    marginBottom: '14px',
                    background: isLight ? '#fee2e2' : 'rgba(239, 68, 68, 0.22)',
                    border: '1px solid #ef4444',
                    color: isLight ? '#991b1b' : '#fecaca',
                    fontSize: '0.84rem',
                    fontWeight: '600',
                    lineHeight: '1.4',
                  }}
                >
                  ⚠️ {toast.text}
                </div>
              )}

              <form onSubmit={handleSaveFlight} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '0.78rem', opacity: 0.75 }}>Flight Number</label>
                    <input
                      required
                      placeholder="e.g., SP-405"
                      value={flightForm.flight_number}
                      onChange={(e) => setFlightForm({ ...flightForm, flight_number: e.target.value.toUpperCase() })}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', opacity: 0.75 }}>Airline Name</label>
                    <input
                      required
                      placeholder="e.g., SkyPulse Airways"
                      value={flightForm.airline}
                      onChange={(e) => setFlightForm({ ...flightForm, airline: e.target.value })}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '0.78rem', opacity: 0.75 }}>Origin Airport / City</label>
                    <input
                      list="airport-locations"
                      required
                      placeholder="e.g., Dhaka (DAC)"
                      value={flightForm.origin}
                      onChange={(e) => setFlightForm({ ...flightForm, origin: e.target.value })}
                      style={inputStyle}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.78rem', opacity: 0.75 }}>Destination Airport / City</label>
                    <input
                      list="airport-locations"
                      required
                      placeholder="e.g., Dubai (DXB)"
                      value={flightForm.destination}
                      onChange={(e) => setFlightForm({ ...flightForm, destination: e.target.value })}
                      style={inputStyle}
                    />
                  </div>
                  <datalist id="airport-locations">
                    {availableLocations.map((loc, idx) => (
                      <option key={idx} value={loc} />
                    ))}
                  </datalist>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '0.78rem', opacity: 0.75 }}>Departure Time</label>
                    <input
                      type="datetime-local"
                      required
                      value={flightForm.departure_time}
                      onChange={(e) => setFlightForm({ ...flightForm, departure_time: e.target.value })}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', opacity: 0.75 }}>Arrival Time</label>
                    <input
                      type="datetime-local"
                      required
                      value={flightForm.arrival_time}
                      onChange={(e) => setFlightForm({ ...flightForm, arrival_time: e.target.value })}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={{ padding: '12px', borderRadius: '10px', background: isLight ? 'rgba(2,132,199,0.06)' : 'rgba(151,254,237,0.06)', border: isLight ? '1px solid rgba(2,132,199,0.18)' : '1px solid rgba(151,254,237,0.18)' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: '700', marginBottom: '8px', color: isLight ? '#0284c7' : '#97feed' }}>
                    💺 CLASS-WISE TICKET PRICING (BDT)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={{ fontSize: '0.74rem', opacity: 0.8 }}>Economy</label>
                      <input
                        type="number"
                        required
                        min={500}
                        placeholder="Base Fare"
                        value={flightForm.price}
                        onChange={(e) => handleEcoPriceChange(e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.74rem', opacity: 0.8 }}>Business</label>
                      <input
                        type="number"
                        required
                        placeholder="Business Fare"
                        value={flightForm.business_price}
                        onChange={(e) => setFlightForm({ ...flightForm, business_price: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.74rem', opacity: 0.8 }}>First Class</label>
                      <input
                        type="number"
                        required
                        placeholder="First Class"
                        value={flightForm.first_class_price}
                        onChange={(e) => setFlightForm({ ...flightForm, first_class_price: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setFlightModalOpen(false)}
                    style={{ padding: '10px 16px', borderRadius: '10px', border: '1px solid rgba(148,163,184,0.35)', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button type="submit" style={primaryBtnStyle}>
                    {editingFlightId ? 'Update Flight' : 'Publish Schedule'}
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