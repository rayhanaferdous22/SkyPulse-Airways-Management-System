<?php

namespace App\Services;

use Carbon\Carbon;

class DynamicPricingService
{
    /** 
     * ফ্লাইটের চাহিদা ও সময় অনুযায়ী ডাইনামিক প্রাইস ক্যালকুলেট করে।
     */
    public function calculatePrice(float $basePrice, int $totalSeats, int $availableSeats, string $departureTime): array
    {
        $multiplier = 1.0;
        $reasons = [];
        $badge = null;

        // ১. সিট দখলের হার (Seat Occupancy)
        $occupancyRate = $totalSeats > 0 ? (($totalSeats - $availableSeats) / $totalSeats) : 0;

        if ($occupancyRate >= 0.85) {
            $multiplier += 0.30; // ৮৫%+ বুকড হলে +৩০%
            $reasons[] = 'Very high demand (few seats left)';
            $badge = 'Few Seats Left';
        } elseif ($occupancyRate >= 0.65) {
            $multiplier += 0.15; // ৬৫%+ বুকড হলে +১৫%
            $reasons[] = 'High demand';
            $badge = 'High Demand';
        } elseif ($occupancyRate < 0.25 && Carbon::parse($departureTime)->diffInDays(now(), false) < -7) {
            $multiplier -= 0.10; // ফ্লাইট ৭+ দিন বাকি এবং ফাঁকা থাকলে -১০% ডিসকাউন্ট
            $reasons[] = 'Early bird discount';
            $badge = 'Early Bird Deal';
        }

        // ২. ফ্লাইট ছাড়ার বাকি সময় (Time Until Departure)
        $hoursUntilDeparture = now()->diffInHours(Carbon::parse($departureTime), false);

        if ($hoursUntilDeparture > 0 && $hoursUntilDeparture <= 24) {
            $multiplier += 0.25; // ২৪ ঘণ্টার মধ্যে হলে +২৫%
            $reasons[] = 'Last minute booking';
            $badge = $badge ?? 'Last Minute';
        } elseif ($hoursUntilDeparture > 24 && $hoursUntilDeparture <= 72) {
            $multiplier += 0.12; // ৩ দিনের মধ্যে হলে +১২%
            $reasons[] = 'Departing soon';
            $badge = $badge ?? 'Departing Soon';
        }

        $dynamicPrice = round($basePrice * $multiplier, 2);

        return [
            'base_price' => $basePrice,
            'dynamic_price' => $dynamicPrice,
            'multiplier' => round($multiplier, 2),
            'is_surge' => $dynamicPrice > $basePrice,
            'is_discount' => $dynamicPrice < $basePrice,
            'badge' => $badge,
            'reasons' => $reasons,
        ];
    }
}