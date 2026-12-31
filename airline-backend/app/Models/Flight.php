<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Flight extends Model
{
    use HasFactory;

   protected $fillable = [
    'flight_number',
    'airline',
    'origin',
    'destination',
    'departure_time',
    'arrival_time',
    'price',
    'business_price',
    'first_class_price',
    'available_seats',
    'status',
    'delay_reason',
    'original_departure_time',
    'original_arrival_time',
];
}