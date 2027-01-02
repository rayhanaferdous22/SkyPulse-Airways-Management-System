<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GoogleSheetService
{
    public static function syncBooking($booking)
    {
        $webhookUrl = env('GOOGLE_SHEET_WEBHOOK_URL');
        if (!$webhookUrl) {
            return false;
        }

        try {
            $booking->loadMissing(['flight', 'user']);

            $payload = [
                'booking_reference' => $booking->booking_reference,
                'passenger_name'    => $booking->passenger_name ?? $booking->user?->name ?? 'Passenger',
                'flight_number'     => $booking->flight?->flight_number ?? 'N/A',
                'route'             => ($booking->flight?->origin ?? 'DAC') . ' -> ' . ($booking->flight?->destination ?? 'DXB'),
                'seat_numbers'      => $booking->seat_numbers ?? '-',
                'payment_method'    => $booking->payment_method ?? 'Card',
                'status'            => $booking->status ?? 'confirmed',
                'total_price'       => $booking->total_price ?? 0,
                'cancellation_fee'  => $booking->cancellation_fee ?? 0,
                'refunded_amount'   => $booking->refunded_amount ?? 0,
                'refund_reference'  => $booking->refund_reference ?? '-',
            ];

            Http::timeout(5)->post($webhookUrl, $payload);
            return true;
        } catch (\Throwable $e) {
            Log::warning('Google Sheet Sync Failed: ' . $e->getMessage());
            return false;
        }
    }
}