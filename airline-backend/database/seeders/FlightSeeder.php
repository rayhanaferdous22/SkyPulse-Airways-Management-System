<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use App\Models\Flight;
use App\Models\Seat;
use Carbon\Carbon;

class FlightSeeder extends Seeder
{
    public function run(): void
    {
        // Purono flight o seat clean kore fresh data entry
        Seat::query()->delete();
        Flight::query()->delete();

        $today = Carbon::today();

        // Route templates (Domestic + International)
        $templates = [
            // Domestic Routes
            ['code' => 'SP-101', 'airline' => 'SkyPulse Airways', 'origin' => 'Dhaka (DAC)', 'destination' => "Cox's Bazar (CXB)", 'dep' => '08:30', 'dur' => 65, 'price' => 4500.00],
            ['code' => 'SP-102', 'airline' => 'SkyPulse Airways', 'origin' => "Cox's Bazar (CXB)", 'destination' => 'Dhaka (DAC)', 'dep' => '11:00', 'dur' => 65, 'price' => 4600.00],
            ['code' => 'SP-205', 'airline' => 'SkyPulse Airways', 'origin' => 'Dhaka (DAC)', 'destination' => 'Sylhet (ZYL)', 'dep' => '10:15', 'dur' => 45, 'price' => 3800.00],
            ['code' => 'SP-309', 'airline' => 'SkyPulse Airways', 'origin' => 'Dhaka (DAC)', 'destination' => 'Chattogram (CGP)', 'dep' => '12:00', 'dur' => 55, 'price' => 4100.00],
            ['code' => 'SP-412', 'airline' => 'SkyPulse Airways', 'origin' => 'Dhaka (DAC)', 'destination' => 'Saidpur (SPD)', 'dep' => '14:20', 'dur' => 55, 'price' => 3950.00],
            ['code' => 'SP-515', 'airline' => 'SkyPulse Airways', 'origin' => 'Dhaka (DAC)', 'destination' => 'Jashore (JSR)', 'dep' => '09:00', 'dur' => 45, 'price' => 3600.00],

            // International Routes
            ['code' => 'SP-701', 'airline' => 'SkyPulse International', 'origin' => 'Dhaka (DAC)', 'destination' => 'Dubai (DXB)', 'dep' => '21:30', 'dur' => 225, 'price' => 48500.00],
            ['code' => 'SP-702', 'airline' => 'SkyPulse International', 'origin' => 'Dubai (DXB)', 'destination' => 'Dhaka (DAC)', 'dep' => '03:00', 'dur' => 405, 'price' => 49200.00],
            ['code' => 'SP-804', 'airline' => 'SkyPulse International', 'origin' => 'Dhaka (DAC)', 'destination' => 'Singapore (SIN)', 'dep' => '23:55', 'dur' => 375, 'price' => 36500.00],
            ['code' => 'SP-810', 'airline' => 'SkyPulse International', 'origin' => 'Dhaka (DAC)', 'destination' => 'Kuala Lumpur (KUL)', 'dep' => '13:15', 'dur' => 355, 'price' => 32000.00],
            ['code' => 'SP-901', 'airline' => 'SkyPulse International', 'origin' => 'Dhaka (DAC)', 'destination' => 'London (LHR)', 'dep' => '10:30', 'dur' => 375, 'price' => 94000.00],
            ['code' => 'SP-912', 'airline' => 'SkyPulse International', 'origin' => 'Dhaka (DAC)', 'destination' => 'Doha (DOH)', 'dep' => '19:40', 'dur' => 190, 'price' => 52000.00],
        ];

        $cols = ['A', 'B', 'C', 'D', 'E', 'F'];

        // Ajker din theke agami 15 din (-2 din past + 0..14 din upcoming)
        for ($dayOffset = -2; $dayOffset <= 14; $dayOffset++) {
            $date = $today->copy()->addDays($dayOffset);

            foreach ($templates as $index => $tpl) {
                // Protidin shob route thakbe, unique flight number shoho (e.g. SP-101-D0, SP-101-D1)
                $departure = Carbon::parse($date->format('Y-m-d') . ' ' . $tpl['dep'] . ':00');
                $arrival = $departure->copy()->addMinutes($tpl['dur']);

                $ecoPrice = $tpl['price'];
                $busPrice = round($ecoPrice * 1.6);
                $firstPrice = round($ecoPrice * 2.4);

                // Past flight-gulo 'available_seats' 0 ba normal rakhte paren; ekhane real-time date filter kaj korbe
                $flight = Flight::create([
                    'flight_number'     => $tpl['code'] . '-' . $date->format('md'),
                    'airline'           => $tpl['airline'],
                    'origin'            => $tpl['origin'],
                    'destination'       => $tpl['destination'],
                    'departure_time'    => $departure->format('Y-m-d H:i:s'),
                    'arrival_time'      => $arrival->format('Y-m-d H:i:s'),
                    'price'             => $ecoPrice,
                    'business_price'    => $busPrice,
                    'first_class_price' => $firstPrice,
                    'available_seats'   => 24,
                ]);

                // Protiti flight-er jonno 24ti seat create
                $seats = [];
                $now = now();
                for ($row = 1; $row <= 4; $row++) {
                    foreach ($cols as $col) {
                        $seats[] = [
                            'flight_id'   => $flight->id,
                            'seat_number' => $row . $col,
                            'class'       => $row === 1 ? 'business' : 'economy',
                            'status'      => 'available',
                            'created_at'  => $now,
                            'updated_at'  => $now,
                        ];
                    }
                }
                Seat::insert($seats);
            }
        }
    }
}