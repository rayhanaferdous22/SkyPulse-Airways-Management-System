<?php

namespace App\Http\Controllers;

use App\Models\Airport;
use App\Models\Booking;
use App\Models\FailedTransaction;
use App\Models\Flight;
use App\Models\Seat;
use App\Models\User;
use App\Services\GoogleSheetService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AdminController extends Controller
{
    /**
     * Helper: Parse datetime safely into MySQL format (Y-m-d H:i:s)
     */
    private function formatDateTime($value): string
    {
        try {
            return Carbon::createFromFormat('d/m/Y h:iA', trim($value))->format('Y-m-d H:i:s');
        } catch (\Exception $e) {
            return Carbon::parse($value)->format('Y-m-d H:i:s');
        }
    }

    /**
     * 1. Executive Analytics & Financial Overview
     */
    public function analytics()
    {
        $totalRevenue = (float) Booking::where('status', 'confirmed')->sum('total_price');
        $totalRefunded = (float) Booking::where('status', 'cancelled')
            ->sum(DB::raw('CASE WHEN refunded_amount > 0 OR cancellation_fee > 0 THEN refunded_amount ELSE total_price END'));
        $totalCancellationFees = (float) Booking::where('status', 'cancelled')->sum('cancellation_fee');
        $confirmedCount = Booking::where('status', 'confirmed')->count();
        $pendingRefundCount = Booking::where('status', 'cancel_requested')->count();

        $dailySales = Booking::where('status', 'confirmed')
            ->select(
                DB::raw('DATE(created_at) as date'),
                DB::raw('SUM(total_price) as revenue'),
                DB::raw('COUNT(*) as tickets')
            )
            ->groupBy(DB::raw('DATE(created_at)'))
            ->orderBy('date', 'desc')
            ->limit(10)
            ->get();

        $airlineSales = Booking::join('flights', 'bookings.flight_id', '=', 'flights.id')
            ->where('bookings.status', 'confirmed')
            ->select(
                'flights.airline',
                DB::raw('COUNT(bookings.id) as total_tickets'),
                DB::raw('SUM(bookings.total_price) as revenue')
            )
            ->groupBy('flights.airline')
            ->orderByDesc('revenue')
            ->get();

        $routeSales = Booking::join('flights', 'bookings.flight_id', '=', 'flights.id')
            ->where('bookings.status', 'confirmed')
            ->select(
                'flights.origin',
                'flights.destination',
                DB::raw('COUNT(bookings.id) as total_tickets'),
                DB::raw('SUM(bookings.total_price) as revenue')
            )
            ->groupBy('flights.origin', 'flights.destination')
            ->orderByDesc('revenue')
            ->get();

        return response()->json([
            'status' => true,
            'overview' => [
                'total_revenue'           => $totalRevenue,
                'total_refunded'          => $totalRefunded,
                'total_cancellation_fees' => $totalCancellationFees,
                'confirmed_count'         => $confirmedCount,
                'pending_refund_count'    => $pendingRefundCount,
                'total_flights'           => Flight::count(),
                'total_users'             => User::count(),
            ],
            'daily_sales'   => $dailySales,
            'airline_sales' => $airlineSales,
            'route_sales'   => $routeSales,
        ]);
    }

    /**
     * 2. List All Scheduled Flights
     */
    public function getFlights()
    {
        $flights = Flight::orderBy('departure_time', 'asc')->get();
        return response()->json([
            'status'  => true,
            'flights' => $flights,
        ]);
    }

    /**
     * 3. Add New Flight + Auto-Generate 24 Cabin Seats
     */
    public function storeFlight(Request $request)
    {
        $validated = $request->validate([
            'flight_number'     => 'required|string|max:50|unique:flights,flight_number',
            'airline'           => 'required|string|max:120',
            'origin'            => 'required|string|max:120',
            'destination'       => 'required|string|max:120',
            'departure_time'    => 'required|string',
            'arrival_time'      => 'required|string',
            'price'             => 'required|numeric|min:1',
            'business_price'    => 'nullable|numeric|min:1',
            'first_class_price' => 'nullable|numeric|min:1',
        ]);

        try {
            $departureTime = $this->formatDateTime($validated['departure_time']);
            $arrivalTime = $this->formatDateTime($validated['arrival_time']);
        } catch (\Exception $e) {
            return response()->json([
                'status'  => false,
                'message' => 'Invalid date format for departure or arrival time.',
            ], 422);
        }

        if (Carbon::parse($arrivalTime)->lte(Carbon::parse($departureTime))) {
            return response()->json([
                'status'  => false,
                'message' => 'Arrival time must be after departure time.',
            ], 422);
        }

        $ecoPrice = (float) $validated['price'];
        $busPrice = isset($validated['business_price']) && $validated['business_price'] !== ''
            ? (float) $validated['business_price']
            : round($ecoPrice * 1.6);
        $firstPrice = isset($validated['first_class_price']) && $validated['first_class_price'] !== ''
            ? (float) $validated['first_class_price']
            : round($ecoPrice * 2.4);

        $flight = DB::transaction(function () use ($validated, $departureTime, $arrivalTime, $ecoPrice, $busPrice, $firstPrice) {
            $newFlight = Flight::create([
                'flight_number'     => strtoupper(trim($validated['flight_number'])),
                'airline'           => trim($validated['airline']),
                'origin'            => trim($validated['origin']),
                'destination'       => trim($validated['destination']),
                'departure_time'    => $departureTime,
                'arrival_time'      => $arrivalTime,
                'price'             => $ecoPrice,
                'business_price'    => $busPrice,
                'first_class_price' => $firstPrice,
                'available_seats'   => 24,
                'status'            => 'on_time',
            ]);

            $cols = ['A', 'B', 'C', 'D', 'E', 'F'];
            for ($row = 1; $row <= 4; $row++) {
                foreach ($cols as $col) {
                    Seat::create([
                        'flight_id'   => $newFlight->id,
                        'seat_number' => $row . $col,
                        'class'       => $row === 1 ? 'business' : 'economy',
                        'status'      => 'available',
                    ]);
                }
            }

            return $newFlight;
        });

        return response()->json([
            'status'  => true,
            'message' => "Flight {$flight->flight_number} scheduled with 24 seats.",
            'flight'  => $flight,
        ]);
    }

    /**
     * 4. Update Existing Flight & Class Fares
     */
    public function updateFlight(Request $request, $id)
    {
        $flight = Flight::find($id);
        if (!$flight) {
            return response()->json(['status' => false, 'message' => 'Flight not found.'], 404);
        }

        $validated = $request->validate([
            'flight_number'     => 'required|string|max:50|unique:flights,flight_number,' . $flight->id,
            'airline'           => 'required|string|max:120',
            'origin'            => 'required|string|max:120',
            'destination'       => 'required|string|max:120',
            'departure_time'    => 'required|string',
            'arrival_time'      => 'required|string',
            'price'             => 'required|numeric|min:1',
            'business_price'    => 'nullable|numeric|min:1',
            'first_class_price' => 'nullable|numeric|min:1',
        ]);

        try {
            $departureTime = $this->formatDateTime($validated['departure_time']);
            $arrivalTime = $this->formatDateTime($validated['arrival_time']);
        } catch (\Exception $e) {
            return response()->json([
                'status'  => false,
                'message' => 'Invalid date format for departure or arrival time.',
            ], 422);
        }

        if (Carbon::parse($arrivalTime)->lte(Carbon::parse($departureTime))) {
            return response()->json([
                'status'  => false,
                'message' => 'Arrival time must be after departure time.',
            ], 422);
        }

        $ecoPrice = (float) $validated['price'];
        $busPrice = isset($validated['business_price']) && $validated['business_price'] !== ''
            ? (float) $validated['business_price']
            : round($ecoPrice * 1.6);
        $firstPrice = isset($validated['first_class_price']) && $validated['first_class_price'] !== ''
            ? (float) $validated['first_class_price']
            : round($ecoPrice * 2.4);

        $flight->update([
            'flight_number'     => strtoupper(trim($validated['flight_number'])),
            'airline'           => trim($validated['airline']),
            'origin'            => trim($validated['origin']),
            'destination'       => trim($validated['destination']),
            'departure_time'    => $departureTime,
            'arrival_time'      => $arrivalTime,
            'price'             => $ecoPrice,
            'business_price'    => $busPrice,
            'first_class_price' => $firstPrice,
        ]);

        return response()->json([
            'status'  => true,
            'message' => "Flight {$flight->flight_number} updated successfully.",
            'flight'  => $flight,
        ]);
    }

    /**
     * 4B. Update Flight Status: Delay / Reschedule / On Time
     */
    public function updateFlightStatus(Request $request, $id)
    {
        $flight = Flight::find($id);
        if (!$flight) {
            return response()->json(['status' => false, 'message' => 'Flight not found.'], 404);
        }

        $validated = $request->validate([
            'status'         => 'required|in:on_time,delayed,rescheduled,cancelled',
            'delay_reason'   => 'nullable|string|max:255',
            'departure_time' => 'nullable|string',
            'arrival_time'   => 'nullable|string',
        ]);

        $newStatus = $validated['status'];
        $updateData = [
            'status'       => $newStatus,
            'delay_reason' => $validated['delay_reason'] ?? null,
        ];

        // If delaying or rescheduling, save original times once and apply new schedule
        if (in_array($newStatus, ['delayed', 'rescheduled']) && !empty($validated['departure_time']) && !empty($validated['arrival_time'])) {
            try {
                $newDep = $this->formatDateTime($validated['departure_time']);
                $newArr = $this->formatDateTime($validated['arrival_time']);
            } catch (\Exception $e) {
                return response()->json([
                    'status'  => false,
                    'message' => 'Invalid date format for new departure or arrival time.',
                ], 422);
            }

            if (Carbon::parse($newArr)->lte(Carbon::parse($newDep))) {
                return response()->json([
                    'status'  => false,
                    'message' => 'New arrival time must be after new departure time.',
                ], 422);
            }

            if (!$flight->original_departure_time) {
                $updateData['original_departure_time'] = $flight->departure_time;
                $updateData['original_arrival_time'] = $flight->arrival_time;
            }

            $updateData['departure_time'] = $newDep;
            $updateData['arrival_time'] = $newArr;
        }

        if ($newStatus === 'on_time') {
            $updateData['delay_reason'] = null;
        }

        $flight->update($updateData);

        $affectedCount = Booking::where('flight_id', $flight->id)
            ->whereIn('status', ['confirmed', 'cancel_requested'])
            ->count();

        return response()->json([
            'status'            => true,
            'message'           => "Flight {$flight->flight_number} marked as " . strtoupper(str_replace('_', ' ', $newStatus)) . ". {$affectedCount} booked ticket(s) synced automatically.",
            'flight'            => $flight->fresh(),
            'affected_bookings' => $affectedCount,
        ]);
    }

    /**
     * 4C. Cancel Flight & Auto-Refund All Active Bookings (100% Free Refund)
     */
    public function cancelFlightAndRefund(Request $request, $id)
    {
        $flight = Flight::find($id);
        if (!$flight) {
            return response()->json(['status' => false, 'message' => 'Flight not found.'], 404);
        }

        $reason = trim((string) $request->input('delay_reason', 'Operational cancellation by airline'));

        $refundedCount = 0;
        $refundedTotal = 0.0;
        $syncedBookings = [];

        DB::transaction(function () use ($flight, $reason, &$refundedCount, &$refundedTotal, &$syncedBookings) {
            $activeBookings = Booking::where('flight_id', $flight->id)
                ->whereIn('status', ['confirmed', 'cancel_requested'])
                ->get();

            $refundedCount = $activeBookings->count();
            $refundedTotal = (float) $activeBookings->sum('total_price');

            foreach ($activeBookings as $booking) {
                $refundRef = $booking->refund_reference ?: ('RFD-' . strtoupper(Str::random(6)));
                $booking->update([
                    'status'           => 'cancelled',
                    'payment_status'   => 'refunded',
                    'cancel_reason'    => $reason,
                    'cancellation_fee' => 0,
                    'refunded_amount'  => (float) $booking->total_price,
                    'refund_reference' => $refundRef,
                ]);
                $syncedBookings[] = $booking->fresh();
            }

            Seat::where('flight_id', $flight->id)->update([
                'status'       => 'available',
                'locked_until' => null,
            ]);

            $flight->update([
                'status'          => 'cancelled',
                'delay_reason'    => $reason,
                'available_seats' => 24,
            ]);
        });

        foreach ($syncedBookings as $booking) {
            GoogleSheetService::syncBooking($booking);
        }

        return response()->json([
            'status'         => true,
            'message'        => "Flight {$flight->flight_number} cancelled. {$refundedCount} booking(s) auto-refunded 100% (৳" . number_format($refundedTotal) . ").",
            'refunded_count' => $refundedCount,
            'refunded_total' => $refundedTotal,
            'flight'         => $flight->fresh(),
        ]);
    }

    /**
     * 5. Delete Flight Safely (Blocks direct delete if active bookings exist)
     */
    public function deleteFlight($id)
    {
        $flight = Flight::find($id);
        if (!$flight) {
            return response()->json([
                'status'  => false,
                'message' => 'Flight not found or already deleted.',
            ], 404);
        }

        $activeBookings = Booking::where('flight_id', $flight->id)
            ->whereIn('status', ['confirmed', 'cancel_requested'])
            ->count();

        if ($activeBookings > 0) {
            return response()->json([
                'status'  => false,
                'message' => "Cannot delete {$flight->flight_number}: {$activeBookings} active booking(s) exist. Please Reschedule, Delay, or use 'Cancel & Auto-Refund' instead.",
            ], 409);
        }

        $flightNumber = $flight->flight_number;

        DB::transaction(function () use ($flight) {
            Seat::where('flight_id', $flight->id)->delete();
            Booking::where('flight_id', $flight->id)->delete();
            $flight->delete();
        });

        return response()->json([
            'status'  => true,
            'message' => "Flight {$flightNumber} deleted permanently.",
        ]);
    }

    /**
     * 6. Register New Airport
     */
    public function storeAirport(Request $request)
    {
        $validated = $request->validate([
            'name'    => 'required|string|max:150',
            'code'    => 'required|string|max:10|unique:airports,code',
            'city'    => 'required|string|max:100',
            'country' => 'required|string|max:100',
        ]);

        $airport = Airport::create([
            'name'    => trim($validated['name']),
            'code'    => strtoupper(trim($validated['code'])),
            'city'    => trim($validated['city']),
            'country' => trim($validated['country']),
        ]);

        return response()->json([
            'status'  => true,
            'message' => 'Airport registered successfully.',
            'airport' => $airport,
        ]);
    }

    /**
     * 7. List All Bookings (with User & Flight relations)
     */
    public function getBookings()
    {
        $bookings = Booking::with(['user', 'flight'])
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json([
            'status'   => true,
            'bookings' => $bookings,
        ]);
    }

    /**
     * 8. Approve Refund Request -> Marks booking cancelled, saves exact refund & restores seats
     */
    public function approveRefund($id)
    {
        $booking = Booking::with('flight')->find($id);
        if (!$booking) {
            return response()->json(['status' => false, 'message' => 'Booking not found.'], 404);
        }

        if ($booking->status === 'cancelled') {
            return response()->json(['status' => false, 'message' => 'Refund already processed.'], 400);
        }

        $refundedAmount = ((float) $booking->refunded_amount > 0 || (float) $booking->cancellation_fee > 0)
            ? (float) $booking->refunded_amount
            : (float) $booking->total_price;
        $cancellationFee = (float) ($booking->cancellation_fee ?? 0);
        $refundRef = $booking->refund_reference ?: ('RFD-' . strtoupper(Str::random(6)));

        DB::transaction(function () use ($booking, $refundedAmount, $cancellationFee, $refundRef) {
            $seatList = array_filter(array_map('trim', explode(',', (string) $booking->seat_numbers)));

            if (!empty($seatList)) {
                Seat::where('flight_id', $booking->flight_id)
                    ->whereIn('seat_number', $seatList)
                    ->update(['status' => 'available']);
            }

            if ($booking->flight) {
                $restoredCount = count($seatList) > 0 ? count($seatList) : 1;
                $newSeats = min(24, (int) $booking->flight->available_seats + $restoredCount);
                $booking->flight->update(['available_seats' => $newSeats]);
            }

            $booking->update([
                'status'           => 'cancelled',
                'payment_status'   => 'refunded',
                'cancellation_fee' => $cancellationFee,
                'refunded_amount'  => $refundedAmount,
                'refund_reference' => $refundRef,
            ]);
        });

        GoogleSheetService::syncBooking($booking->fresh());

        return response()->json([
            'status'           => true,
            'message'          => "Refund approved for PNR {$booking->booking_reference} (Ref: {$refundRef}, Refunded: ৳" . number_format($refundedAmount, 2) . ", Fee: ৳" . number_format($cancellationFee, 2) . "). Seats restored.",
            'refund_reference' => $refundRef,
            'refunded_amount'  => $refundedAmount,
            'cancellation_fee' => $cancellationFee,
        ]);
    }

    /**
     * 9. Reject Refund Request -> Keeps booking confirmed, saves reject_reason & resets refund fields
     */
    public function rejectRefund(Request $request, $id)
    {
        $booking = Booking::find($id);
        if (!$booking) {
            return response()->json(['status' => false, 'message' => 'Booking not found.'], 404);
        }

        $reason = trim((string) $request->input('reason', 'Declined by Admin.'));
        if ($reason === '') {
            $reason = 'Declined by Admin.';
        }

        $booking->update([
            'status'           => 'confirmed',
            'payment_status'   => 'paid',
            'reject_reason'    => $reason,
            'cancel_reason'    => null,
            'cancellation_fee' => 0,
            'refunded_amount'  => 0,
            'refund_reference' => null,
        ]);

        GoogleSheetService::syncBooking($booking->fresh());

        return response()->json([
            'status'  => true,
            'message' => "Cancellation request rejected for PNR {$booking->booking_reference}. Ticket remains confirmed.",
            'booking' => $booking->fresh(),
        ]);
    }

    /**
     * 10. List All Users & Toggle Admin/User Role
     */
    public function getUsers()
    {
        $users = User::orderBy('created_at', 'desc')->get();
        return response()->json([
            'status' => true,
            'users'  => $users,
        ]);
    }

    public function toggleUserRole(Request $request, $id)
    {
        $user = User::find($id);
        if (!$user) {
            return response()->json(['status' => false, 'message' => 'User not found.'], 404);
        }

        $newRole = $request->input('role') ?: ($user->role === 'admin' ? 'user' : 'admin');
        $user->update(['role' => $newRole]);

        return response()->json([
            'status'  => true,
            'message' => "User role updated to {$newRole}.",
            'user'    => $user,
        ]);
    }

    /**
     * 11. List All Failed Payment Transactions
     */
    public function getFailedTransactions()
    {
        $transactions = FailedTransaction::with(['user', 'flight'])
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json([
            'status'              => true,
            'failed_transactions' => $transactions,
        ]);
    }
}