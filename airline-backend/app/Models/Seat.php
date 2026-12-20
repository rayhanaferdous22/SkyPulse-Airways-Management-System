<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Seat extends Model
{
    protected $fillable = [
        'flight_id',
        'seat_number',
        'class',
        'status',
        'locked_until',
    ];

    protected $casts = [
        'locked_until' => 'datetime',
    ];

    public function flight()
    {
        return $this->belongsTo(Flight::class);
    }
}