<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use App\Models\Flight;

class FlightSeeder extends Seeder
{
    public function run(): void
    {
        // removing duplicate data n entering fresh data
       Flight::query()->delete();
        $flights = [
            // (Domestic) Routes 
            [
                'flight_number' => 'SP-101',
                'airline' => 'SkyPulse Airways',
                'origin' => 'Dhaka (DAC)',
                'destination' => "Cox's Bazar (CXB)",
                'departure_time' => '2026-11-20 08:30:00',
                'arrival_time' => '2026-11-20 09:35:00',
                'price' => 4500.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-102',
                'airline' => 'SkyPulse Airways',
                'origin' => "Cox's Bazar (CXB)",
                'destination' => 'Dhaka (DAC)',
                'departure_time' => '2026-11-20 11:00:00',
                'arrival_time' => '2026-11-20 12:05:00',
                'price' => 4600.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-205',
                'airline' => 'SkyPulse Airways',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Sylhet (ZYL)',
                'departure_time' => '2026-11-20 10:15:00',
                'arrival_time' => '2026-11-20 11:00:00',
                'price' => 3800.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-309',
                'airline' => 'SkyPulse Airways',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Chattogram (CGP)',
                'departure_time' => '2026-11-21 12:00:00',
                'arrival_time' => '2026-11-21 12:55:00',
                'price' => 4100.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-412',
                'airline' => 'SkyPulse Airways',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Saidpur (SPD)',
                'departure_time' => '2026-11-21 14:20:00',
                'arrival_time' => '2026-11-21 15:15:00',
                'price' => 3950.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-515',
                'airline' => 'SkyPulse Airways',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Jashore (JSR)',
                'departure_time' => '2026-11-22 09:00:00',
                'arrival_time' => '2026-11-22 09:45:00',
                'price' => 3600.00,
                'available_seats' => 24,
            ],

            // --- International Routes ---
            [
                'flight_number' => 'SP-701',
                'airline' => 'SkyPulse International',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Dubai (DXB)',
                'departure_time' => '2026-11-22 21:30:00',
                'arrival_time' => '2026-11-23 01:15:00',
                'price' => 48500.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-702',
                'airline' => 'SkyPulse International',
                'origin' => 'Dubai (DXB)',
                'destination' => 'Dhaka (DAC)',
                'departure_time' => '2026-11-23 03:00:00',
                'arrival_time' => '2026-11-23 09:45:00',
                'price' => 49200.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-804',
                'airline' => 'SkyPulse International',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Singapore (SIN)',
                'departure_time' => '2026-11-21 23:55:00',
                'arrival_time' => '2026-11-22 06:10:00',
                'price' => 36500.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-810',
                'airline' => 'SkyPulse International',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Kuala Lumpur (KUL)',
                'departure_time' => '2026-11-22 13:15:00',
                'arrival_time' => '2026-11-22 19:10:00',
                'price' => 32000.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-901',
                'airline' => 'SkyPulse International',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'London (LHR)',
                'departure_time' => '2026-11-24 10:30:00',
                'arrival_time' => '2026-11-24 16:45:00',
                'price' => 94000.00,
                'available_seats' => 24,
            ],
            [
                'flight_number' => 'SP-912',
                'airline' => 'SkyPulse International',
                'origin' => 'Dhaka (DAC)',
                'destination' => 'Doha (DOH)',
                'departure_time' => '2026-11-23 19:40:00',
                'arrival_time' => '2026-11-23 22:50:00',
                'price' => 52000.00,
                'available_seats' => 24,
            ],
        ];

        foreach ($flights as $flight) {
            Flight::create($flight);
        }
    }
}