<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Booking extends Model
{
   protected $fillable = [
        'booking_reference',
        'user_id',
        'flight_id',
        'passenger_name',
        'passenger_email',
        'passport_nid',
        'passenger_phone',
        'emergency_contact',
        'seat_numbers',
        'baggage_allowance',
        'promo_code',
        'discount_amount',
        'total_price',
        'payment_method',
        'transaction_id',
        'payment_status',
        'status',
        'cancelled_at',
        'cancel_reason',
        'cancellation_fee',
        'refunded_amount',
        'refund_reference',
        'reject_reason',
    ];

    protected $casts = [
        'cancelled_at'    => 'datetime',
        'discount_amount' => 'decimal:2',
        'total_price'     => 'decimal:2',
    ];

    public function flight()
    {
        return $this->belongsTo(Flight::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}