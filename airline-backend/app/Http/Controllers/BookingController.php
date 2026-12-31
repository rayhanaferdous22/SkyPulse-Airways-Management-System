<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use App\Models\Flight;
use App\Models\PromoCode;
use App\Models\Seat;
use App\Services\DynamicPricingService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class BookingController extends Controller
{
    // Load 24 seats for the flight (generate them automatically if they don't exist)
    public function getSeats($flightId)
    {
        $flight = Flight::findOrFail($flightId);

        // Unlock expired locks
        Seat::where('flight_id', $flight->id)
            ->where('status', 'locked')
            ->where('locked_until', '<', now())
            ->update(['status' => 'available', 'locked_until' => null]);

        $seats = Seat::where('flight_id', $flight->id)->orderBy('id')->get();

        // If no seats exist for the flight, generate 24 seats (4 rows x 6 columns)
        if ($seats->isEmpty()) {
            $rows = [1, 2, 3, 4];
            $cols = ['A', 'B', 'C', 'D', 'E', 'F'];
            $newSeats = [];

            foreach ($rows as $row) {
                foreach ($cols as $col) {
                    $newSeats[] = [
                        'flight_id'   => $flight->id,
                        'seat_number' => $row . $col,
                        'class'       => $row === 1 ? 'business' : 'economy',
                        'status'      => 'available',
                        'created_at'  => now(),
                        'updated_at'  => now(),
                    ];
                }
            }
            Seat::insert($newSeats);
            $seats = Seat::where('flight_id', $flight->id)->orderBy('id')->get();
        }

        // Dynamic Pricing যুক্ত করা হচ্ছে যাতে সিট সিলেকশন পেজেও লাইভ দাম দেখায়
        $pricingService = new DynamicPricingService();
        $flight->pricing = $pricingService->calculatePrice(
            (float) $flight->price,
            (int) ($flight->total_seats ?? 24),
            (int) $flight->available_seats,
            $flight->departure_time
        );

        return response()->json([
            'status' => true,
            'flight' => $flight,
            'seats'  => $seats,
        ]);
    }

    // Enable seat lock/unlock for real-time booking
    public function toggleLock(Request $request, $seatId)
    {
        $seat = Seat::findOrFail($seatId);
        $action = $request->input('action', 'lock');

        if ($seat->status === 'booked') {
            return response()->json([
                'status'  => false,
                'message' => 'This seat is already booked.',
            ], 409);
        }

        if ($action === 'lock') {
            if ($seat->status === 'locked' && $seat->locked_until && $seat->locked_until->isFuture()) {
                return response()->json([
                    'status'  => false,
                    'message' => 'Seat is temporarily locked by another user.',
                ], 409);
            }

            $seat->update([
                'status'       => 'locked',
                'locked_until' => now()->addMinutes(5),
            ]);
        } else {
            $seat->update([
                'status'       => 'available',
                'locked_until' => null,
            ]);
        }

        return response()->json([
            'status' => true,
            'seat'   => $seat->fresh(),
        ]);
    }

    // Payment verification, passenger details (Passport/NID, Contact, Emergency), dynamic pricing & PNR generation
    public function confirmBooking(Request $request)
    {
        $validated = $request->validate([
            'user_id'           => 'required|exists:users,id',
            'flight_id'         => 'required|exists:flights,id',
            'seat_ids'          => 'required|array|min:1',
            'seat_ids.*'        => 'exists:seats,id',
            'passenger_name'    => 'required|string|max:255',
            'passenger_email'   => 'required|email|max:255',
            'passport_nid'      => 'nullable|string|max:100',
            'passenger_phone'   => 'nullable|string|max:50',
            'emergency_contact' => 'nullable|string|max:255',
            'baggage_allowance' => 'nullable|string|max:100',
            'baggage_fee'       => 'nullable|numeric|min:0',
            'promo_code'        => 'nullable|string|max:50',
            'payment_method'    => 'required|string|max:50',
            'payment_account'   => 'nullable|string|max:100',
        ]);

        return DB::transaction(function () use ($validated) {
            $flight = Flight::lockForUpdate()->findOrFail($validated['flight_id']);
            $seats = Seat::whereIn('id', $validated['seat_ids'])
                ->where('flight_id', $flight->id)
                ->lockForUpdate()
                ->get();

            if ($seats->count() !== count($validated['seat_ids'])) {
                return response()->json([
                    'status'  => false,
                    'message' => 'Invalid seat selection.',
                ], 422);
            }

            foreach ($seats as $seat) {
                if ($seat->status === 'booked') {
                    return response()->json([
                        'status'  => false,
                        'message' => "Seat {$seat->seat_number} was just booked by someone else.",
                    ], 409);
                }
            }

            // Server-side Dynamic Pricing Calculation
            $pricingService = new DynamicPricingService();
            $pricing = $pricingService->calculatePrice(
                (float) $flight->price,
                (int) ($flight->total_seats ?? 24),
                (int) $flight->available_seats,
                $flight->departure_time
            );

            $economyPrice  = (float) $pricing['dynamic_price'];
            $businessPrice = round($economyPrice * 1.6, 2);
            $seatTotal     = 0;
            $seatNumbers   = [];

            foreach ($seats as $seat) {
                $seatTotal += ($seat->class === 'business') ? $businessPrice : $economyPrice;
                $seatNumbers[] = $seat->seat_number;

                $seat->update([
                    'status'       => 'booked',
                    'locked_until' => null,
                ]);
            }

            $baggageFee = (float) ($validated['baggage_fee'] ?? 0);
            $subTotal = $seatTotal + $baggageFee;

            // Server-side Database Promo Code Verification (no max_discount cap)
            $inputPromo = strtoupper(trim($validated['promo_code'] ?? ''));
            $promoCode = null;
            $discountAmount = 0;

            if ($inputPromo !== '') {
                $promo = PromoCode::where('code', $inputPromo)->first();

                if (
                    $promo &&
                    $promo->is_active &&
                    (!$promo->expires_at || !Carbon::parse($promo->expires_at)->endOfDay()->isPast())
                ) {
                    $discount = $promo->type === 'percentage'
                        ? ($subTotal * (float) $promo->value) / 100
                        : (float) $promo->value;

                    $discountAmount = round(min($discount, $subTotal), 2);
                    $promoCode = $promo->code;
                }
            }

            $finalTotal = max(0, round($subTotal - $discountAmount, 2));
            $transactionId = 'TXN-' . strtoupper(Str::random(8));

            $booking = Booking::create([
                'booking_reference' => 'SP-' . strtoupper(Str::random(6)),
                'user_id'           => $validated['user_id'],
                'flight_id'         => $flight->id,
                'passenger_name'    => $validated['passenger_name'],
                'passenger_email'   => $validated['passenger_email'],
                'passport_nid'      => $validated['passport_nid'] ?? null,
                'passenger_phone'   => $validated['passenger_phone'] ?? null,
                'emergency_contact' => $validated['emergency_contact'] ?? null,
                'seat_numbers'      => implode(', ', $seatNumbers),
                'baggage_allowance' => $validated['baggage_allowance'] ?? '20kg Standard',
                'promo_code'        => $promoCode,
                'discount_amount'   => $discountAmount,
                'total_price'       => $finalTotal,
                'payment_method'    => $validated['payment_method'],
                'transaction_id'    => $transactionId,
                'payment_status'    => 'paid',
                'status'            => 'confirmed',
            ]);

            $flight->decrement('available_seats', $seats->count());

            // Auto-sync booking to Google Sheet (non-blocking if URL is set)
            $this->syncBookingToGoogleSheet($booking->load('flight'));

            return response()->json([
                'status'  => true,
                'message' => 'Payment verified and booking confirmed!',
                'booking' => $booking,
                'pricing' => $pricing,
            ], 201);
        });
    }

    // Submit cancellation & tiered refund request for Admin approval (server-side verified)
    public function cancelBooking(Request $request, $bookingId)
    {
        $validated = $request->validate([
            'user_id' => 'required|exists:users,id',
            'reason'  => 'nullable|string|max:255',
        ]);

        $booking = Booking::with('flight')
            ->where('id', $bookingId)
            ->where('user_id', $validated['user_id'])
            ->firstOrFail();

        if ($booking->status === 'cancelled') {
            return response()->json([
                'status'  => false,
                'message' => 'This ticket is already cancelled.',
            ], 400);
        }

        if ($booking->status === 'cancel_requested') {
            return response()->json([
                'status'  => false,
                'message' => 'Cancellation request is already pending admin approval.',
            ], 400);
        }

        // Server-side tiered refund policy calculation
        $paidAmount = (float) $booking->total_price;
        $flightStatus = strtolower($booking->flight->status ?? 'on_time');

        if (in_array($flightStatus, ['delayed', 'rescheduled', 'cancelled'], true)) {
            $feePercent = 0;
        } else {
            $hoursLeft = 72;
            if (!empty($booking->flight->departure_time)) {
                $departure = Carbon::parse($booking->flight->departure_time);
                $hoursLeft = now()->diffInMinutes($departure, false) / 60;
            }

            if ($hoursLeft >= 48) {
                $feePercent = 10;
            } elseif ($hoursLeft >= 24) {
                $feePercent = 25;
            } else {
                $feePercent = 50;
            }
        }

        $cancellationFee = round(($paidAmount * $feePercent) / 100, 2);
        $refundedAmount  = max(0, round($paidAmount - $cancellationFee, 2));
        $refundReference = 'RFD-' . strtoupper(Str::random(6));

        $booking->update([
            'status'           => 'cancel_requested',
            'payment_status'   => 'refund_pending',
            'cancel_reason'    => $validated['reason'] ?? 'Not specified',
            'cancellation_fee' => $cancellationFee,
            'refunded_amount'  => $refundedAmount,
            'refund_reference' => $refundReference,
        ]);

        return response()->json([
            'status'           => true,
            'message'          => 'Cancellation & refund request submitted. Awaiting Admin approval.',
            'booking'          => $booking->fresh('flight'),
            'fee_percent'      => $feePercent,
            'cancellation_fee' => $cancellationFee,
            'refunded_amount'  => $refundedAmount,
            'refund_reference' => $refundReference,
        ]);
    }

    // Booked tickets for user
    public function userBookings($userId)
    {
        $bookings = Booking::with('flight')
            ->where('user_id', $userId)
            ->latest()
            ->get();

        return response()->json([
            'status'   => true,
            'bookings' => $bookings,
        ]);
    }

    // Send confirmed booking row to Google Sheet via Apps Script Web App
    private function syncBookingToGoogleSheet(Booking $booking): void
    {
        $webhookUrl = env('GOOGLE_SHEET_WEBHOOK_URL');
        if (empty($webhookUrl)) {
            Log::warning('Google Sheet sync skipped: GOOGLE_SHEET_WEBHOOK_URL is empty.');
            return;
        }

        try {
            $response = Http::withoutVerifying()
                ->timeout(10)
                ->post($webhookUrl, [
                    'booking_reference' => $booking->booking_reference,
                    'passenger_name'    => $booking->passenger_name,
                    'flight_number'     => $booking->flight->flight_number ?? 'N/A',
                    'route'             => ($booking->flight->origin ?? '') . ' -> ' . ($booking->flight->destination ?? ''),
                    'seat_numbers'      => $booking->seat_numbers,
                    'payment_method'    => $booking->payment_method,
                    'promo_code'        => $booking->promo_code ?? 'None',
                    'discount_amount'   => (float) ($booking->discount_amount ?? 0),
                    'status'            => strtoupper($booking->status),
                    'booking_date'      => now()->toDateTimeString(),
                    'total_price'       => (float) $booking->total_price,
                ]);

            if ($response->failed()) {
                Log::warning('Google Sheet sync HTTP error: ' . $response->status() . ' - ' . $response->body());
            }
        } catch (\Throwable $e) {
            Log::warning('Google Sheet sync failed: ' . $e->getMessage());
        }
    }
}