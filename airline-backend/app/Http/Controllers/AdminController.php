<?php

namespace App\Http\Controllers;

use App\Models\Airport;
use App\Models\Booking;
use App\Models\Flight;
use App\Models\Seat;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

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
        $totalRefunded = (float) Booking::where('status', 'cancelled')->sum('total_price');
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
                'total_revenue'        => $totalRevenue,
                'total_refunded'       => $totalRefunded,
                'confirmed_count'      => $confirmedCount,
                'pending_refund_count' => $pendingRefundCount,
                'total_flights'        => Flight::count(),
                'total_users'          => User::count(),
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
     * 5. Delete Flight Safely (Cleans child seats & bookings first to avoid Foreign Key constraint errors)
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
     * 8. Approve Refund Request -> Marks booking cancelled & restores seats to flight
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

        DB::transaction(function () use ($booking) {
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
                'status'         => 'cancelled',
                'payment_status' => 'refunded',
            ]);
        });

        return response()->json([
            'status'  => true,
            'message' => "Refund approved for PNR {$booking->booking_reference}. Seats restored to flight inventory.",
        ]);
    }

    /**
     * 9. Reject Refund Request -> Keeps booking confirmed
     */
    public function rejectRefund($id)
    {
        $booking = Booking::find($id);
        if (!$booking) {
            return response()->json(['status' => false, 'message' => 'Booking not found.'], 404);
        }

        $booking->update(['status' => 'confirmed']);

        return response()->json([
            'status'  => true,
            'message' => "Cancellation request rejected for PNR {$booking->booking_reference}. Ticket remains confirmed.",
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
}