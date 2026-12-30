<?php
namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\Flight;
use App\Services\DynamicPricingService;
use Carbon\Carbon;

class FlightController extends Controller
{
    public function search(Request $request)
    {
        $origin = trim($request->origin ?? '');
        $destination = trim($request->destination ?? '');
        $date = trim($request->date ?? '');

        $query = Flight::query();

        if ($origin !== '') {
            $query->where('origin', 'like', '%' . $origin . '%');
        }

        if ($destination !== '') {
            $query->where('destination', 'like', '%' . $destination . '%');
        }

        if ($date !== '') {
            $query->whereDate('departure_time', $date);
        }

        $flights = $query->orderBy('departure_time', 'asc')->get();

        // ইউজার যদি নির্দিষ্ট Origin, Destination এবং Date দেয় কিন্তু ওই তারিখে ডাটাবেসে ফ্লাইট না থাকে,
        // তাহলে স্বয়ংক্রিয়ভাবে ওই রুট ও তারিখের জন্য লাইভ ফ্লাইট শিডিউল জেনারেট করে ডাটাবেসে সেভ করবে
        if ($flights->isEmpty() && $origin !== '' && $destination !== '' && strcasecmp($origin, $destination) !== 0) {
            $targetDate = $date !== '' ? $date : Carbon::tomorrow()->toDateString();
            $flights = $this->generateFlightsForRoute($origin, $destination, $targetDate);
        }

        // Dynamic Pricing হিসাব করে প্রতিটি ফ্লাইটের সাথে যুক্ত করা হচ্ছে
        $pricingService = new DynamicPricingService();
        $totalSeats = 24; // আপনার generateFlightsForRoute-এ প্রতিটি ফ্লাইটে 24টি সিট দেওয়া আছে

        $flights->transform(function ($flight) use ($pricingService, $totalSeats) {
            $pricing = $pricingService->calculatePrice(
                (float) $flight->price,
                (int) ($flight->total_seats ?? $totalSeats),
                (int) $flight->available_seats,
                $flight->departure_time
            );

            $flight->pricing = $pricing;
            return $flight;
        });

        return response()->json([
            'status' => true,
            'flights' => $flights
        ]);
    }

    private function generateFlightsForRoute($origin, $destination, $date)
    {
        $domesticKeywords = ['dhaka', 'cox', 'sylhet', 'chattogram', 'jashore', 'saidpur', 'rajshahi', 'barishal', 'dac', 'cxb', 'zyl', 'cgp', 'jsr', 'spd', 'rjh', 'bzl'];

        $originLower = strtolower($origin);
        $destLower = strtolower($destination);

        $originIsBD = false;
        $destIsBD = false;

        foreach ($domesticKeywords as $kw) {
            if (str_contains($originLower, $kw)) $originIsBD = true;
            if (str_contains($destLower, $kw)) $destIsBD = true;
        }

        $isDomestic = ($originIsBD && $destIsBD);
        $airline = $isDomestic ? 'SkyPulse Airways' : 'SkyPulse International';
        $basePrice = $isDomestic ? rand(3800, 5200) : rand(34000, 78000);
        $durationMinutes = $isDomestic ? 55 : 310;

        $schedules = [
            ['hour' => '08:30:00', 'price_offset' => 0],
            ['hour' => '14:45:00', 'price_offset' => $isDomestic ? 450 : 3500],
            ['hour' => '21:15:00', 'price_offset' => $isDomestic ? 250 : 2000],
        ];

        $createdFlights = collect();

        foreach ($schedules as $slot) {
            $dep = Carbon::parse($date . ' ' . $slot['hour']);
            $arr = (clone $dep)->addMinutes($durationMinutes);

            $flight = Flight::create([
                'flight_number' => 'SP-' . rand(100, 999),
                'airline' => $airline,
                'origin' => $origin,
                'destination' => $destination,
                'departure_time' => $dep->format('Y-m-d H:i:s'),
                'arrival_time' => $arr->format('Y-m-d H:i:s'),
                'price' => $basePrice + $slot['price_offset'],
                'available_seats' => 24,
            ]);

            $createdFlights->push($flight);
        }

        return $createdFlights;
    }
    public function getAirports()
{
    return response()->json(\App\Models\Airport::all());
}
}