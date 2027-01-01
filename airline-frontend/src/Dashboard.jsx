import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import api from './api';
import AccountDrawer from './AccountDrawer';

const AIRPORTS = [
  "Dhaka (DAC)",
  "Cox's Bazar (CXB)",
  "Sylhet (ZYL)",
  "Chattogram (CGP)",
  "Jashore (JSR)",
  "Saidpur (SPD)",
  "Rajshahi (RJH)",
  "Barishal (BZL)",
  "Dubai (DXB)",
  "Singapore (SIN)",
  "Kuala Lumpur (KUL)",
  "London (LHR)",
  "Doha (DOH)",
  "Bangkok (BKK)",
  "Kolkata (CCU)",
  "Riyadh (RUH)",
  "Jeddah (JED)",
  "Toronto (YYZ)",
  "New York (JFK)",
  "Tokyo (HND)"
];

const CURRENCIES = {
  BDT: { symbol: '৳', rate: 1, label: 'BDT (৳)' },
  USD: { symbol: '$', rate: 0.0084, label: 'USD ($)' },
  EUR: { symbol: '€', rate: 0.0078, label: 'EUR (€)' },
  GBP: { symbol: '£', rate: 0.0066, label: 'GBP (£)' },
  AED: { symbol: 'AED ', rate: 0.031, label: 'AED' },
  SAR: { symbol: 'SAR ', rate: 0.0315, label: 'SAR' },
};

const BAGGAGE_OPTIONS = [
  { id: '20kg Standard', label: '20kg Standard (Included)', fee: 0 },
  { id: '30kg Extra (+10kg)', label: '30kg Extra (+10kg)', fee: 1500 },
  { id: '40kg Heavy (+20kg)', label: '40kg Heavy (+20kg)', fee: 2800 },
];

const CANCEL_REASONS = [
  'Change of travel plan',
  'Flight delayed or rescheduled',
  'Medical / Personal emergency',
  'Booked by mistake',
  'Other',
];

const WALLET_THEMES = {
  bKash: { label: 'bKash', gradient: 'linear-gradient(135deg, #be185d 0%, #e11d48 100%)', color: '#fce7f3', tag: 'Instant MFS' },
  Nagad: { label: 'Nagad', gradient: 'linear-gradient(135deg, #c2410c 0%, #f97316 100%)', color: '#ffedd5', tag: 'Instant MFS' },
  Rocket: { label: 'Rocket', gradient: 'linear-gradient(135deg, #6b21a8 0%, #9333ea 100%)', color: '#f3e8ff', tag: 'DBBL Mobile' },
  Upay: { label: 'Upay', gradient: 'linear-gradient(135deg, #0369a1 0%, #0284c7 100%)', color: '#e0f2fe', tag: 'UCB Fintech' },
};

const BANK_LIST = [
  'BRAC Bank PLC',
  'The City Bank PLC',
  'Dutch-Bangla Bank PLC',
  'Eastern Bank PLC (EBL)',
  'Islami Bank Bangladesh PLC',
  'Sonali Bank PLC',
];

function detectCardBrand(cardNumber) {
  const digits = (cardNumber || '').replace(/\D/g, '');
  if (/^4/.test(digits)) {
    return { name: 'VISA', gradient: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 55%, #0ea5e9 100%)', badgeColor: '#93c5fd' };
  }
  if (/^(5[1-5]|2[2-7])/.test(digits)) {
    return { name: 'Mastercard', gradient: 'linear-gradient(135deg, #7c2d12 0%, #dc2626 55%, #f59e0b 100%)', badgeColor: '#fde68a' };
  }
  if (/^3[47]/.test(digits)) {
    return { name: 'AMEX', gradient: 'linear-gradient(135deg, #064e3b 0%, #059669 60%, #10b981 100%)', badgeColor: '#a7f3d0' };
  }
  return { name: 'CARD', gradient: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%)', badgeColor: '#cbd5e1' };
}

function getFlightStatusMeta(status) {
  switch ((status || '').toLowerCase()) {
    case 'delayed':
      return { label: 'DELAYED', icon: '🟡', bg: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b', border: '1px solid #f59e0b' };
    case 'rescheduled':
      return { label: 'RESCHEDULED', icon: '🔵', bg: 'rgba(14, 165, 233, 0.2)', color: '#0ea5e9', border: '1px solid #0ea5e9' };
    case 'cancelled':
      return { label: 'CANCELLED', icon: '🔴', bg: 'rgba(239, 68, 68, 0.2)', color: '#ef4444', border: '1px solid #ef4444' };
    default:
      return { label: 'ON TIME', icon: '🟢', bg: 'rgba(16, 185, 129, 0.16)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.45)' };
  }
}

function calculateRefundEstimate(booking) {
  const paid = Number(booking?.total_price || 0);
  const flightStatus = (booking?.flight?.status || 'on_time').toLowerCase();

  if (['delayed', 'rescheduled', 'cancelled'].includes(flightStatus)) {
    return {
      paid,
      feePercent: 0,
      feeAmount: 0,
      refundAmount: paid,
      policyNote: 'Full refund (0% fee) due to airline schedule disruption.',
    };
  }

  let hoursLeft = 72;
  if (booking?.flight?.departure_time) {
    const dep = new Date(booking.flight.departure_time.replace(' ', 'T'));
    hoursLeft = (dep.getTime() - Date.now()) / (1000 * 60 * 60);
  }

  if (hoursLeft >= 48) {
    const fee = Math.round(paid * 0.1);
    return { paid, feePercent: 10, feeAmount: fee, refundAmount: paid - fee, policyNote: '48h+ before departure (10% cancellation fee).' };
  }
  if (hoursLeft >= 24) {
    const fee = Math.round(paid * 0.25);
    return { paid, feePercent: 25, feeAmount: fee, refundAmount: paid - fee, policyNote: '24–48h before departure (25% cancellation fee).' };
  }
  const fee = Math.round(paid * 0.5);
  return { paid, feePercent: 50, feeAmount: fee, refundAmount: paid - fee, policyNote: 'Less than 24h before departure (50% cancellation fee).' };
}

function getActualRefundBreakdown(booking) {
  const paid = Number(booking?.total_price || 0);
  const fee = Number(booking?.cancellation_fee || 0);
  const refundedRaw = Number(booking?.refunded_amount || 0);
  const refunded = refundedRaw > 0 || fee > 0 ? refundedRaw : paid;
  return { paid, fee, refunded };
}

function isBookingAlertActive(booking) {
  if (!booking || booking.status === 'cancelled') return false;
  const st = (booking.flight?.status || '').toLowerCase();
  if (!['delayed', 'rescheduled', 'cancelled'].includes(st)) return false;

  if (booking.flight?.departure_time) {
    const depTime = new Date(booking.flight.departure_time.replace(' ', 'T'));
    if (depTime < new Date()) return false;
  }
  return true;
}

export default function Dashboard({ user, onUserUpdate, theme = 'dark', onLogout }) {
  const [activeTab, setActiveTab] = useState('search');
  const [currency, setCurrency] = useState('BDT');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [dynamicAirports, setDynamicAirports] = useState(AIRPORTS);

  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [date, setDate] = useState('');
  const [routeType, setRouteType] = useState('all');
  const [scheduleFilter, setScheduleFilter] = useState('upcoming');
  const [flights, setFlights] = useState([]);
  const [loading, setLoading] = useState(false);

  const [selectedFlight, setSelectedFlight] = useState(null);
  const [checkoutStep, setCheckoutStep] = useState('seats');
  const [seats, setSeats] = useState([]);
  const [selectedSeatIds, setSelectedSeatIds] = useState([]);
  const [seatLoading, setSeatLoading] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [paymentStatusText, setPaymentStatusText] = useState('');
  const [passengerName, setPassengerName] = useState(user?.name || '');
  const [passengerEmail, setPassengerEmail] = useState(user?.email || '');
  const [passportNid, setPassportNid] = useState('');
  const [passengerPhone, setPassengerPhone] = useState(user?.phone || '');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [seatError, setSeatError] = useState('');

  const [selectedBaggage, setSelectedBaggage] = useState(BAGGAGE_OPTIONS[0]);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoMessage, setPromoMessage] = useState('');

  const [activePromos, setActivePromos] = useState([]);
  const [promoNotifOpen, setPromoNotifOpen] = useState(false);
  const [newPromoPopup, setNewPromoPopup] = useState(null);
  const [copiedCode, setCopiedCode] = useState('');
  const [usedPromoCodes, setUsedPromoCodes] = useState([]);

  const [flightAlertPopup, setFlightAlertPopup] = useState(null);
  const [flightAlertMenuOpen, setFlightAlertMenuOpen] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState('Card');
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState(user?.name || '');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [mobileWallet, setMobileWallet] = useState('bKash');
  const [mobileNumber, setMobileNumber] = useState(user?.phone || '');
  const [mobilePin, setMobilePin] = useState('');
  const [bankName, setBankName] = useState('BRAC Bank PLC');
  const [bankAccount, setBankAccount] = useState('');

  const [myBookings, setMyBookings] = useState([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [cancelConfirmBooking, setCancelConfirmBooking] = useState(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [statusPopup, setStatusPopup] = useState(null);
  const prevStatusMapRef = useRef({});

  const isLight = theme === 'light';

  const palette = {
    textPrimary: isLight ? '#0f172a' : '#f8fafc',
    textSecondary: isLight ? '#334155' : '#cbd5e1',
    headingAccent: isLight ? '#0c4a6e' : '#5eead4',
    priceAccent: isLight ? '#0369a1' : '#38bdf8',
    cardBg: isLight ? '#f8fafc' : '#0f172a',
    cardBorder: isLight ? '1.5px solid #94a3b8' : '1px solid #334155',
    subPanelBg: isLight ? '#e2e8f0' : '#1e293b',
    subPanelBorder: isLight ? '1px solid #94a3b8' : '1px solid #334155',
    modalBg: isLight ? '#f8fafc' : '#0b1324',
  };

  const formatPrice = (bdtAmount) => {
    const selected = CURRENCIES[currency] || CURRENCIES.BDT;
    const converted = Number(bdtAmount) * selected.rate;
    return `${selected.symbol}${converted.toLocaleString(undefined, {
      minimumFractionDigits: currency === 'BDT' ? 0 : 2,
      maximumFractionDigits: currency === 'BDT' ? 0 : 2,
    })}`;
  };

  const getEconomyPrice = (flight) =>
    Number(flight?.pricing?.dynamic_price ?? flight?.price ?? 0);

  // Sync Admin's custom business_price / first_class_price with 1.6x / 2.4x fallback
  const getSeatPrice = (flight, seatClass) => {
    const base = getEconomyPrice(flight);
    const normalized = (seatClass || '').toLowerCase();
    if (normalized === 'first' || normalized === 'first class') {
      return Number(flight?.first_class_price) > 0
        ? Number(flight.first_class_price)
        : Math.round(base * 2.4);
    }
    if (normalized === 'business') {
      return Number(flight?.business_price) > 0
        ? Number(flight.business_price)
        : Math.round(base * 1.6);
    }
    return base;
  };

  const getFlightAlertKey = (booking) => {
    const f = booking.flight || {};
    return `${booking.id}_${f.status || 'on_time'}_${f.departure_time || ''}_${f.delay_reason || ''}`;
  };

  const dismissFlightAlertPopup = (booking) => {
    if (booking && user?.id) {
      const storageKey = `seen_flight_alerts_user_${user.id}`;
      const seenKeys = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const alertKey = getFlightAlertKey(booking);
      if (!seenKeys.includes(alertKey)) {
        localStorage.setItem(storageKey, JSON.stringify([...seenKeys, alertKey]));
      }
    }
    setFlightAlertPopup(null);
  };

  const fetchActivePromos = async () => {
    try {
      const res = await api.get('/promos/active');
      if (res.data?.status && Array.isArray(res.data.promos)) {
        const list = res.data.promos;
        setActivePromos(list);

        const storageKey = user?.id ? `used_promos_user_${user.id}` : 'used_promos_guest';
        const localUsedPromos = JSON.parse(localStorage.getItem(storageKey) || '[]');
        const seenIds = JSON.parse(localStorage.getItem('seen_promo_ids') || '[]');

        const latestUnseen = list.find(
          (p) => !seenIds.includes(p.id) && !localUsedPromos.includes((p.code || '').toUpperCase())
        );
        if (latestUnseen) {
          setNewPromoPopup(latestUnseen);
        }
      }
    } catch (err) {}
  };

  useEffect(() => {
    fetchActivePromos();
    const promoInterval = setInterval(fetchActivePromos, 30000);
    return () => clearInterval(promoInterval);
  }, [user?.id]);

  const handleDismissPromoPopup = (promoId) => {
    const seenIds = JSON.parse(localStorage.getItem('seen_promo_ids') || '[]');
    if (!seenIds.includes(promoId)) {
      localStorage.setItem('seen_promo_ids', JSON.stringify([...seenIds, promoId]));
    }
    setNewPromoPopup(null);
  };

  useEffect(() => {
    if (!newPromoPopup) return;
    const timer = setTimeout(() => {
      handleDismissPromoPopup(newPromoPopup.id);
    }, 10000);
    return () => clearTimeout(timer);
  }, [newPromoPopup]);

  const handleCopyPromo = (code, promoIdToDismiss = null) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setPromoInput(code);
    if (promoIdToDismiss) {
      handleDismissPromoPopup(promoIdToDismiss);
    }
    setTimeout(() => setCopiedCode(''), 2000);
  };

  const fetchAirports = async () => {
    try {
      const res = await api.get('/airports');
      if (res.data?.status && Array.isArray(res.data.airports)) {
        const formatted = res.data.airports.map((a) => `${a.city} (${a.code})`);
        setDynamicAirports(Array.from(new Set([...AIRPORTS, ...formatted])));
      }
    } catch (error) {
      console.error('Error fetching dynamic airports:', error);
    }
  };

  const fetchFlights = async (searchParams = {}, showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const response = await api.get('/flights/search', { params: searchParams });
      if (response.data.status) {
        setFlights(response.data.flights);
      }
    } catch (error) {
      console.error('Error fetching flights:', error);
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useEffect(() => {
    fetchAirports();
    const timer = setTimeout(() => {
      fetchFlights({ origin, destination, date }, true);
    }, 400);

    const flightPoll = setInterval(() => {
      fetchFlights({ origin, destination, date }, false);
      fetchAirports();
    }, 8000);

    return () => {
      clearTimeout(timer);
      clearInterval(flightPoll);
    };
  }, [origin, destination, date]);

  useEffect(() => {
    if (!user?.id) return;
    fetchUserBookings(true);

    const interval = setInterval(() => {
      fetchUserBookings(false);
    }, 8000);

    return () => clearInterval(interval);
  }, [user?.id]);

  const fetchUserBookings = async (showLoader = true) => {
    if (!user?.id) return;
    if (showLoader) setBookingsLoading(true);
    try {
      const res = await api.get(`/users/${user.id}/bookings`);
      if (res.data.status) {
        const list = res.data.bookings || [];

        list.forEach((b) => {
          const prevStatus = prevStatusMapRef.current[b.id];
          if (prevStatus === 'cancel_requested' && b.status === 'cancelled') {
            const { fee, refunded } = getActualRefundBreakdown(b);
            const refundRef = b.refund_reference || `RFD-${b.booking_reference}`;
            const method = b.payment_method || 'original payment method';
            setStatusPopup({
              type: 'refunded',
              title: 'Refund Approved & Processed!',
              message: `Your cancellation for PNR ${b.booking_reference} has been approved.\nRefund Ref: ${refundRef}\nCancellation Fee: ${formatPrice(fee)}\nNet Refunded: ${formatPrice(refunded)}\nWill be returned to ${method} (typically within 3–5 business days for cards, instant for MFS).`,
            });
            fetchFlights({ origin, destination, date }, false);
          } else if (prevStatus === 'cancel_requested' && b.status === 'confirmed') {
            const reasonText = b.reject_reason ? `\nReason: ${b.reject_reason}` : '';
            setStatusPopup({
              type: 'rejected',
              title: 'Cancellation Request Declined',
              message: `Admin has declined the cancellation request for PNR ${b.booking_reference}.${reasonText}\nYour ticket remains active and confirmed.`,
            });
          }
          prevStatusMapRef.current[b.id] = b.status;
        });

        const alertStorageKey = `seen_flight_alerts_user_${user.id}`;
        const seenAlertKeys = JSON.parse(localStorage.getItem(alertStorageKey) || '[]');
        const affectedBooking = list.find(
          (b) => isBookingAlertActive(b) && !seenAlertKeys.includes(getFlightAlertKey(b))
        );

        if (affectedBooking) {
          setFlightAlertPopup(affectedBooking);
        }

        const usedCodes = list
          .filter((b) => b.status !== 'cancelled' && b.promo_code)
          .map((b) => b.promo_code.toUpperCase());

        const storageKey = `used_promos_user_${user.id}`;
        const localUsed = JSON.parse(localStorage.getItem(storageKey) || '[]');
        const mergedUsed = Array.from(new Set([...usedCodes, ...localUsed]));
        setUsedPromoCodes(mergedUsed);

        setMyBookings(list);
      }
    } catch (err) {
      console.error('Failed to load bookings:', err);
    } finally {
      if (showLoader) setBookingsLoading(false);
    }
  };

  const handleDownloadReceipt = (booking) => {
    const printWindow = window.open('', '_blank', 'width=850,height=920');
    if (!printWindow) {
      alert('Please allow pop-ups in your browser to view and download the E-Ticket & Payment Receipt.');
      return;
    }

    const isCancelled = booking.status === 'cancelled';
    const isHolding = booking.status === 'cancel_requested';
    const issuedDate = booking.created_at
      ? new Date(booking.created_at).toLocaleString()
      : new Date().toLocaleString();

    const { paid, fee, refunded } = getActualRefundBreakdown(booking);
    const paidAmount = formatPrice(paid);
    const feeAmount = formatPrice(fee);
    const refundedAmount = formatPrice(refunded);
    const refundRef = booking.refund_reference || `RFD-${booking.booking_reference}`;

    const flightStatus = (booking.flight?.status || 'on_time').toLowerCase();
    const isReschedOrDelayed = ['delayed', 'rescheduled'].includes(flightStatus);

    const qrPayload = encodeURIComponent(
      `SKYPULSE|PNR:${booking.booking_reference}|FLIGHT:${booking.flight?.flight_number}|SEATS:${booking.seat_numbers}|STATUS:${booking.status.toUpperCase()}|DEP:${booking.flight?.departure_time}`
    );
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${qrPayload}`;

    const receiptHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>E-Ticket & Payment Receipt - ${booking.booking_reference}</title>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; background: #e2e8f0; color: #0f172a; margin: 0; padding: 28px; }
          .ticket-container { max-width: 760px; margin: 0 auto; background: #ffffff; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.15); border: 1px solid #94a3b8; }
          .header { background: #0f172a; color: #ffffff; padding: 24px 32px; display: flex; justify-content: space-between; align-items: center; }
          .brand { font-size: 22px; font-weight: 800; color: #5eead4; }
          .sub-brand { font-size: 12px; color: #cbd5e1; margin-top: 3px; }
          .pnr-box { text-align: right; }
          .pnr-label { font-size: 11px; text-transform: uppercase; color: #94a3b8; }
          .pnr-code { font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: 1.5px; }
          .status-banner { padding: 10px 32px; font-size: 13px; font-weight: 700; display: flex; justify-content: space-between; background: ${isCancelled ? '#fee2e2' : isHolding ? '#fef3c7' : isReschedOrDelayed ? '#e0f2fe' : '#dcfce7'}; color: ${isCancelled ? '#991b1b' : isHolding ? '#92400e' : isReschedOrDelayed ? '#075985' : '#166534'}; border-bottom: 1px solid #cbd5e1; }
          .section { padding: 22px 32px; border-bottom: 1px dashed #94a3b8; }
          .section:last-child { border-bottom: none; }
          .section-title { font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: #475569; font-weight: 700; margin-bottom: 12px; }
          .route-row { display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; padding: 16px 20px; border-radius: 10px; border: 1px solid #cbd5e1; }
          .city { font-size: 19px; font-weight: 800; color: #0f172a; }
          .flight-meta { text-align: center; font-size: 13px; color: #0369a1; font-weight: 700; }
          .notice-box { margin-top: 10px; padding: 8px 12px; border-radius: 8px; background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; font-size: 12px; font-weight: 700; }
          .grid-qr { display: grid; grid-template-columns: 1fr auto; gap: 20px; align-items: center; }
          .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
          .info-item label { display: block; font-size: 11px; color: #475569; text-transform: uppercase; margin-bottom: 2px; }
          .info-item span { font-size: 14px; font-weight: 700; color: #0f172a; }
          .receipt-table { width: 100%; border-collapse: collapse; margin-top: 6px; }
          .receipt-table td { padding: 8px 0; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
          .receipt-table tr:last-child td { border-bottom: none; font-size: 17px; font-weight: 800; color: #0f172a; padding-top: 12px; }
          .footer { background: #f1f5f9; padding: 16px 32px; text-align: center; font-size: 12px; color: #475569; border-top: 1px solid #cbd5e1; }
          .actions { text-align: center; margin-bottom: 18px; }
          .print-btn { background: #0369a1; color: #fff; border: none; padding: 11px 26px; border-radius: 8px; font-size: 14px; font-weight: bold; cursor: pointer; }
          @media print { .actions { display: none; } body { background: #fff; padding: 0; } .ticket-container { box-shadow: none; border: 1px solid #ccc; } }
        </style>
      </head>
      <body>
        <div class="actions">
          <button class="print-btn" onclick="window.print()">🖨️ Print / Save as PDF</button>
        </div>

        <div class="ticket-container">
          <div class="header">
            <div>
              <div class="brand">✈️ SKYPULSE AIRLINES</div>
              <div class="sub-brand">Official Electronic Boarding Pass & Payment Receipt</div>
            </div>
            <div class="pnr-box">
              <div class="pnr-label">Booking Reference (PNR)</div>
              <div class="pnr-code">${booking.booking_reference}</div>
            </div>
          </div>

          <div class="status-banner">
            <span>TICKET STATUS: ${isHolding ? 'REFUND PENDING (HOLDING)' : booking.status.toUpperCase()}</span>
            <span>FLIGHT STATUS: ${flightStatus.toUpperCase()}</span>
          </div>

          <div class="section">
            <div class="section-title">Flight Itinerary</div>
            <div class="route-row">
              <div>
                <div style="font-size:11px; color:#475569;">ORIGIN</div>
                <div class="city">${booking.flight?.origin || 'N/A'}</div>
                ${isReschedOrDelayed && booking.flight?.original_departure_time ? `<div style="font-size:11px; color:#64748b; text-decoration:line-through;">Prev: ${booking.flight.original_departure_time}</div>` : ''}
                <div style="font-size:13px; margin-top:4px;">Dep: <strong>${booking.flight?.departure_time || ''}</strong></div>
              </div>
              <div class="flight-meta">
                <div>${booking.flight?.airline || ''}</div>
                <div style="font-size:18px; margin:4px 0;">✈ ───────── ✈</div>
                <div>Flight: ${booking.flight?.flight_number || ''}</div>
              </div>
              <div style="text-align:right;">
                <div style="font-size:11px; color:#475569;">DESTINATION</div>
                <div class="city">${booking.flight?.destination || 'N/A'}</div>
                <div style="font-size:13px; margin-top:4px;">Arr: <strong>${booking.flight?.arrival_time || ''}</strong></div>
              </div>
            </div>
            ${isReschedOrDelayed && booking.flight?.delay_reason ? `<div class="notice-box">⚠️ Schedule Update Notice: ${booking.flight.delay_reason}</div>` : ''}
          </div>

          <div class="section">
            <div class="section-title">Passenger, Cabin & Gate Verification</div>
            <div class="grid-qr">
              <div class="grid-2">
                <div class="info-item">
                  <label>Passenger Name</label>
                  <span>${booking.passenger_name}</span>
                </div>
                <div class="info-item">
                  <label>Assigned Seat(s)</label>
                  <span style="color:#0369a1; font-weight:800;">${booking.seat_numbers}</span>
                </div>
                <div class="info-item">
                  <label>Passport / NID</label>
                  <span>${booking.passport_nid || 'Verified at Check-in'}</span>
                </div>
                <div class="info-item">
                  <label>Contact Phone</label>
                  <span>${booking.passenger_phone || 'N/A'}</span>
                </div>
                <div class="info-item">
                  <label>Baggage Allowance</label>
                  <span>${booking.baggage_allowance || '20kg Standard'}</span>
                </div>
                <div class="info-item">
                  <label>Issued Date</label>
                  <span>${issuedDate}</span>
                </div>
              </div>
              <div style="text-align:center; border:1px solid #cbd5e1; padding:8px; border-radius:8px;">
                <img src="${qrUrl}" alt="Boarding QR" width="105" height="105" />
                <div style="font-size:10px; color:#475569; margin-top:3px;">SCAN AT GATE</div>
              </div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">Payment Slip & Transaction Summary</div>
            <table class="receipt-table">
              <tr>
                <td>Transaction ID</td>
                <td style="text-align:right; font-family:monospace; font-weight:700;">${booking.transaction_id || 'TXN-VERIFIED'}</td>
              </tr>
              <tr>
                <td>Payment Method</td>
                <td style="text-align:right; font-weight:600;">${booking.payment_method || 'Card'}</td>
              </tr>
              ${Number(booking.discount_amount) > 0 ? `
              <tr>
                <td>Promo Discount (${booking.promo_code})</td>
                <td style="text-align:right; color:#059669; font-weight:700;">- ${formatPrice(booking.discount_amount)}</td>
              </tr>` : ''}
              ${isCancelled || isHolding ? `
              <tr>
                <td>Original Paid Amount</td>
                <td style="text-align:right; font-weight:700;">${paidAmount}</td>
              </tr>
              <tr>
                <td>Refund Reference ID</td>
                <td style="text-align:right; font-family:monospace; font-weight:700; color:#0369a1;">${refundRef}</td>
              </tr>
              ${booking.cancel_reason ? `
              <tr>
                <td>Cancellation Reason</td>
                <td style="text-align:right; font-weight:600;">${booking.cancel_reason}</td>
              </tr>` : ''}
              <tr>
                <td>Cancellation Fee Deducted</td>
                <td style="text-align:right; color:${fee > 0 ? '#dc2626' : '#059669'}; font-weight:700;">${fee > 0 ? `- ${feeAmount}` : '৳0 (Waived)'}</td>
              </tr>
              <tr>
                <td>${isCancelled ? 'Total Refunded Amount' : 'Estimated Net Refund'}</td>
                <td style="text-align:right; color:#059669;">${refundedAmount}</td>
              </tr>` : `
              <tr>
                <td>Total Amount Paid</td>
                <td style="text-align:right; color:#059669;">${paidAmount}</td>
              </tr>`}
            </table>
          </div>

          <div class="footer">
            ${isCancelled
              ? `This ticket has been cancelled and refunded under reference <strong>${refundRef}</strong>. Card refunds typically take 3–5 business days; MFS refunds are usually instant.`
              : `Present this E-Ticket & QR Code with your Passport / NID (${booking.passport_nid || 'Photo ID'}) at check-in at least 2 hours prior to departure.`}
          </div>
        </div>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(receiptHTML);
    printWindow.document.close();
  };

  const openSeatModal = async (flight) => {
    setSelectedFlight(flight);
    setCheckoutStep('seats');
    setSelectedSeatIds([]);
    setSeatError('');
    setPaymentStatusText('');
    setSelectedBaggage(BAGGAGE_OPTIONS[0]);
    setAppliedPromo(null);
    setPromoMessage('');
    setPassengerName(user?.name || '');
    setPassengerEmail(user?.email || '');
    setPassportNid('');
    setPassengerPhone(user?.phone || '');
    setEmergencyContact('');
    setCardHolder(user?.name || '');
    setMobileNumber(user?.phone || '');
    setCardNumber('');
    setCardExpiry('');
    setCardCvv('');
    setMobilePin('');
    setBankAccount('');
    setSeatLoading(true);

    try {
      const res = await api.get(`/flights/${flight.id}/seats`);
      if (res.data.status) {
        setSeats(res.data.seats);
        if (res.data.flight) {
          setSelectedFlight(res.data.flight);
        }
      } else {
        setSeatError(res.data.message || 'Could not load seats.');
      }
    } catch (err) {
      setSeatError(err.response?.data?.message || 'Unable to load seat map.');
    } finally {
      setSeatLoading(false);
    }
  };

  const closeSeatModal = async () => {
    for (const seatId of selectedSeatIds) {
      try {
        await api.post(`/seats/${seatId}/lock`, { action: 'unlock' });
      } catch (e) {}
    }
    setSelectedFlight(null);
    setCheckoutStep('seats');
    setSeats([]);
    setSelectedSeatIds([]);
    setSeatError('');
    setPaymentStatusText('');
  };

  const handleSeatClick = async (seat) => {
    setSeatError('');
    const isAlreadySelected = selectedSeatIds.includes(seat.id);

    if (seat.status === 'booked') return;
    if (seat.status === 'locked' && !isAlreadySelected) {
      setSeatError(`Seat ${seat.seat_number} is currently locked by another passenger.`);
      return;
    }

    const action = isAlreadySelected ? 'unlock' : 'lock';

    try {
      const res = await api.post(`/seats/${seat.id}/lock`, { action });
      if (res.data.status) {
        const updatedSeat = res.data.seat;
        setSeats((prev) => prev.map((s) => (s.id === seat.id ? updatedSeat : s)));

        if (action === 'lock') {
          setSelectedSeatIds((prev) => [...prev, seat.id]);
        } else {
          setSelectedSeatIds((prev) => prev.filter((id) => id !== seat.id));
        }
      }
    } catch (err) {
      setSeatError(err.response?.data?.message || 'Could not update seat lock.');
    }
  };

  const calculateSeatSubtotal = () => {
    if (!selectedFlight) return 0;
    return selectedSeatIds.reduce((sum, id) => {
      const seat = seats.find((s) => s.id === id);
      if (!seat) return sum;
      return sum + getSeatPrice(selectedFlight, seat.class);
    }, 0);
  };

  const calculateSubTotalWithBaggage = () => {
    return calculateSeatSubtotal() + Number(selectedBaggage?.fee || 0);
  };

  const calculateDiscount = () => {
    if (!appliedPromo) return 0;
    return Number(appliedPromo.discount_amount || 0);
  };

  const calculateFinalTotal = () => {
    return Math.max(0, calculateSubTotalWithBaggage() - calculateDiscount());
  };

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromo(null);
      setPromoMessage('⚠️ Please enter a promo code first.');
      return;
    }

    try {
      const res = await api.post('/promos/validate', {
        code,
        amount: calculateSubTotalWithBaggage(),
      });

      if (res.data?.status) {
        setAppliedPromo({
          code: res.data.promo_code,
          discount_amount: Number(res.data.discount_amount || 0),
        });
        setPromoMessage(`✅ ${res.data.message}`);
      } else {
        setAppliedPromo(null);
        setPromoMessage(`❌ ${res.data?.message || 'Invalid promo code.'}`);
      }
    } catch (err) {
      setAppliedPromo(null);
      setPromoMessage(
        `❌ ${err.response?.data?.message || 'Invalid or expired promo code.'}`
      );
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoMessage('');
  };

  const handleProceedToPayment = (e) => {
    e.preventDefault();
    if (selectedSeatIds.length === 0) {
      setSeatError('Please select at least one seat before proceeding to payment.');
      return;
    }
    if (!passportNid.trim() || !passengerPhone.trim() || !emergencyContact.trim()) {
      setSeatError('Please fill in Passport/NID, Contact Number, and Emergency Contact details.');
      return;
    }
    setSeatError('');
    setCheckoutStep('payment');
  };

  const handleCardNumberChange = (val) => {
    const digits = val.replace(/\D/g, '').slice(0, 16);
    const formatted = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
    setCardNumber(formatted);
  };

  const handleExpiryChange = (val) => {
    const digits = val.replace(/\D/g, '').slice(0, 4);
    if (digits.length >= 3) {
      setCardExpiry(`${digits.slice(0, 2)}/${digits.slice(2)}`);
    } else {
      setCardExpiry(digits);
    }
  };

  const handleProcessPaymentAndBook = async (e) => {
    e.preventDefault();
    setSeatError('');

    let finalMethod = paymentMethod;
    let accountRef = '';

    if (paymentMethod === 'Card') {
      const rawCard = cardNumber.replace(/\s/g, '');
      if (rawCard.length < 15) {
        setSeatError('Please enter a valid 15 or 16-digit card number.');
        return;
      }
      if (cardExpiry.length < 5 || cardCvv.length < 3) {
        setSeatError('Please enter valid expiry date (MM/YY) and 3 or 4-digit CVV.');
        return;
      }
      const brand = detectCardBrand(cardNumber);
      finalMethod = `${brand.name} (•••• ${rawCard.slice(-4)})`;
      accountRef = rawCard.slice(-4);
    } else if (paymentMethod === 'Mobile Banking') {
      if (mobileNumber.replace(/\D/g, '').length < 11) {
        setSeatError('Please enter a valid 11-digit mobile wallet number.');
        return;
      }
      if (mobilePin.length < 4) {
        setSeatError('Please enter your 4 or 5 digit wallet PIN.');
        return;
      }
      finalMethod = `${mobileWallet} (${mobileNumber})`;
      accountRef = mobileNumber;
    } else if (paymentMethod === 'Bank Transfer') {
      if (bankAccount.trim().length < 6) {
        setSeatError('Please enter a valid bank account number.');
        return;
      }
      finalMethod = `${bankName}`;
      accountRef = bankAccount;
    }

    setBookingLoading(true);

    try {
      const gatewayLabel =
        paymentMethod === 'Mobile Banking'
          ? mobileWallet
          : paymentMethod === 'Bank Transfer'
          ? bankName
          : detectCardBrand(cardNumber).name;

      setPaymentStatusText(`🔒 Connecting to ${gatewayLabel} gateway...`);
      await new Promise((resolve) => setTimeout(resolve, 450));

      setPaymentStatusText(`✅ Verifying ${gatewayLabel} payment...`);
      await new Promise((resolve) => setTimeout(resolve, 500));

      setPaymentStatusText('🎫 Issuing E-Ticket...');

      const res = await api.post('/bookings', {
        user_id: user.id,
        flight_id: selectedFlight.id,
        seat_ids: selectedSeatIds,
        passenger_name: passengerName,
        passenger_email: passengerEmail,
        passport_nid: passportNid,
        passenger_phone: passengerPhone,
        emergency_contact: emergencyContact,
        baggage_allowance: selectedBaggage.id,
        baggage_fee: selectedBaggage.fee,
        promo_code: appliedPromo ? appliedPromo.code : null,
        payment_method: finalMethod,
        payment_account: accountRef,
      });

      if (res.data.status) {
        if (appliedPromo?.code) {
          const usedCodeUpper = appliedPromo.code.toUpperCase();
          setUsedPromoCodes((prev) => Array.from(new Set([...prev, usedCodeUpper])));

          const storageKey = `used_promos_user_${user.id}`;
          const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
          if (!stored.includes(usedCodeUpper)) {
            localStorage.setItem(storageKey, JSON.stringify([...stored, usedCodeUpper]));
          }
        }

        const b = res.data.booking;
        prevStatusMapRef.current[b.id] = 'confirmed';
        setSelectedFlight(null);
        setCheckoutStep('seats');
        setSelectedSeatIds([]);
        setPaymentStatusText('');
        setPromoInput('');
        setAppliedPromo(null);
        fetchFlights({ origin, destination, date }, false);
        setActiveTab('bookings');
        fetchUserBookings(true);
      }
    } catch (err) {
      setSeatError(err.response?.data?.message || 'Payment authorization failed. Please try again.');
      setPaymentStatusText('');
    } finally {
      setBookingLoading(false);
    }
  };

  const confirmCancelRequest = async () => {
    if (!cancelConfirmBooking) return;
    const target = cancelConfirmBooking;
    setCancellingId(target.id);

    try {
      const res = await api.post(`/bookings/${target.id}/cancel`, {
        user_id: user.id,
        reason: cancelReason,
      });

      if (res.data.status) {
        const feeAmt = res.data.cancellation_fee ?? 0;
        const refundAmt = res.data.refunded_amount ?? target.total_price;
        const refId = res.data.refund_reference ?? `RFD-${target.booking_reference}`;

        prevStatusMapRef.current[target.id] = 'cancel_requested';
        setCancelConfirmBooking(null);
        setStatusPopup({
          type: 'holding',
          title: 'Cancellation Request Sent (Holding State)',
          message: `Your request for PNR ${target.booking_reference} has been sent to Admin.\nRefund Ref: ${refId}\nReason: ${cancelReason}\nCancellation Fee: ${formatPrice(feeAmt)}\nEstimated Net Refund: ${formatPrice(refundAmt)}\nYour ticket is currently in a Holding State until Admin approves the refund.`,
        });
        fetchUserBookings(false);
      }
    } catch (err) {
      setCancelConfirmBooking(null);
      alert(err.response?.data?.message || 'Failed to submit cancellation request.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const handleReset = () => {
    setOrigin('');
    setDestination('');
    setDate('');
    setRouteType('all');
  };

  const sameRouteWarning =
    origin.trim() !== '' &&
    destination.trim() !== '' &&
    origin.trim().toLowerCase() === destination.trim().toLowerCase();

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const filteredFlights = flights.filter((flight) => {
    const isInternational = flight.airline.toLowerCase().includes('international');
    if (routeType === 'domestic' && isInternational) return false;
    if (routeType === 'international' && !isInternational) return false;

    const depDate = new Date(flight.departure_time.replace(' ', 'T'));
    const isPastFlight = depDate < todayStart;

    if (scheduleFilter === 'upcoming' && isPastFlight) return false;
    if (scheduleFilter === 'history' && !isPastFlight) return false;

    return true;
  });

  const seatRows = [1, 2, 3, 4].map((rowNum) =>
    seats.filter((s) => s.seat_number.startsWith(String(rowNum)))
  );

  const initials = (user?.name || 'U')
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const holdingCount = myBookings.filter((b) => b.status === 'cancel_requested').length;
  const affectedFlightBookings = myBookings.filter((b) => isBookingAlertActive(b));

  const promoStorageKey = user?.id ? `used_promos_user_${user.id}` : 'used_promos_guest';
  const localUsedPromos = JSON.parse(localStorage.getItem(promoStorageKey) || '[]');
  const allUsedPromos = Array.from(new Set([...usedPromoCodes, ...localUsedPromos]));

  const availablePromos = activePromos.filter(
    (p) => !allUsedPromos.includes((p.code || '').toUpperCase())
  );
  const unreadPromoCount = availablePromos.length;

  const cardBrand = detectCardBrand(cardNumber);
  const previewCardNumber = (() => {
    const digits = cardNumber.replace(/\D/g, '');
    const padded = (digits + '••••••••••••••••').slice(0, 16);
    return padded.replace(/(.{4})/g, '$1 ').trim();
  })();

  return (
    <div style={{ width: '100%', maxWidth: '1050px', margin: '0 auto', color: palette.textPrimary }}>
      {/* Top Navigation Tabs, Flight Alerts, Offers Bell, Currency Switcher & Profile Avatar Pill */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            style={tabButtonStyle(activeTab === 'search', isLight)}
          >
            ✈️ Search & Book Flights
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bookings')}
            style={{
              ...tabButtonStyle(activeTab === 'bookings', isLight),
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <span>🎫 My Booked Tickets</span>
            {holdingCount > 0 && (
              <span style={{ background: '#f59e0b', color: '#fff', borderRadius: '999px', padding: '1px 8px', fontSize: '0.75rem', fontWeight: '800' }}>
                {holdingCount} Holding
              </span>
            )}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {affectedFlightBookings.length > 0 && (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => {
                  setFlightAlertMenuOpen((prev) => !prev);
                  setPromoNotifOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '10px',
                  border: '1.5px solid #f59e0b',
                  backgroundColor: isLight ? '#fef3c7' : 'rgba(245, 158, 11, 0.2)',
                  color: isLight ? '#92400e' : '#fcd34d',
                  fontWeight: '800',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                <span>⚠️ Alerts</span>
                <span
                  style={{
                    background: '#f59e0b',
                    color: '#ffffff',
                    borderRadius: '999px',
                    padding: '1px 7px',
                    fontSize: '0.72rem',
                    fontWeight: '800',
                  }}
                >
                  {affectedFlightBookings.length}
                </span>
              </button>

              {flightAlertMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '48px',
                    width: '340px',
                    backgroundColor: palette.modalBg,
                    color: palette.textPrimary,
                    border: '1.5px solid #f59e0b',
                    borderRadius: '14px',
                    padding: '14px',
                    zIndex: 9999,
                    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.45)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ fontWeight: '800', fontSize: '0.9rem', color: '#f59e0b' }}>
                      🚨 Flight Schedule Updates
                    </span>
                    <button
                      type="button"
                      onClick={() => setFlightAlertMenuOpen(false)}
                      style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '0.9rem' }}
                    >
                      ✕
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '280px', overflowY: 'auto' }}>
                    {affectedFlightBookings.map((b) => {
                      const stMeta = getFlightStatusMeta(b.flight?.status);
                      return (
                        <div
                          key={b.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '10px',
                            backgroundColor: palette.subPanelBg,
                            border: stMeta.border,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                            <strong style={{ fontSize: '0.84rem' }}>PNR: {b.booking_reference}</strong>
                            <span style={{ fontSize: '0.68rem', fontWeight: '800', color: stMeta.color }}>
                              {stMeta.icon} {stMeta.label}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.8rem', fontWeight: '700' }}>
                            {b.flight?.origin} ➔ {b.flight?.destination} ({b.flight?.flight_number})
                          </div>
                          <div style={{ fontSize: '0.76rem', color: palette.textSecondary, marginTop: '3px' }}>
                            {b.flight?.original_departure_time && (
                              <span style={{ textDecoration: 'line-through', marginRight: '6px', opacity: 0.7 }}>
                                {b.flight.original_departure_time}
                              </span>
                            )}
                            <strong style={{ color: stMeta.color }}>{b.flight?.departure_time}</strong>
                          </div>
                          {b.flight?.delay_reason && (
                            <div style={{ fontSize: '0.74rem', color: stMeta.color, marginTop: '3px', fontWeight: '600' }}>
                              Reason: {b.flight.delay_reason}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setFlightAlertMenuOpen(false);
                                handleDownloadReceipt(b);
                              }}
                              style={{
                                flex: 1,
                                padding: '6px 8px',
                                borderRadius: '6px',
                                border: 'none',
                                background: '#0284c7',
                                color: '#fff',
                                fontSize: '0.74rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                              }}
                            >
                              📄 View New E-Ticket
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFlightAlertMenuOpen(false);
                                setActiveTab('bookings');
                              }}
                              style={{
                                padding: '6px 10px',
                                borderRadius: '6px',
                                border: '1px solid #64748b',
                                background: 'transparent',
                                color: 'inherit',
                                fontSize: '0.74rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                              }}
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => {
                setPromoNotifOpen((prev) => !prev);
                setFlightAlertMenuOpen(false);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '10px',
                border: isLight ? '1.5px solid #0284c7' : '1px solid rgba(94, 234, 212, 0.45)',
                backgroundColor: isLight ? '#e0f2fe' : '#0f172a',
                color: isLight ? '#0369a1' : '#5eead4',
                fontWeight: '700',
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              <span>🔔 Offers</span>
              {unreadPromoCount > 0 && (
                <span
                  style={{
                    background: '#ef4444',
                    color: '#ffffff',
                    borderRadius: '999px',
                    padding: '1px 7px',
                    fontSize: '0.72rem',
                    fontWeight: '800',
                  }}
                >
                  {unreadPromoCount}
                </span>
              )}
            </button>

            {promoNotifOpen && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '48px',
                  width: '310px',
                  backgroundColor: palette.modalBg,
                  color: palette.textPrimary,
                  border: isLight ? '1.5px solid #0284c7' : '1px solid #38bdf8',
                  borderRadius: '14px',
                  padding: '14px',
                  zIndex: 9999,
                  boxShadow: '0 16px 40px rgba(0, 0, 0, 0.45)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontWeight: '800', fontSize: '0.9rem', color: palette.headingAccent }}>
                    🏷️ Available Promo Codes
                  </span>
                  <button
                    type="button"
                    onClick={() => setPromoNotifOpen(false)}
                    style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '0.9rem' }}
                  >
                    ✕
                  </button>
                </div>

                {availablePromos.length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: palette.textSecondary }}>
                    No active offers right now.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '260px', overflowY: 'auto' }}>
                    {availablePromos.map((p) => (
                      <div
                        key={p.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          backgroundColor: palette.subPanelBg,
                          border: palette.subPanelBorder,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: '800', fontSize: '0.92rem', color: palette.headingAccent }}>
                            {p.code}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: palette.textSecondary }}>
                            {p.type === 'percentage' ? `${p.value}% OFF` : `৳${p.value} OFF`}
                            {p.max_discount ? ` (Max ৳${Number(p.max_discount).toLocaleString()})` : ''}
                            {p.expires_at ? ` • Till ${p.expires_at}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyPromo(p.code)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            background: copiedCode === p.code ? '#10b981' : '#0284c7',
                            color: '#ffffff',
                            fontSize: '0.74rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {copiedCode === p.code ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: isLight ? '#e2e8f0' : '#0f172a',
            padding: '6px 14px',
            borderRadius: '10px',
            border: isLight ? '1.5px solid #94a3b8' : '1px solid rgba(94, 234, 212, 0.4)'
          }}>
            <span style={{ fontSize: '0.85rem' }}>💱</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              style={{
                backgroundColor: isLight ? '#ffffff' : '#1e293b',
                color: isLight ? '#0f172a' : '#5eead4',
                border: isLight ? '1px solid #94a3b8' : '1px solid rgba(94, 234, 212, 0.4)',
                borderRadius: '6px',
                padding: '5px 10px',
                fontWeight: 'bold',
                cursor: 'pointer',
                outline: 'none'
              }}
            >
              {Object.keys(CURRENCIES).map((code) => (
                <option key={code} value={code}>
                  {CURRENCIES[code].label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            title="Open Account & Security Center"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              backgroundColor: '#0f172a',
              border: '1.5px solid #38bdf8',
              borderRadius: '30px',
              padding: '5px 14px 5px 6px',
              color: '#ffffff',
              cursor: 'pointer',
            }}
          >
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt="Profile"
                style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover', border: '1.5px solid #5eead4' }}
              />
            ) : (
              <span style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #5eead4, #0284c7)',
                color: '#0f172a',
                fontWeight: 'bold',
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {initials}
              </span>
            )}
            <span style={{ fontWeight: '600', fontSize: '0.9rem' }}>
              {user?.name?.split(' ')[0] || 'Account'}
            </span>
            <span style={{ fontSize: '0.75rem', color: '#5eead4' }}>▾</span>
          </button>
        </div>
      </div>

      {/* TAB 1: SEARCH & BOOK FLIGHTS */}
      {activeTab === 'search' && (
        <>
          <div style={{
            backgroundColor: palette.cardBg,
            border: palette.cardBorder,
            borderRadius: '16px',
            padding: '25px',
            marginBottom: '25px',
            boxShadow: isLight ? '0 4px 18px rgba(15, 23, 42, 0.1)' : '0 8px 32px rgba(0, 0, 0, 0.4)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '18px' }}>
              <h3 style={{ margin: 0, fontSize: '1.25rem', color: palette.headingAccent, fontWeight: '800' }}>
                🌍 Any-Route & Any-Date Live Flight Search
              </h3>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {['all', 'domestic', 'international'].map((type) => {
                  const active = routeType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setRouteType(type)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '20px',
                        border: active ? '2px solid #0284c7' : (isLight ? '1.5px solid #94a3b8' : '1px solid #475569'),
                        backgroundColor: active ? '#0284c7' : (isLight ? '#e2e8f0' : '#1e293b'),
                        color: active ? '#ffffff' : palette.textPrimary,
                        fontWeight: 'bold',
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        textTransform: 'capitalize'
                      }}
                    >
                      {type === 'all' ? 'All Routes' : type}
                    </button>
                  );
                })}

                <div style={{ display: 'flex', gap: '8px', marginLeft: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setScheduleFilter('upcoming')}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '20px',
                      border: scheduleFilter === 'upcoming' ? '2px solid #10b981' : (isLight ? '1.5px solid #94a3b8' : '1px solid #475569'),
                      backgroundColor: scheduleFilter === 'upcoming' ? '#10b981' : (isLight ? '#e2e8f0' : '#1e293b'),
                      color: scheduleFilter === 'upcoming' ? '#ffffff' : palette.textPrimary,
                      fontWeight: 'bold',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    🟢 Available (Today + 15d)
                  </button>

                  <button
                    type="button"
                    onClick={() => setScheduleFilter('history')}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '20px',
                      border: scheduleFilter === 'history' ? '2px solid #64748b' : (isLight ? '1.5px solid #94a3b8' : '1px solid #475569'),
                      backgroundColor: scheduleFilter === 'history' ? '#475569' : (isLight ? '#e2e8f0' : '#1e293b'),
                      color: scheduleFilter === 'history' ? '#ffffff' : palette.textPrimary,
                      fontWeight: 'bold',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    📜 Past Flights (Last 30d)
                  </button>
                </div>
              </div>
            </div>

            <datalist id="airport-list">
              {dynamicAirports.map((airport) => (
                <option key={airport} value={airport} />
              ))}
            </datalist>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr 1fr auto', gap: '12px', alignItems: 'end' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.85rem', fontWeight: '700', color: palette.textSecondary }}>
                  🛫 From (Any Origin)
                </label>
                <input
                  type="text"
                  list="airport-list"
                  placeholder="Pick or type any airport..."
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  style={inputStyle(theme)}
                />
              </div>

              <button
                type="button"
                onClick={handleSwap}
                title="Swap Origin & Destination"
                style={{
                  height: '42px',
                  width: '42px',
                  borderRadius: '50%',
                  border: '1.5px solid #0284c7',
                  backgroundColor: isLight ? '#dbeafe' : '#1e293b',
                  color: isLight ? '#0369a1' : '#38bdf8',
                  fontSize: '1.1rem',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                ⇄
              </button>

              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.85rem', fontWeight: '700', color: palette.textSecondary }}>
                  🛬 To (Any Destination)
                </label>
                <input
                  type="text"
                  list="airport-list"
                  placeholder="Pick or type any airport..."
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  style={inputStyle(theme)}
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.85rem', fontWeight: '700', color: palette.textSecondary }}>
                  📅 Travel Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  style={inputStyle(theme)}
                />
              </div>

              <button
                type="button"
                onClick={handleReset}
                style={{
                  height: '42px',
                  padding: '0 16px',
                  borderRadius: '8px',
                  border: isLight ? '1.5px solid #94a3b8' : '1px solid #475569',
                  backgroundColor: isLight ? '#e2e8f0' : '#1e293b',
                  color: palette.textPrimary,
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                Reset
              </button>
            </div>

            {sameRouteWarning && (
              <div style={{ marginTop: '12px', padding: '10px 14px', borderRadius: '8px', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444', color: isLight ? '#b91c1c' : '#fca5a5', fontSize: '0.85rem', fontWeight: '600' }}>
                ⚠️ Origin and Destination are identical. Please select different cities.
              </div>
            )}
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '50px', fontSize: '1.1rem', color: palette.textSecondary }}>
              Searching live flights...
            </div>
          ) : filteredFlights.length === 0 ? (
            <div style={{ backgroundColor: palette.cardBg, border: palette.cardBorder, borderRadius: '14px', padding: '40px', textAlign: 'center' }}>
              <h4 style={{ margin: '0 0 8px' }}>
                {scheduleFilter === 'history' ? 'No past flights found' : 'No matching upcoming flights found'}
              </h4>
              <p style={{ margin: 0, color: palette.textSecondary }}>Try resetting search fields or choosing a different route.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredFlights.map((flight) => {
                const isPast = new Date(flight.departure_time.replace(' ', 'T')) < todayStart;
                const statusMeta = getFlightStatusMeta(flight.status);
                const isFlightCancelled = (flight.status || '').toLowerCase() === 'cancelled';
                const isDelayedOrRescheduled = ['delayed', 'rescheduled'].includes((flight.status || '').toLowerCase());

                return (
                  <div
                    key={flight.id}
                    style={{
                      backgroundColor: palette.cardBg,
                      border: isFlightCancelled
                        ? '1.5px solid #ef4444'
                        : isDelayedOrRescheduled
                        ? statusMeta.border
                        : palette.cardBorder,
                      borderRadius: '14px',
                      padding: '20px 24px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '16px',
                      opacity: isPast || isFlightCancelled ? 0.85 : 1,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                        <span style={{ fontWeight: '800', fontSize: '1.05rem', color: palette.headingAccent }}>{flight.airline}</span>
                        <span style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: '6px', backgroundColor: palette.subPanelBg, fontWeight: '700' }}>
                          {flight.flight_number}
                        </span>

                        <span style={{
                          fontSize: '0.72rem',
                          padding: '2px 9px',
                          borderRadius: '999px',
                          backgroundColor: statusMeta.bg,
                          color: statusMeta.color,
                          border: statusMeta.border,
                          fontWeight: '800',
                        }}>
                          {statusMeta.icon} {statusMeta.label}
                        </span>

                        {isPast && (
                          <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', backgroundColor: 'rgba(100, 116, 139, 0.25)', color: '#94a3b8', fontWeight: '800' }}>
                            DEPARTED
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: '1.15rem', fontWeight: '800' }}>
                        {flight.origin} <span style={{ color: '#0284c7' }}>➔</span> {flight.destination}
                      </div>

                      <div style={{ fontSize: '0.85rem', color: palette.textSecondary, marginTop: '4px' }}>
                        {isDelayedOrRescheduled && flight.original_departure_time && (
                          <div style={{ fontSize: '0.78rem', color: '#94a3b8', textDecoration: 'line-through', marginBottom: '2px' }}>
                            Previous Dep: {flight.original_departure_time}
                          </div>
                        )}
                        Dep: <strong style={{ color: isDelayedOrRescheduled ? statusMeta.color : 'inherit' }}>{flight.departure_time}</strong> • Arr: <strong>{flight.arrival_time}</strong>
                      </div>

                      {flight.delay_reason && (isDelayedOrRescheduled || isFlightCancelled) && (
                        <div style={{
                          marginTop: '6px',
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '8px',
                          backgroundColor: statusMeta.bg,
                          color: statusMeta.color,
                          fontSize: '0.78rem',
                          fontWeight: '700',
                        }}>
                          ℹ️ Reason: {flight.delay_reason}
                        </div>
                      )}
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      {!isPast && !isFlightCancelled && flight.pricing?.badge && (
                        <span
                          style={{
                            display: 'inline-block',
                            marginBottom: '6px',
                            padding: '3px 10px',
                            borderRadius: '999px',
                            fontSize: '0.72rem',
                            fontWeight: '800',
                            backgroundColor: flight.pricing.is_discount
                              ? 'rgba(16, 185, 129, 0.2)'
                              : 'rgba(245, 158, 11, 0.2)',
                            color: flight.pricing.is_discount ? '#10b981' : '#f59e0b',
                            border: `1px solid ${flight.pricing.is_discount ? '#10b981' : '#f59e0b'}`,
                          }}
                        >
                          {flight.pricing.is_discount ? '🔥 ' : '⚡ '}
                          {flight.pricing.badge}
                        </span>
                      )}

                      <div style={{ fontSize: '0.78rem', color: palette.textSecondary }}>
                        Economy Starting From
                      </div>

                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: '8px' }}>
                        {!isPast && flight.pricing && flight.pricing.base_price !== flight.pricing.dynamic_price && (
                          <span style={{ fontSize: '0.95rem', color: '#94a3b8', textDecoration: 'line-through' }}>
                            {formatPrice(flight.pricing.base_price)}
                          </span>
                        )}
                        <div style={{ fontSize: '1.45rem', fontWeight: '900', color: isPast || isFlightCancelled ? palette.textSecondary : palette.priceAccent }}>
                          {formatPrice(getEconomyPrice(flight))}
                        </div>
                      </div>

                      <div style={{ fontSize: '0.8rem', marginBottom: '10px', color: isPast ? '#94a3b8' : isFlightCancelled ? '#ef4444' : Number(flight.available_seats) <= 5 ? '#ef4444' : '#10b981', fontWeight: '700' }}>
                        {isPast ? 'Completed Flight' : isFlightCancelled ? 'Flight Cancelled' : `${flight.available_seats} Seats Left`}
                      </div>
                      <button
                        type="button"
                        disabled={isPast || isFlightCancelled || Number(flight.available_seats) <= 0}
                        onClick={() => openSeatModal(flight)}
                        style={{
                          padding: '10px 20px',
                          borderRadius: '10px',
                          border: 'none',
                          background: isPast || isFlightCancelled || Number(flight.available_seats) <= 0
                            ? '#64748b'
                            : 'linear-gradient(135deg, #0284c7, #0ea5e9)',
                          color: '#fff',
                          fontWeight: '700',
                          cursor: isPast || isFlightCancelled || Number(flight.available_seats) <= 0 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {isFlightCancelled
                          ? 'Cancelled'
                          : isPast
                          ? 'Departed (History)'
                          : Number(flight.available_seats) <= 0
                          ? 'Sold Out'
                          : 'Select Seats & Book'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 2: MY BOOKED TICKETS */}
      {activeTab === 'bookings' && (
        <div style={{ backgroundColor: palette.cardBg, border: palette.cardBorder, borderRadius: '16px', padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
            <h3 style={{ margin: 0, color: palette.headingAccent }}>🎫 My Booked Tickets & Refund Status</h3>
          </div>

          {bookingsLoading ? (
            <div style={{ textAlign: 'center', padding: '40px' }}>Loading your bookings...</div>
          ) : myBookings.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: palette.textSecondary }}>
              You have not booked any tickets yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {myBookings.map((booking) => {
                const isHolding = booking.status === 'cancel_requested';
                const isCancelled = booking.status === 'cancelled';
                const { fee, refunded } = getActualRefundBreakdown(booking);
                const flightStatus = (booking.flight?.status || 'on_time').toLowerCase();
                const statusMeta = getFlightStatusMeta(flightStatus);
                const isFlightAffected = ['delayed', 'rescheduled', 'cancelled'].includes(flightStatus);

                return (
                  <div
                    key={booking.id}
                    style={{
                      border: isHolding
                        ? '1.5px solid #f59e0b'
                        : isCancelled
                        ? '1px solid rgba(239, 68, 68, 0.45)'
                        : isFlightAffected
                        ? statusMeta.border
                        : palette.cardBorder,
                      backgroundColor: isHolding
                        ? isLight
                          ? '#fffbeb'
                          : 'rgba(245, 158, 11, 0.08)'
                        : palette.subPanelBg,
                      borderRadius: '14px',
                      padding: '18px 22px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '20px',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                        <span style={{ fontWeight: '800', fontSize: '1rem', color: palette.headingAccent }}>
                          PNR: {booking.booking_reference}
                        </span>

                        {isHolding ? (
                          <span style={{ padding: '4px 12px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: '800', backgroundColor: '#f59e0b', color: '#ffffff' }}>
                            ⏳ HOLDING — REFUND PENDING ADMIN APPROVAL
                          </span>
                        ) : isCancelled ? (
                          <span style={{ padding: '4px 12px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: '800', backgroundColor: 'rgba(239, 68, 68, 0.2)', color: '#ef4444' }}>
                            ✓ REFUNDED & CANCELLED
                          </span>
                        ) : (
                          <span style={{ padding: '4px 12px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: '800', backgroundColor: 'rgba(16, 185, 129, 0.2)', color: '#10b981' }}>
                            ✓ CONFIRMED
                          </span>
                        )}

                        {isFlightAffected && (
                          <span style={{
                            padding: '4px 11px',
                            borderRadius: '999px',
                            fontSize: '0.74rem',
                            fontWeight: '800',
                            backgroundColor: statusMeta.bg,
                            color: statusMeta.color,
                            border: statusMeta.border,
                          }}>
                            {statusMeta.icon} FLIGHT {statusMeta.label}
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: '1.05rem', fontWeight: '700' }}>
                        {booking.flight?.origin} ➔ {booking.flight?.destination} ({booking.flight?.flight_number})
                      </div>

                      <div style={{ fontSize: '0.84rem', color: palette.textSecondary, marginTop: '4px', lineHeight: '1.5', wordBreak: 'break-word' }}>
                        Passenger: <strong>{booking.passenger_name}</strong>
                        {booking.passport_nid ? ` • ID: ${booking.passport_nid}` : ''} • Seats: <strong>{booking.seat_numbers}</strong> • Dep:{' '}
                        {isFlightAffected && booking.flight?.original_departure_time && (
                          <span style={{ textDecoration: 'line-through', opacity: 0.7, marginRight: '6px' }}>
                            {booking.flight.original_departure_time}
                          </span>
                        )}
                        <strong style={{ color: isFlightAffected ? statusMeta.color : 'inherit' }}>
                          {booking.flight?.departure_time}
                        </strong>
                      </div>

                      {isCancelled && (
                        <div style={{ fontSize: '0.78rem', color: palette.textSecondary, marginTop: '5px' }}>
                          Refund Ref: <strong style={{ fontFamily: 'monospace', color: palette.headingAccent }}>{booking.refund_reference || `RFD-${booking.booking_reference}`}</strong>
                          {' • '}Fee: <strong style={{ color: fee > 0 ? '#ef4444' : '#10b981' }}>{fee > 0 ? formatPrice(fee) : '৳0'}</strong>
                          {' • '}Refunded: <strong style={{ color: '#10b981' }}>{formatPrice(refunded)}</strong>
                        </div>
                      )}

                      {booking.status === 'confirmed' && booking.reject_reason && (
                        <div style={{
                          marginTop: '6px',
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '8px',
                          backgroundColor: 'rgba(239, 68, 68, 0.14)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          color: isLight ? '#b91c1c' : '#fca5a5',
                          fontSize: '0.78rem',
                          fontWeight: '700',
                        }}>
                          ❌ Last refund request declined: {booking.reject_reason}
                        </div>
                      )}

                      {isFlightAffected && booking.flight?.delay_reason && (
                        <div style={{
                          marginTop: '6px',
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '8px',
                          backgroundColor: statusMeta.bg,
                          color: statusMeta.color,
                          fontSize: '0.78rem',
                          fontWeight: '700',
                        }}>
                          ℹ️ Airline Notice: {booking.flight.delay_reason}
                        </div>
                      )}

                      {isHolding && (
                        <div style={{ fontSize: '0.8rem', color: isLight ? '#b45309' : '#fcd34d', fontWeight: '600', marginTop: '6px' }}>
                          🔒 Your refund request is currently on hold with Admin. You will receive an automatic pop-up once approved.
                        </div>
                      )}
                    </div>

                    <div style={{ flexShrink: 0, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                      <div style={{ fontSize: '1.25rem', fontWeight: '900', color: isCancelled ? '#10b981' : palette.priceAccent }}>
                        {isCancelled ? formatPrice(refunded) : formatPrice(booking.total_price)}
                      </div>
                      {isCancelled && fee > 0 && (
                        <div style={{ fontSize: '0.72rem', color: '#ef4444', marginTop: '-6px' }}>
                          (Fee: {formatPrice(fee)})
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(booking)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: '8px',
                            border: 'none',
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            fontWeight: '700',
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          📄 E-Ticket / Receipt
                        </button>

                        {booking.status === 'confirmed' && flightStatus === 'cancelled' ? (
                          <span
                            style={{
                              padding: '8px 14px',
                              borderRadius: '8px',
                              backgroundColor: 'rgba(245, 158, 11, 0.16)',
                              border: '1px solid #f59e0b',
                              color: '#f59e0b',
                              fontWeight: '700',
                              fontSize: '0.8rem',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            ⏳ Auto-Refund Processing...
                          </span>
                        ) : booking.status === 'confirmed' && (
                          <button
                            type="button"
                            disabled={cancellingId === booking.id}
                            onClick={() => {
                              setCancelReason(CANCEL_REASONS[0]);
                              setCancelConfirmBooking(booking);
                            }}
                            style={{
                              padding: '8px 14px',
                              borderRadius: '8px',
                              border: '1px solid #ef4444',
                              backgroundColor: 'transparent',
                              color: '#ef4444',
                              fontWeight: '700',
                              fontSize: '0.82rem',
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {cancellingId === booking.id ? 'Submitting...' : 'Cancel Ticket'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LIVE FLIGHT DELAY / RESCHEDULE / CANCEL ALERT POP-UP */}
      {flightAlertPopup && (() => {
        const stMeta = getFlightStatusMeta(flightAlertPopup.flight?.status);
        return createPortal(
          <div
            onClick={() => dismissFlightAlertPopup(flightAlertPopup)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(2, 6, 23, 0.8)',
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
                width: '100%',
                maxWidth: '480px',
                backgroundColor: palette.modalBg,
                color: palette.textPrimary,
                border: `2px solid ${stMeta.color}`,
                borderRadius: '18px',
                padding: '24px',
                boxShadow: '0 25px 60px rgba(0,0,0,0.7)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{
                  padding: '4px 12px',
                  borderRadius: '999px',
                  backgroundColor: stMeta.bg,
                  color: stMeta.color,
                  border: stMeta.border,
                  fontSize: '0.78rem',
                  fontWeight: '800',
                }}>
                  {stMeta.icon} FLIGHT {stMeta.label} ALERT
                </span>
                <button
                  type="button"
                  onClick={() => dismissFlightAlertPopup(flightAlertPopup)}
                  style={{ background: 'transparent', border: 'none', color: 'inherit', fontSize: '1.1rem', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              <h3 style={{ margin: '0 0 6px', fontSize: '1.18rem' }}>
                {flightAlertPopup.flight?.origin} ➔ {flightAlertPopup.flight?.destination}
              </h3>
              <div style={{ fontSize: '0.86rem', color: palette.textSecondary, marginBottom: '14px' }}>
                PNR: <strong style={{ color: palette.headingAccent }}>{flightAlertPopup.booking_reference}</strong> • Flight: <strong>{flightAlertPopup.flight?.flight_number}</strong> • Seats: <strong>{flightAlertPopup.seat_numbers}</strong>
              </div>

              <div style={{
                backgroundColor: palette.subPanelBg,
                border: palette.subPanelBorder,
                borderRadius: '12px',
                padding: '14px',
                marginBottom: '16px',
                fontSize: '0.88rem',
                lineHeight: '1.6',
              }}>
                {flightAlertPopup.flight?.original_departure_time && (
                  <div style={{ color: '#94a3b8', textDecoration: 'line-through' }}>
                    Previous Departure: {flightAlertPopup.flight.original_departure_time}
                  </div>
                )}
                <div>
                  New Departure:{' '}
                  <strong style={{ color: stMeta.color }}>
                    {flightAlertPopup.flight?.departure_time}
                  </strong>
                </div>
                {flightAlertPopup.flight?.delay_reason && (
                  <div style={{ marginTop: '6px', color: stMeta.color, fontWeight: '700' }}>
                    ℹ️ Reason: {flightAlertPopup.flight.delay_reason}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    const target = flightAlertPopup;
                    dismissFlightAlertPopup(target);
                    handleDownloadReceipt(target);
                  }}
                  style={{
                    flex: 1,
                    padding: '11px 14px',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
                    color: '#ffffff',
                    fontWeight: '800',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                  }}
                >
                  📄 View New E-Ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissFlightAlertPopup(flightAlertPopup);
                    setActiveTab('bookings');
                  }}
                  style={{
                    padding: '11px 16px',
                    borderRadius: '10px',
                    border: `1px solid ${stMeta.color}`,
                    background: 'transparent',
                    color: stMeta.color,
                    fontWeight: '700',
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                  }}
                >
                  My Tickets
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* LIVE NEW PROMO NOTIFICATION POP-UP */}
      {newPromoPopup &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              bottom: '24px',
              right: '24px',
              width: '330px',
              padding: '18px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 100%)',
              color: '#ffffff',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
              zIndex: 100001,
              border: '1.5px solid #7dd3fc',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontWeight: '800', fontSize: '0.96rem' }}>🎉 New Promo Offer Unlocked!</span>
              <button
                type="button"
                onClick={() => handleDismissPromoPopup(newPromoPopup.id)}
                style={{ background: 'transparent', border: 'none', color: '#ffffff', cursor: 'pointer', fontSize: '1rem' }}
              >
                ✕
              </button>
            </div>
            <p style={{ fontSize: '0.86rem', margin: '6px 0 14px', lineHeight: '1.45' }}>
              Use code <strong style={{ color: '#fde68a' }}>{newPromoPopup.code}</strong> to get{' '}
              <strong>
                {newPromoPopup.type === 'percentage'
                  ? `${newPromoPopup.value}% OFF`
                  : `৳${newPromoPopup.value} OFF`}
              </strong>
              {newPromoPopup.max_discount ? ` (up to ৳${Number(newPromoPopup.max_discount).toLocaleString()})` : ''}
              {newPromoPopup.expires_at ? ` • Valid till ${newPromoPopup.expires_at}` : ''}.
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => handleCopyPromo(newPromoPopup.code, newPromoPopup.id)}
                style={{
                  flex: 1,
                  padding: '9px 12px',
                  borderRadius: '9px',
                  border: 'none',
                  background: copiedCode === newPromoPopup.code ? '#059669' : '#10b981',
                  color: '#ffffff',
                  fontWeight: '800',
                  cursor: 'pointer',
                  fontSize: '0.84rem',
                }}
              >
                {copiedCode === newPromoPopup.code ? '✓ Copied & Ready!' : 'Copy Code'}
              </button>
              <button
                type="button"
                onClick={() => handleDismissPromoPopup(newPromoPopup.id)}
                style={{
                  padding: '9px 14px',
                  borderRadius: '9px',
                  border: '1px solid rgba(255,255,255,0.5)',
                  background: 'transparent',
                  color: '#ffffff',
                  fontWeight: '700',
                  cursor: 'pointer',
                  fontSize: '0.84rem',
                }}
              >
                Got it
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* POP-UP MODAL 1: PROFESSIONAL CANCELLATION & REFUND BREAKDOWN */}
      {cancelConfirmBooking && (() => {
        const estimate = calculateRefundEstimate(cancelConfirmBooking);
        return createPortal(
          <div
            onClick={() => setCancelConfirmBooking(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(2, 6, 23, 0.78)',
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
                width: '100%',
                maxWidth: '460px',
                backgroundColor: palette.modalBg,
                color: palette.textPrimary,
                border: '1.5px solid #f59e0b',
                borderRadius: '16px',
                padding: '24px',
                boxShadow: '0 25px 60px rgba(0,0,0,0.6)',
              }}
            >
              <h3 style={{ margin: '0 0 8px', color: '#f59e0b' }}>⚠️ Request Ticket Cancellation & Refund</h3>
              <div style={{ fontSize: '0.85rem', color: palette.textSecondary, marginBottom: '12px' }}>
                PNR: <strong>{cancelConfirmBooking.booking_reference}</strong> • Seats: <strong>{cancelConfirmBooking.seat_numbers}</strong>
              </div>

              <div style={{
                backgroundColor: palette.subPanelBg,
                border: palette.subPanelBorder,
                borderRadius: '12px',
                padding: '12px 14px',
                marginBottom: '14px',
                fontSize: '0.86rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Original Paid Amount:</span>
                  <strong>{formatPrice(estimate.paid)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: estimate.feeAmount > 0 ? '#ef4444' : '#10b981' }}>
                  <span>Cancellation Fee ({estimate.feePercent}%):</span>
                  <strong>- {formatPrice(estimate.feeAmount)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '8px', borderTop: '1px dashed #64748b', fontSize: '0.96rem' }}>
                  <strong>Net Refundable Amount:</strong>
                  <strong style={{ color: '#10b981' }}>{formatPrice(estimate.refundAmount)}</strong>
                </div>
                <div style={{ fontSize: '0.74rem', color: palette.textSecondary, marginTop: '2px' }}>
                  ℹ️ {estimate.policyNote}
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '700', marginBottom: '5px' }}>
                  Reason for Cancellation *
                </label>
                <select
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  style={inputStyle(theme)}
                >
                  {CANCEL_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setCancelConfirmBooking(null)}
                  style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', fontWeight: '700', cursor: 'pointer' }}
                >
                  Keep Ticket
                </button>
                <button
                  type="button"
                  disabled={cancellingId === cancelConfirmBooking.id}
                  onClick={confirmCancelRequest}
                  style={{ padding: '9px 18px', borderRadius: '8px', border: 'none', background: '#f59e0b', color: '#fff', fontWeight: '800', cursor: 'pointer' }}
                >
                  {cancellingId === cancelConfirmBooking.id ? 'Sending...' : 'Confirm & Request Refund'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* POP-UP MODAL 2: HOLDING STATE & REFUND APPROVED LIVE NOTIFICATION */}
      {statusPopup &&
        createPortal(
          <div
            onClick={() => setStatusPopup(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(2, 6, 23, 0.78)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              zIndex: 100000,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '450px',
                backgroundColor: palette.modalBg,
                color: palette.textPrimary,
                border: `2px solid ${statusPopup.type === 'refunded' ? '#10b981' : statusPopup.type === 'holding' ? '#f59e0b' : '#ef4444'}`,
                borderRadius: '16px',
                padding: '26px',
                textAlign: 'center',
                boxShadow: '0 25px 60px rgba(0,0,0,0.65)',
              }}
            >
              <div style={{ fontSize: '2.5rem', marginBottom: '10px' }}>
                {statusPopup.type === 'refunded' ? '🎉' : statusPopup.type === 'holding' ? '⏳' : 'ℹ️'}
              </div>
              <h3 style={{ margin: '0 0 10px', color: statusPopup.type === 'refunded' ? '#10b981' : statusPopup.type === 'holding' ? '#f59e0b' : '#ef4444' }}>
                {statusPopup.title}
              </h3>
              <p style={{ fontSize: '0.92rem', lineHeight: '1.55', color: palette.textSecondary, margin: '0 0 20px', whiteSpace: 'pre-line' }}>
                {statusPopup.message}
              </p>
              <button
                type="button"
                onClick={() => setStatusPopup(null)}
                style={{
                  padding: '10px 26px',
                  borderRadius: '10px',
                  border: 'none',
                  background: statusPopup.type === 'refunded' ? '#10b981' : '#0284c7',
                  color: '#fff',
                  fontWeight: '800',
                  cursor: 'pointer',
                  fontSize: '0.92rem',
                }}
              >
                OK
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* 2-COLUMN CABIN SEAT MAP & PROFESSIONAL CHECKOUT MODAL */}
      {selectedFlight &&
        createPortal(
          <div
            onClick={closeSeatModal}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(2, 6, 23, 0.82)',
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
                width: '100%',
                maxWidth: '940px',
                maxHeight: '94vh',
                overflowY: 'auto',
                backgroundColor: palette.modalBg,
                color: palette.textPrimary,
                border: isLight ? '1.5px solid #94a3b8' : '1.5px solid #38bdf8',
                borderRadius: '18px',
                padding: '24px 28px',
                boxShadow: '0 25px 60px rgba(0,0,0,0.65)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: isLight ? '1px solid #cbd5e1' : '1px solid #334155', paddingBottom: '14px', marginBottom: '18px' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: '800', letterSpacing: '1px', color: palette.priceAccent, textTransform: 'uppercase' }}>
                    {checkoutStep === 'seats' ? 'Step 1 of 2 • Interactive Aircraft Cabin & Passenger Registration' : 'Step 2 of 2 • SkyPulse Pay • Secure Checkout'}
                  </span>
                  <h3 style={{ margin: '4px 0 0', fontSize: '1.25rem', color: palette.headingAccent }}>
                    ✈️ {selectedFlight.airline} ({selectedFlight.flight_number}) — {selectedFlight.origin} ➔ {selectedFlight.destination}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeSeatModal}
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    border: isLight ? '1px solid #94a3b8' : '1px solid #475569',
                    background: palette.subPanelBg,
                    color: palette.textPrimary,
                    fontWeight: 'bold',
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>

              {seatError && (
                <div style={{ padding: '10px 14px', borderRadius: '10px', backgroundColor: 'rgba(239, 68, 68, 0.18)', border: '1px solid #ef4444', color: isLight ? '#b91c1c' : '#fca5a5', marginBottom: '16px', fontSize: '0.86rem', fontWeight: '600' }}>
                  ⚠️ {seatError}
                </div>
              )}

              {checkoutStep === 'seats' ? (
                <form onSubmit={handleProceedToPayment}>
                  {seatLoading ? (
                    <div style={{ textAlign: 'center', padding: '50px', fontSize: '1rem' }}>Loading live cabin seat map...</div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: '24px', alignItems: 'start' }}>
                      <div style={{
                        backgroundColor: palette.subPanelBg,
                        border: palette.subPanelBorder,
                        borderRadius: '24px 24px 16px 16px',
                        padding: '20px 18px',
                        textAlign: 'center',
                      }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: '800', letterSpacing: '2px', color: palette.textSecondary, marginBottom: '10px', textTransform: 'uppercase' }}>
                          ▲ Front / Cockpit ▲
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'center', gap: '14px', fontSize: '0.78rem', marginBottom: '16px', flexWrap: 'wrap' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#059669', display: 'inline-block' }} /> Available
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#0284c7', display: 'inline-block' }} /> Selected
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#dc2626', display: 'inline-block' }} /> Booked
                          </span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 42px) 26px repeat(3, 42px)', justifyContent: 'center', gap: '6px', marginBottom: '8px', fontSize: '0.75rem', fontWeight: '800', color: palette.textSecondary }}>
                          <span>A</span><span>B</span><span>C</span>
                          <span></span>
                          <span>D</span><span>E</span><span>F</span>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          {seatRows.map((row, rIdx) => {
                            const leftSeats = row.slice(0, 3);
                            const rightSeats = row.slice(3, 6);
                            const isBusiness = rIdx === 0;
                            const rowPrice = getSeatPrice(selectedFlight, isBusiness ? 'business' : 'economy');

                            return (
                              <div key={rIdx}>
                                <div style={{ fontSize: '0.72rem', fontWeight: '800', marginBottom: '5px', color: isBusiness ? '#38bdf8' : palette.textSecondary }}>
                                  {isBusiness ? `👑 Business Class (${formatPrice(rowPrice)}/seat)` : `💺 Economy Row ${rIdx + 1} (${formatPrice(rowPrice)}/seat)`}
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 42px) 26px repeat(3, 42px)', justifyContent: 'center', gap: '6px', alignItems: 'center' }}>
                                  {leftSeats.map((seat) => {
                                    const isSel = selectedSeatIds.includes(seat.id);
                                    const isBooked = seat.status === 'booked';
                                    return (
                                      <button
                                        key={seat.id}
                                        type="button"
                                        disabled={isBooked}
                                        onClick={() => handleSeatClick(seat)}
                                        style={{
                                          height: '38px',
                                          borderRadius: '8px 8px 4px 4px',
                                          border: isSel ? '2px solid #ffffff' : isBusiness ? '1.5px solid #38bdf8' : '1px solid rgba(148,163,184,0.35)',
                                          backgroundColor: isBooked ? '#dc2626' : isSel ? '#0284c7' : '#059669',
                                          color: '#ffffff',
                                          fontWeight: '800',
                                          fontSize: '0.78rem',
                                          cursor: isBooked ? 'not-allowed' : 'pointer',
                                        }}
                                      >
                                        {seat.seat_number}
                                      </button>
                                    );
                                  })}

                                  <div style={{ fontSize: '0.68rem', fontWeight: '700', opacity: 0.5 }}>{rIdx + 1}</div>

                                  {rightSeats.map((seat) => {
                                    const isSel = selectedSeatIds.includes(seat.id);
                                    const isBooked = seat.status === 'booked';
                                    return (
                                      <button
                                        key={seat.id}
                                        type="button"
                                        disabled={isBooked}
                                        onClick={() => handleSeatClick(seat)}
                                        style={{
                                          height: '38px',
                                          borderRadius: '8px 8px 4px 4px',
                                          border: isSel ? '2px solid #ffffff' : isBusiness ? '1.5px solid #38bdf8' : '1px solid rgba(148,163,184,0.35)',
                                          backgroundColor: isBooked ? '#dc2626' : isSel ? '#0284c7' : '#059669',
                                          color: '#ffffff',
                                          fontWeight: '800',
                                          fontSize: '0.78rem',
                                          cursor: isBooked ? 'not-allowed' : 'pointer',
                                        }}
                                      >
                                        {seat.seat_number}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        <div style={{ backgroundColor: palette.subPanelBg, border: palette.subPanelBorder, borderRadius: '14px', padding: '16px' }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: '800', color: palette.headingAccent, marginBottom: '10px', textTransform: 'uppercase' }}>
                            Passenger Registration Details
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '4px' }}>Full Name *</label>
                                <input required value={passengerName} onChange={(e) => setPassengerName(e.target.value)} style={inputStyle(theme)} />
                              </div>
                              <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '4px' }}>Email Address *</label>
                                <input type="email" required value={passengerEmail} onChange={(e) => setPassengerEmail(e.target.value)} style={inputStyle(theme)} />
                              </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '4px' }}>Passport / NID Number *</label>
                                <input
                                  required
                                  placeholder="e.g., A01234567 / 1998..."
                                  value={passportNid}
                                  onChange={(e) => setPassportNid(e.target.value)}
                                  style={inputStyle(theme)}
                                />
                              </div>
                              <div>
                                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '4px' }}>Contact Number *</label>
                                <input
                                  required
                                  placeholder="e.g., 017XXXXXXXX"
                                  value={passengerPhone}
                                  onChange={(e) => setPassengerPhone(e.target.value)}
                                  style={inputStyle(theme)}
                                />
                              </div>
                            </div>

                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '4px' }}>Emergency Contact (Name & Phone) *</label>
                              <input
                                required
                                placeholder="e.g., Father - 018XXXXXXXX"
                                value={emergencyContact}
                                onChange={(e) => setEmergencyContact(e.target.value)}
                                style={inputStyle(theme)}
                              />
                            </div>

                            <div>
                              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '4px' }}>Checked Baggage Allowance</label>
                              <select
                                value={selectedBaggage.id}
                                onChange={(e) => setSelectedBaggage(BAGGAGE_OPTIONS.find((b) => b.id === e.target.value) || BAGGAGE_OPTIONS[0])}
                                style={inputStyle(theme)}
                              >
                                {BAGGAGE_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label} (+{formatPrice(opt.fee)})
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>

                        <div style={{ backgroundColor: palette.subPanelBg, border: palette.subPanelBorder, borderRadius: '14px', padding: '16px' }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: '800', color: palette.headingAccent, marginBottom: '10px', textTransform: 'uppercase' }}>
                            Booking Summary
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: '6px' }}>
                            <span>Selected Seats ({selectedSeatIds.length}):</span>
                            <strong>
                              {selectedSeatIds.length > 0
                                ? seats.filter((s) => selectedSeatIds.includes(s.id)).map((s) => s.seat_number).join(', ')
                                : 'None'}
                            </strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: '6px' }}>
                            <span>Seat Fare Subtotal:</span>
                            <strong>{formatPrice(calculateSeatSubtotal())}</strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: '10px', paddingBottom: '10px', borderBottom: '1px dashed #64748b' }}>
                            <span>Baggage Fee:</span>
                            <strong>{formatPrice(selectedBaggage.fee)}</strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontWeight: '800' }}>Total Payable:</span>
                            <span style={{ fontSize: '1.35rem', fontWeight: '900', color: palette.priceAccent }}>
                              {formatPrice(calculateSubTotalWithBaggage())}
                            </span>
                          </div>
                        </div>

                        <button
                          type="submit"
                          style={{
                            width: '100%',
                            padding: '13px',
                            borderRadius: '12px',
                            border: 'none',
                            background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
                            color: '#ffffff',
                            fontWeight: '800',
                            fontSize: '0.96rem',
                            cursor: 'pointer',
                          }}
                        >
                          Proceed to Payment Gateway ➔
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              ) : (
                <form onSubmit={handleProcessPaymentAndBook}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: '24px', alignItems: 'start' }}>
                    <div style={{ backgroundColor: palette.subPanelBg, border: palette.subPanelBorder, borderRadius: '14px', padding: '18px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: '800', color: palette.headingAccent, textTransform: 'uppercase' }}>
                          Select Payment Method
                        </span>
                        <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#10b981', background: 'rgba(16, 185, 129, 0.14)', padding: '3px 8px', borderRadius: '999px' }}>
                          🔒 SSL Secured
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                        {['Card', 'Mobile Banking', 'Bank Transfer'].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPaymentMethod(m)}
                            style={{
                              flex: 1,
                              padding: '9px 6px',
                              borderRadius: '8px',
                              border: paymentMethod === m ? '2px solid #0284c7' : '1px solid #64748b',
                              backgroundColor: paymentMethod === m ? '#0284c7' : 'transparent',
                              color: paymentMethod === m ? '#fff' : 'inherit',
                              fontWeight: '700',
                              fontSize: '0.8rem',
                              cursor: 'pointer',
                            }}
                          >
                            {m}
                          </button>
                        ))}
                      </div>

                      {paymentMethod === 'Card' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          <div style={{
                            background: cardBrand.gradient,
                            color: '#ffffff',
                            borderRadius: '14px',
                            padding: '18px 20px',
                            boxShadow: '0 10px 24px rgba(0,0,0,0.35)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '16px',
                            position: 'relative',
                            overflow: 'hidden',
                            transition: 'background 0.3s ease',
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div style={{
                                width: '38px',
                                height: '26px',
                                borderRadius: '5px',
                                background: 'linear-gradient(135deg, #fde68a, #d97706)',
                                border: '1px solid rgba(255,255,255,0.4)',
                              }} />
                              <span style={{
                                fontSize: '1.05rem',
                                fontWeight: '900',
                                letterSpacing: '1.5px',
                                color: cardBrand.badgeColor,
                                fontStyle: cardBrand.name === 'VISA' ? 'italic' : 'normal',
                              }}>
                                {cardBrand.name}
                              </span>
                            </div>

                            <div style={{
                              fontSize: '1.18rem',
                              fontWeight: '700',
                              letterSpacing: '2.5px',
                              fontFamily: 'monospace',
                            }}>
                              {previewCardNumber}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                              <div>
                                <div style={{ fontSize: '0.62rem', opacity: 0.75, textTransform: 'uppercase' }}>Card Holder</div>
                                <div style={{ fontSize: '0.88rem', fontWeight: '700', textTransform: 'uppercase' }}>
                                  {cardHolder.trim() || 'YOUR NAME'}
                                </div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: '0.62rem', opacity: 0.75, textTransform: 'uppercase' }}>Expires</div>
                                <div style={{ fontSize: '0.88rem', fontWeight: '700', fontFamily: 'monospace' }}>
                                  {cardExpiry || 'MM/YY'}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>
                              Card Number * <span style={{ color: '#94a3b8', fontWeight: '500' }}>(4242... Visa, 5100... MC, 3400... AMEX)</span>
                            </label>
                            <input
                              placeholder="1234 5678 9012 3456"
                              value={cardNumber}
                              onChange={(e) => handleCardNumberChange(e.target.value)}
                              style={{ ...inputStyle(theme), fontFamily: 'monospace', letterSpacing: '1px' }}
                            />
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>Card Holder Name *</label>
                            <input
                              placeholder="Card Holder Name"
                              value={cardHolder}
                              onChange={(e) => setCardHolder(e.target.value)}
                              style={inputStyle(theme)}
                            />
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>Expiry Date *</label>
                              <input
                                placeholder="MM/YY"
                                value={cardExpiry}
                                onChange={(e) => handleExpiryChange(e.target.value)}
                                style={{ ...inputStyle(theme), fontFamily: 'monospace' }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>CVV / CVC *</label>
                              <input
                                type="password"
                                maxLength={4}
                                placeholder="•••"
                                value={cardCvv}
                                onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                                style={{ ...inputStyle(theme), fontFamily: 'monospace' }}
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {paymentMethod === 'Mobile Banking' && (() => {
                        const wallet = WALLET_THEMES[mobileWallet] || WALLET_THEMES.bKash;
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{
                              background: wallet.gradient,
                              color: '#ffffff',
                              borderRadius: '14px',
                              padding: '16px 18px',
                              boxShadow: '0 10px 24px rgba(0,0,0,0.28)',
                              transition: 'background 0.3s ease',
                            }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                <span style={{ fontSize: '1.15rem', fontWeight: '900', letterSpacing: '0.5px' }}>
                                  {wallet.label}
                                </span>
                                <span style={{ fontSize: '0.7rem', fontWeight: '800', background: 'rgba(255,255,255,0.22)', padding: '3px 9px', borderRadius: '999px' }}>
                                  {wallet.tag}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.72rem', opacity: 0.85, textTransform: 'uppercase' }}>Wallet Account</div>
                              <div style={{ fontSize: '1.15rem', fontWeight: '800', fontFamily: 'monospace', letterSpacing: '1.5px', marginBottom: '8px' }}>
                                {mobileNumber.trim() || '01XXXXXXXXX'}
                              </div>
                              <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>
                                Merchant: <strong>SkyPulse Airlines Ltd.</strong> • Amount: <strong>{formatPrice(calculateFinalTotal())}</strong>
                              </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                              {Object.keys(WALLET_THEMES).map((wKey) => {
                                const active = mobileWallet === wKey;
                                return (
                                  <button
                                    key={wKey}
                                    type="button"
                                    onClick={() => setMobileWallet(wKey)}
                                    style={{
                                      padding: '8px 4px',
                                      borderRadius: '8px',
                                      border: active ? '2px solid #fff' : '1px solid #64748b',
                                      background: active ? WALLET_THEMES[wKey].gradient : 'transparent',
                                      color: active ? '#fff' : palette.textPrimary,
                                      fontWeight: '800',
                                      fontSize: '0.78rem',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {wKey}
                                  </button>
                                );
                              })}
                            </div>

                            <div>
                              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>
                                Your {mobileWallet} Account Number *
                              </label>
                              <input
                                placeholder="01XXXXXXXXX"
                                value={mobileNumber}
                                onChange={(e) => setMobileNumber(e.target.value.replace(/[^\d]/g, '').slice(0, 11))}
                                style={{ ...inputStyle(theme), fontFamily: 'monospace', letterSpacing: '1px' }}
                              />
                            </div>

                            <div>
                              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>
                                {mobileWallet} PIN / Verification Code *
                              </label>
                              <input
                                type="password"
                                maxLength={5}
                                placeholder="•••••"
                                value={mobilePin}
                                onChange={(e) => setMobilePin(e.target.value.replace(/\D/g, ''))}
                                style={{ ...inputStyle(theme), fontFamily: 'monospace', letterSpacing: '3px' }}
                              />
                            </div>
                          </div>
                        );
                      })()}

                      {paymentMethod === 'Bank Transfer' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          <div style={{
                            background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
                            color: '#ffffff',
                            borderRadius: '14px',
                            padding: '16px 18px',
                            boxShadow: '0 10px 24px rgba(0,0,0,0.28)',
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                              <span style={{ fontSize: '0.92rem', fontWeight: '800', color: '#93c5fd' }}>
                                🏦 Instant Bank Checkout
                              </span>
                              <span style={{ fontSize: '0.68rem', fontWeight: '700', background: 'rgba(16,185,129,0.25)', color: '#6ee7b7', padding: '2px 8px', borderRadius: '999px' }}>
                                NPSB / BEFTN
                              </span>
                            </div>
                            <div style={{ fontSize: '0.88rem', fontWeight: '800', marginBottom: '4px' }}>{bankName}</div>
                            <div style={{ fontSize: '0.95rem', fontFamily: 'monospace', letterSpacing: '1px', opacity: 0.9 }}>
                              A/C: {bankAccount.trim() || '•••• •••• ••••'}
                            </div>
                            <div style={{ fontSize: '0.74rem', opacity: 0.8, marginTop: '8px' }}>
                              Payee: <strong>SkyPulse Airlines Ltd.</strong> • Amount: <strong>{formatPrice(calculateFinalTotal())}</strong>
                            </div>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>Select Bank *</label>
                            <select value={bankName} onChange={(e) => setBankName(e.target.value)} style={inputStyle(theme)}>
                              {BANK_LIST.map((b) => (
                                <option key={b} value={b}>{b}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: '700', marginBottom: '4px' }}>Account / Routing Number *</label>
                            <input
                              placeholder="Enter your bank account number"
                              value={bankAccount}
                              onChange={(e) => setBankAccount(e.target.value)}
                              style={{ ...inputStyle(theme), fontFamily: 'monospace' }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      <div style={{ backgroundColor: palette.subPanelBg, border: palette.subPanelBorder, borderRadius: '14px', padding: '18px' }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: '800', color: palette.headingAccent, marginBottom: '10px', textTransform: 'uppercase' }}>
                          Promo Code & Itemized Summary
                        </div>

                        <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                          <input
                            placeholder="Enter promo code"
                            value={promoInput}
                            onChange={(e) => setPromoInput(e.target.value)}
                            style={inputStyle(theme)}
                          />
                          {appliedPromo ? (
                            <button type="button" onClick={handleRemovePromo} style={{ padding: '0 12px', borderRadius: '8px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', fontWeight: '700', cursor: 'pointer' }}>
                              Remove
                            </button>
                          ) : (
                            <button type="button" onClick={handleApplyPromo} style={{ padding: '0 14px', borderRadius: '8px', border: 'none', background: '#059669', color: '#fff', fontWeight: '700', cursor: 'pointer' }}>
                              Apply
                            </button>
                          )}
                        </div>
                        {promoMessage && <div style={{ fontSize: '0.78rem', marginBottom: '12px', fontWeight: '600' }}>{promoMessage}</div>}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '0.86rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: palette.textSecondary }}>Seat Fare ({selectedSeatIds.length} Seat{selectedSeatIds.length > 1 ? 's' : ''}):</span>
                            <strong>{formatPrice(calculateSeatSubtotal())}</strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: palette.textSecondary }}>Baggage Allowance ({selectedBaggage.id}):</span>
                            <strong>{formatPrice(selectedBaggage.fee)}</strong>
                          </div>
                          {appliedPromo && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#10b981' }}>
                              <span>Promo Discount ({appliedPromo.code}):</span>
                              <strong>- {formatPrice(calculateDiscount())}</strong>
                            </div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: palette.textSecondary }}>Taxes & Fees:</span>
                            <strong style={{ color: '#10b981' }}>Included</strong>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', paddingTop: '12px', borderTop: '1px dashed #64748b' }}>
                          <span style={{ fontWeight: '800', fontSize: '0.96rem' }}>Net Payable:</span>
                          <span style={{ fontSize: '1.45rem', fontWeight: '900', color: '#10b981' }}>
                            {formatPrice(calculateFinalTotal())}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '10px' }}>
                        <button
                          type="button"
                          disabled={bookingLoading}
                          onClick={() => setCheckoutStep('seats')}
                          style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid #64748b', background: 'transparent', color: 'inherit', fontWeight: '700', cursor: bookingLoading ? 'not-allowed' : 'pointer' }}
                        >
                          ← Back to Seats
                        </button>
                        <button
                          type="submit"
                          disabled={bookingLoading}
                          style={{
                            flex: 2,
                            padding: '12px',
                            borderRadius: '10px',
                            border: 'none',
                            background: bookingLoading ? '#059669' : 'linear-gradient(135deg, #059669, #10b981)',
                            color: '#fff',
                            fontWeight: '800',
                            fontSize: '0.92rem',
                            cursor: bookingLoading ? 'wait' : 'pointer',
                            boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                          }}
                        >
                          {bookingLoading ? (paymentStatusText || 'Processing...') : `Pay ${formatPrice(calculateFinalTotal())} & Issue Ticket`}
                        </button>
                      </div>

                      <div style={{ textAlign: 'center', fontSize: '0.75rem', color: palette.textSecondary, marginTop: '2px' }}>
                        🔒 <strong>256-bit SSL Encrypted</strong> • Secured by SkyPulse Pay
                      </div>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}

      <AccountDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={user}
        onUserUpdate={onUserUpdate}
        theme={theme}
        onLogout={onLogout}
      />
    </div>
  );
}

function tabButtonStyle(active, isLight) {
  return {
    padding: '10px 18px',
    borderRadius: '12px',
    border: active ? '2px solid #0284c7' : isLight ? '1.5px solid #94a3b8' : '1px solid #334155',
    backgroundColor: active ? '#0284c7' : isLight ? '#f8fafc' : '#0f172a',
    color: active ? '#ffffff' : isLight ? '#0f172a' : '#f8fafc',
    fontWeight: '800',
    fontSize: '0.9rem',
    cursor: 'pointer',
  };
}

function inputStyle(theme) {
  const isLight = theme === 'light';
  return {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    border: isLight ? '1.5px solid #94a3b8' : '1px solid #475569',
    backgroundColor: isLight ? '#ffffff' : '#1e293b',
    color: isLight ? '#0f172a' : '#f8fafc',
    fontSize: '0.9rem',
    outline: 'none',
    boxSizing: 'border-box',
  };
}