<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Http\Request;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\FlightController;
use App\Http\Controllers\BookingController;
use App\Http\Controllers\AdminController;
use App\Http\Controllers\PromoCodeController;
use App\Models\User;

// Auth & Profile Routes
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);

Route::put('/users/{id}/profile', function (Request $request, $id) {
    $user = User::findOrFail($id);
    $columns = Schema::getColumnListing('users');

    foreach ($request->except(['id', 'email', 'password', 'role', 'created_at', 'updated_at']) as $key => $value) {
        if (in_array($key, $columns)) {
            $user->$key = $value;
        }
    }
    $user->save();

    return response()->json([
        'status'  => true,
        'message' => 'Profile updated successfully!',
        'user'    => $user,
    ]);
});

Route::put('/users/{id}/password', function (Request $request, $id) {
    $request->validate([
        'current_password' => 'required|string',
        'new_password'     => 'required|string|min:6',
    ]);

    $user = User::findOrFail($id);
    if (!Hash::check($request->current_password, $user->password)) {
        return response()->json([
            'status'  => false,
            'message' => 'Current password is incorrect.',
        ], 422);
    }

    $user->password = Hash::make($request->new_password);
    $user->save();

    return response()->json([
        'status'  => true,
        'message' => 'Password changed successfully!',
    ]);
});

// Profile Avatar Upload & Remove Routes
Route::post('/users/{id}/avatar', function (Request $request, $id) {
    $request->validate([
        'avatar' => 'required|image|mimes:jpeg,png,jpg,gif,webp|max:4096',
    ]);

    $user = User::findOrFail($id);
    $path = $request->file('avatar')->store('avatars', 'public');
    $url = asset('storage/' . $path);

    $user->avatar_url = $url;
    $user->save();

    return response()->json([
        'status'     => true,
        'message'    => 'Profile photo updated successfully!',
        'avatar_url' => $url,
        'user'       => $user,
    ]);
});

Route::delete('/users/{id}/avatar', function ($id) {
    $user = User::findOrFail($id);
    $user->avatar_url = null;
    $user->save();

    return response()->json([
        'status'  => true,
        'message' => 'Profile photo removed.',
        'user'    => $user,
    ]);
});

// Delete User Account Route
Route::delete('/users/{id}', function (Request $request, $id) {
    $user = User::find($id);

    if (!$user) {
        return response()->json([
            'status'  => false,
            'message' => 'User not found.',
        ], 404);
    }

    // Frontend jodi password pathay, tahole verify koro
    if ($request->filled('password') && !Hash::check($request->password, $user->password)) {
        return response()->json([
            'status'  => false,
            'message' => 'Incorrect password.',
        ], 422);
    }

    // Avatar file thakle storage theke delete koro
    if (!empty($user->avatar) && Storage::disk('public')->exists($user->avatar)) {
        Storage::disk('public')->delete($user->avatar);
    }

    // Foreign key error erate related bookings delete koro
    DB::table('bookings')->where('user_id', $user->id)->delete();

    $user->delete();

    return response()->json([
        'status'  => true,
        'message' => 'Account deleted successfully.',
    ]);
});

// Public / Passenger Flight & Seat Routes
Route::get('/flights/search', [FlightController::class, 'search']);
Route::get('/flights/{id}/seats', [BookingController::class, 'getSeats']);
Route::post('/seats/{id}/lock', [BookingController::class, 'toggleLock']);

// Dynamic Airports Endpoint
Route::get('/airports', function () {
    return response()->json([
        'status'   => true,
        'airports' => DB::table('airports')->orderBy('city')->get()
    ]);
});

// Passenger Booking & Cancellation Request Routes
Route::post('/bookings', [BookingController::class, 'confirmBooking']);
Route::get('/users/{id}/bookings', [BookingController::class, 'userBookings']);
Route::post('/bookings/{id}/cancel', [BookingController::class, 'cancelBooking']);

// User Promo Code Validation Route
Route::post('/promos/validate', [PromoCodeController::class, 'validatePromo']);

// Admin Control Center Routes
Route::get('/admin/analytics', [AdminController::class, 'analytics']);
Route::get('/admin/flights', [AdminController::class, 'getFlights']);
Route::post('/admin/flights', [AdminController::class, 'storeFlight']);
Route::put('/admin/flights/{id}', [AdminController::class, 'updateFlight']);
Route::delete('/admin/flights/{id}', [AdminController::class, 'deleteFlight']);

// Flight Status, Delay, Reschedule & Cancel Protection Routes
Route::post('/admin/flights/{id}/status', [AdminController::class, 'updateFlightStatus']);
Route::post('/admin/flights/{id}/cancel-and-refund', [AdminController::class, 'cancelFlightAndRefund']);

// Admin Airport Management (Create, Update, Delete)
Route::post('/admin/airports', function (Request $request) {
    $validated = $request->validate([
        'name'    => 'required|string|max:255',
        'code'    => 'required|string|max:10|unique:airports,code',
        'city'    => 'required|string|max:120',
        'country' => 'required|string|max:120',
    ]);

    $id = DB::table('airports')->insertGetId([
        'name'       => $validated['name'],
        'code'       => strtoupper($validated['code']),
        'city'       => $validated['city'],
        'country'    => $validated['country'],
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    return response()->json([
        'status'  => true,
        'message' => 'Airport registered and synchronized successfully.',
        'airport' => DB::table('airports')->find($id)
    ]);
});

Route::put('/admin/airports/{id}', function (Request $request, $id) {
    $airport = DB::table('airports')->where('id', $id)->first();
    if (!$airport) {
        return response()->json(['status' => false, 'message' => 'Airport not found.'], 404);
    }

    $validated = $request->validate([
        'name'    => 'required|string|max:255',
        'code'    => 'required|string|max:10|unique:airports,code,' . $id,
        'city'    => 'required|string|max:120',
        'country' => 'required|string|max:120',
    ]);

    DB::table('airports')->where('id', $id)->update([
        'name'       => $validated['name'],
        'code'       => strtoupper($validated['code']),
        'city'       => $validated['city'],
        'country'    => $validated['country'],
        'updated_at' => now(),
    ]);

    return response()->json([
        'status'  => true,
        'message' => 'Airport updated successfully.',
        'airport' => DB::table('airports')->find($id),
    ]);
});

Route::delete('/admin/airports/{id}', function ($id) {
    $deleted = DB::table('airports')->where('id', $id)->delete();
    if (!$deleted) {
        return response()->json(['status' => false, 'message' => 'Airport not found.'], 404);
    }

    return response()->json([
        'status'  => true,
        'message' => 'Airport deleted successfully.',
    ]);
});

// Admin Promo Code Management Routes
Route::get('/admin/promos', [PromoCodeController::class, 'index']);
Route::post('/admin/promos', [PromoCodeController::class, 'store']);
Route::put('/admin/promos/{id}', [PromoCodeController::class, 'update']);
Route::patch('/admin/promos/{id}', [PromoCodeController::class, 'update']);
Route::delete('/admin/promos/{id}', [PromoCodeController::class, 'destroy']);

Route::get('/admin/bookings', [AdminController::class, 'getBookings']);
Route::post('/admin/bookings/{id}/approve-refund', [AdminController::class, 'approveRefund']);
Route::post('/admin/bookings/{id}/reject-refund', [AdminController::class, 'rejectRefund']);

// Failed Payment Transactions Audit Log
Route::get('/admin/failed-transactions', [AdminController::class, 'getFailedTransactions']);

Route::get('/admin/users', [AdminController::class, 'getUsers']);
Route::post('/admin/users/{id}/toggle-role', [AdminController::class, 'toggleUserRole']);
Route::patch('/admin/users/{id}/role', [AdminController::class, 'toggleUserRole']);

// Flight Crew Operations Routes
Route::get('/admin/crews', function () {
    $crews = DB::table('flight_crews')->orderBy('role')->orderBy('name')->get();
    $assignments = DB::table('flight_crew_assignments')
        ->join('flight_crews', 'flight_crew_assignments.crew_id', '=', 'flight_crews.id')
        ->join('flights', 'flight_crew_assignments.flight_id', '=', 'flights.id')
        ->select(
            'flight_crew_assignments.id',
            'flight_crew_assignments.flight_id',
            'flight_crew_assignments.crew_id',
            'flight_crew_assignments.duty_role',
            'flight_crews.name as crew_name',
            'flight_crews.employee_id',
            'flight_crews.role as crew_role',
            'flight_crews.status as crew_status',
            'flights.flight_number',
            'flights.origin',
            'flights.destination',
            'flights.departure_time',
            'flights.arrival_time'
        )
        ->orderBy('flight_crew_assignments.id', 'desc')
        ->get();

    return response()->json([
        'status'      => true,
        'crews'       => $crews,
        'assignments' => $assignments,
    ]);
});

Route::post('/admin/crews', function (Request $request) {
    $validated = $request->validate([
        'name'           => 'required|string|max:150',
        'employee_id'    => 'required|string|max:50|unique:flight_crews,employee_id',
        'role'           => 'required|string|max:80',
        'license_number' => 'nullable|string|max:80',
    ]);

    $id = DB::table('flight_crews')->insertGetId([
        'name'           => $validated['name'],
        'employee_id'    => strtoupper($validated['employee_id']),
        'role'           => $validated['role'],
        'license_number' => $validated['license_number'] ?? null,
        'status'         => 'active',
        'created_at'     => now(),
        'updated_at'     => now(),
    ]);

    return response()->json([
        'status'  => true,
        'message' => 'Flight crew member added successfully!',
        'crew'    => DB::table('flight_crews')->find($id),
    ]);
});

// Toggle Crew Duty Status (Active / On Leave)
Route::patch('/admin/crews/{id}/status', function ($id) {
    $crew = DB::table('flight_crews')->where('id', $id)->first();
    if (!$crew) {
        return response()->json(['status' => false, 'message' => 'Crew member not found.'], 404);
    }

    $newStatus = ($crew->status ?? 'active') === 'active' ? 'on_leave' : 'active';
    DB::table('flight_crews')->where('id', $id)->update([
        'status'     => $newStatus,
        'updated_at' => now(),
    ]);

    return response()->json([
        'status'  => true,
        'message' => "{$crew->name} status changed to " . strtoupper(str_replace('_', ' ', $newStatus)) . '.',
    ]);
});

Route::post('/admin/crews/assign', function (Request $request) {
    $validated = $request->validate([
        'flight_id' => 'required|exists:flights,id',
        'crew_id'   => 'required|exists:flight_crews,id',
        'duty_role' => 'nullable|string|max:80',
    ]);

    $targetFlight = DB::table('flights')->where('id', $validated['flight_id'])->first();
    $crew = DB::table('flight_crews')->where('id', $validated['crew_id'])->first();

    if (($crew->status ?? 'active') !== 'active') {
        return response()->json([
            'status'  => false,
            'message' => "{$crew->name} is currently ON LEAVE and cannot be assigned to a flight.",
        ], 422);
    }

    $alreadyAssigned = DB::table('flight_crew_assignments')
        ->where('flight_id', $validated['flight_id'])
        ->where('crew_id', $validated['crew_id'])
        ->exists();

    if ($alreadyAssigned) {
        return response()->json([
            'status'  => false,
            'message' => "{$crew->name} is already assigned to flight {$targetFlight->flight_number}.",
        ], 422);
    }

    // Schedule Overlap Validation
    $targetStart = strtotime($targetFlight->departure_time);
    $targetEnd = strtotime($targetFlight->arrival_time);

    if ($targetStart && $targetEnd) {
        $existingDuties = DB::table('flight_crew_assignments')
            ->join('flights', 'flight_crew_assignments.flight_id', '=', 'flights.id')
            ->where('flight_crew_assignments.crew_id', $validated['crew_id'])
            ->select('flights.flight_number', 'flights.departure_time', 'flights.arrival_time')
            ->get();

        foreach ($existingDuties as $duty) {
            $dutyStart = strtotime($duty->departure_time);
            $dutyEnd = strtotime($duty->arrival_time);
            if ($dutyStart && $dutyEnd && ($targetStart < $dutyEnd && $targetEnd > $dutyStart)) {
                return response()->json([
                    'status'  => false,
                    'message' => "Schedule Conflict! {$crew->name} is already assigned to {$duty->flight_number} ({$duty->departure_time} - {$duty->arrival_time}).",
                ], 409);
            }
        }
    }

    DB::table('flight_crew_assignments')->insert([
        'flight_id'  => $validated['flight_id'],
        'crew_id'    => $validated['crew_id'],
        'duty_role'  => $validated['duty_role'] ?? $crew->role,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    return response()->json([
        'status'  => true,
        'message' => "{$crew->name} assigned to {$targetFlight->flight_number} successfully!",
    ]);
});

Route::delete('/admin/crews/assignments/{id}', function ($id) {
    DB::table('flight_crew_assignments')->where('id', $id)->delete();
    return response()->json([
        'status'  => true,
        'message' => 'Crew assignment removed.',
    ]);
});

// Active Promos for User Notifications
Route::get('/promos/active', function () {
    $promos = \App\Models\PromoCode::where('is_active', true)
        ->where(function ($q) {
            $q->whereNull('expires_at')
              ->orWhereDate('expires_at', '>=', now()->toDateString());
        })
        ->orderBy('created_at', 'desc')
        ->get(['id', 'code', 'type', 'value', 'expires_at', 'created_at']);

    return response()->json([
        'status' => true,
        'promos' => $promos,
    ]);
});