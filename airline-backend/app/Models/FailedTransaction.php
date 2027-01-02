<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FailedTransaction extends Model
{
    protected $fillable = [
        'user_id',
        'flight_id',
        'passenger_name',
        'seat_numbers',
        'attempted_amount',
        'payment_method',
        'payment_account',
        'error_code',
        'failure_reason',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function flight()
    {
        return $this->belongsTo(Flight::class);
    }
}