<?php

namespace App\Http\Controllers;

use App\Models\PromoCode;
use Illuminate\Http\Request;
use Carbon\Carbon;

class PromoCodeController extends Controller
{
    // Admin: view all promo codes
    public function index()
    {
        return response()->json([
            'status' => true,
            'promos' => PromoCode::orderBy('created_at', 'desc')->get(),
        ]);
    }

    // Admin: create new promo code (no max_discount cap)
    public function store(Request $request)
    {
        $validated = $request->validate([
            'code'       => 'required|string|max:50|unique:promo_codes,code',
            'type'       => 'required|in:percentage,fixed',
            'value'      => 'required|numeric|min:1',
            'expires_at' => 'nullable|date',
            'is_active'  => 'boolean',
        ]);

        // Percentage হলে যেন 100%-এর বেশি না হয়
        if ($validated['type'] === 'percentage' && $validated['value'] > 100) {
            return response()->json([
                'status'  => false,
                'message' => 'Percentage discount cannot exceed 100%.',
            ], 422);
        }

        $validated['code'] = strtoupper(trim($validated['code']));
        $validated['max_discount'] = null; // কোনো ম্যাক্স লিমিট থাকবে না

        $promo = PromoCode::create($validated);

        return response()->json([
            'status'  => true,
            'message' => 'Promo code created successfully.',
            'promo'   => $promo,
        ], 201);
    }

    // Admin: update promo code (no max_discount cap)
    public function update(Request $request, $id)
    {
        $promo = PromoCode::findOrFail($id);

        $validated = $request->validate([
            'code'       => 'sometimes|string|max:50|unique:promo_codes,code,' . $promo->id,
            'type'       => 'sometimes|in:percentage,fixed',
            'value'      => 'sometimes|numeric|min:1',
            'expires_at' => 'nullable|date',
            'is_active'  => 'sometimes|boolean',
        ]);

        $type = $validated['type'] ?? $promo->type;
        $value = $validated['value'] ?? $promo->value;

        if ($type === 'percentage' && $value > 100) {
            return response()->json([
                'status'  => false,
                'message' => 'Percentage discount cannot exceed 100%.',
            ], 422);
        }

        if (isset($validated['code'])) {
            $validated['code'] = strtoupper(trim($validated['code']));
        }

        $validated['max_discount'] = null; // আপডেট করলেও কোনো ম্যাক্স লিমিট থাকবে না

        $promo->update($validated);

        return response()->json([
            'status'  => true,
            'message' => 'Promo code updated successfully.',
            'promo'   => $promo,
        ]);
    }

    // Admin: delete promo code
    public function destroy($id)
    {
        $promo = PromoCode::findOrFail($id);
        $promo->delete();

        return response()->json([
            'status'  => true,
            'message' => 'Promo code deleted successfully.',
        ]);
    }

    // User: apply & validate promo code on total bill
    public function validatePromo(Request $request)
    {
        $request->validate([
            'code'   => 'required|string',
            'amount' => 'required|numeric|min:0',
        ]);

        $code = strtoupper(trim($request->code));
        $amount = (float) $request->amount;

        $promo = PromoCode::where('code', $code)->first();

        if (!$promo) {
            return response()->json([
                'status'  => false,
                'message' => 'Invalid promo code.',
            ], 404);
        }

        if (!$promo->is_active) {
            return response()->json([
                'status'  => false,
                'message' => 'This promo code is currently disabled.',
            ], 422);
        }

        if ($promo->expires_at && Carbon::parse($promo->expires_at)->endOfDay()->isPast()) {
            return response()->json([
                'status'  => false,
                'message' => 'This promo code has expired.',
            ], 422);
        }

        // fixed discount on total bill
        $discount = $promo->type === 'percentage'
            ? ($amount * (float) $promo->value) / 100
            : (float) $promo->value;

        // not more than the total bill
        $discount = min($discount, $amount);
        $finalAmount = max(0, $amount - $discount);

        $formattedValue = rtrim(rtrim(number_format((float) $promo->value, 2, '.', ''), '0'), '.');

        return response()->json([
            'status'          => true,
            'message'         => $promo->type === 'percentage'
                ? "Promo {$promo->code} ({$formattedValue}% OFF) applied! You saved ৳" . number_format($discount, 2)
                : "Promo {$promo->code} applied! You saved ৳" . number_format($discount, 2),
            'promo_code'      => $promo->code,
            'discount_type'   => $promo->type,
            'discount_value'  => (float) $promo->value,
            'original_amount' => round($amount, 2),
            'discount_amount' => round($discount, 2),
            'final_amount'    => round($finalAmount, 2),
        ]);
    }
}