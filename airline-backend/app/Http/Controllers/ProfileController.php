<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class ProfileController extends Controller
{
    private function formatUserWithAvatar(User $user)
    {
        $freshUser = $user->fresh();
        $freshUser->avatar_url = $freshUser->avatar
            ? asset('storage/' . $freshUser->avatar)
            : null;
        return $freshUser;
    }

    public function show($id)
    {
        $user = User::findOrFail($id);
        $totalBookings = Booking::where('user_id', $id)->count();

        return response()->json([
            'status' => true,
            'user'   => $this->formatUserWithAvatar($user),
            'stats'  => [
                'total_bookings' => $totalBookings,
                'member_since'   => $user->created_at ? $user->created_at->format('M Y') : '2026',
                'tier'           => $totalBookings >= 5 ? 'SkyPulse Gold' : 'SkyPulse Explorer',
            ],
        ]);
    }

    public function update(Request $request, $id)
    {
        $user = User::findOrFail($id);

        $validated = $request->validate([
            'name'            => 'required|string|max:255',
            'email'           => ['sometimes', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'phone'           => 'nullable|string|max:30',
            'passport_number' => 'nullable|string|max:50',
            'nationality'     => 'nullable|string|max:100',
            'date_of_birth'   => 'nullable|date',
            'seat_preference' => 'nullable|string|max:50',
            'meal_preference' => 'nullable|string|max:50',
        ]);

        $user->update($validated);

        return response()->json([
            'status'  => true,
            'message' => 'Traveler profile updated successfully.',
            'user'    => $this->formatUserWithAvatar($user),
        ]);
    }

    public function uploadAvatar(Request $request, $id)
    {
        $user = User::findOrFail($id);

        $request->validate([
            'avatar' => 'required|image|mimes:jpeg,png,jpg,webp|max:2048',
        ]);

        // Delete old avatar file if it exists
        if ($user->avatar && Storage::disk('public')->exists($user->avatar)) {
            Storage::disk('public')->delete($user->avatar);
        }

        $path = $request->file('avatar')->store('avatars', 'public');
        $user->update(['avatar' => $path]);

        return response()->json([
            'status'  => true,
            'message' => 'Profile photo uploaded successfully!',
            'user'    => $this->formatUserWithAvatar($user),
        ]);
    }

    public function removeAvatar($id)
    {
        $user = User::findOrFail($id);

        if ($user->avatar && Storage::disk('public')->exists($user->avatar)) {
            Storage::disk('public')->delete($user->avatar);
        }

        $user->update(['avatar' => null]);

        return response()->json([
            'status'  => true,
            'message' => 'Profile photo removed.',
            'user'    => $this->formatUserWithAvatar($user),
        ]);
    }

    public function changePassword(Request $request, $id)
    {
        $user = User::findOrFail($id);

        $request->validate([
            'current_password' => 'required|string',
            'new_password'     => 'required|string|min:6|confirmed',
        ]);

        if (!Hash::check($request->current_password, $user->password)) {
            return response()->json([
                'status'  => false,
                'message' => 'The current password you entered is incorrect.',
            ], 422);
        }

        if (Hash::check($request->new_password, $user->password)) {
            return response()->json([
                'status'  => false,
                'message' => 'New password must be different from your current password.',
            ], 422);
        }

        $user->update([
            'password'            => Hash::make($request->new_password),
            'password_changed_at' => now(),
        ]);

        return response()->json([
            'status'  => true,
            'message' => 'Security credentials updated successfully!',
        ]);
    }

    public function deleteAccount(Request $request, $id)
    {
        $user = User::findOrFail($id);

        $request->validate([
            'password' => 'required|string',
        ]);

        if (!Hash::check($request->password, $user->password)) {
            return response()->json([
                'status'  => false,
                'message' => 'Incorrect password. Account deletion aborted.',
            ], 422);
        }

        // Remove avatar file if present
        if ($user->avatar && Storage::disk('public')->exists($user->avatar)) {
            Storage::disk('public')->delete($user->avatar);
        }

        // Delete associated bookings and user account
        Booking::where('user_id', $user->id)->delete();
        $user->delete();

        return response()->json([
            'status'  => true,
            'message' => 'Your account has been permanently deleted.',
        ]);
    }

    public function verifyEmailForReset(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
        ]);

        $user = User::where('email', $request->email)->first();

        if (!$user) {
            return response()->json([
                'status'  => false,
                'message' => 'No SkyPulse account found with this email address.',
            ], 404);
        }

        return response()->json([
            'status'  => true,
            'message' => 'Account verified! Set your new password below.',
            'name'    => $user->name,
        ]);
    }

    public function resetPassword(Request $request)
    {
        $request->validate([
            'email'        => 'required|email|exists:users,email',
            'new_password' => 'required|string|min:6|confirmed',
        ]);

        $user = User::where('email', $request->email)->first();
        $user->update([
            'password'            => Hash::make($request->new_password),
            'password_changed_at' => now(),
        ]);

        return response()->json([
            'status'  => true,
            'message' => 'Password reset successful! Please sign in with your new password.',
        ]);
    }
}