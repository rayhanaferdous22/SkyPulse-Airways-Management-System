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

    // Admin: new promo code create
    public function store(Request $request)
    {
        $validated = $request->validate([
            'code' => 'required|string|max:50|unique:promo_codes,code',
            'type' => 'required|in:percentage,fixed',
            'value' => 'required|numeric|min:1',
            'max_discount' => 'nullable|numeric|min:0',
            'expires_at' => 'nullable|date',
            'is_active' => 'boolean',
        ]);

        $validated['code'] = strtoupper(trim($validated['code']));
        $promo = PromoCode::create($validated);

        return response()->json([
            'status' => true,
            'message' => 'Promo code created successfully.',
            'promo' => $promo,
        ], 201);
    }

    // Admin: promo code update
    public function update(Request $request, $id)
    {
        $promo = PromoCode::findOrFail($id);

        $validated = $request->validate([
            'code' => 'sometimes|string|max:50|unique:promo_codes,code,' . $promo->id,
            'type' => 'sometimes|in:percentage,fixed',
            'value' => 'sometimes|numeric|min:1',
            'max_discount' => 'nullable|numeric|min:0',
            'expires_at' => 'nullable|date',
            'is_active' => 'sometimes|boolean',
        ]);

        if (isset($validated['code'])) {
            $validated['code'] = strtoupper(trim($validated['code']));
        }

        $promo->update($validated);

        return response()->json([
            'status' => true,
            'message' => 'Promo code updated successfully.',
            'promo' => $promo,
        ]);
    }

    // Admin: delete promo code
    public function destroy($id)
    {
        $promo = PromoCode::findOrFail($id);
        $promo->delete();

        return response()->json([
            'status' => true,
            'message' => 'Promo code deleted successfully.',
        ]);
    }

    // User: booking time check 
    public function validatePromo(Request $request)
    {
        $request->validate([
            'code' => 'required|string',
            'amount' => 'required|numeric|min:0',
        ]);

        $code = strtoupper(trim($request->code));
        $amount = (float) $request->amount;

        $promo = PromoCode::where('code', $code)->first();

        if (!$promo) {
            return response()->json([
                'status' => false,
                'message' => 'Invalid promo code.',
            ], 404);
        }

        if (!$promo->is_active) {
            return response()->json([
                'status' => false,
                'message' => 'This promo code is currently disabled.',
            ], 422);
        }

        if ($promo->expires_at && Carbon::parse($promo->expires_at)->endOfDay()->isPast()) {
            return response()->json([
                'status' => false,
                'message' => 'This promo code has expired.',
            ], 422);
        }

        // discount calculation
        $discount = $promo->type === 'percentage'
            ? ($amount * $promo->value) / 100
            : $promo->value;

        if ($promo->max_discount && $promo->max_discount > 0) {
            $discount = min($discount, (float) $promo->max_discount);
        }

        $discount = min($discount, $amount); // ডিসকাউন্ট যেন মোট ভাড়ার বেশি না হয়
        $finalAmount = max(0, $amount - $discount);

        return response()->json([
            'status' => true,
            'message' => "Promo {$promo->code} applied! You saved ৳" . number_format($discount),
            'promo_code' => $promo->code,
            'discount_amount' => round($discount, 2),
            'final_amount' => round($finalAmount, 2),
        ]);
    }
}