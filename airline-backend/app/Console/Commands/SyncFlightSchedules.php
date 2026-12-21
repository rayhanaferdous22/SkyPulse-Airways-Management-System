<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\Flight;
use Carbon\Carbon;

class SyncFlightSchedules extends Command
{
    /**
     * টার্মিনালে যে নামে কমান্ডটি চালাবেন
     */
    protected $signature = 'flights:sync-schedule';

    /**
     * কমান্ডের বিবরণ
     */
    protected $description = 'Existing flight schedules shifted to past 30 days and upcoming 15 days based on current date';

    public function handle()
    {
        $flights = Flight::orderBy('id', 'asc')->get();

        if ($flights->isEmpty()) {
            $this->warn('কোনো ফ্লাইট পাওয়া যায়নি!');
            return;
        }

        $today = Carbon::today();
        $total = $flights->count();
        $pastCount = (int) floor($total * 0.35); // প্রায় ৩৫% ফ্লাইট গত ১ মাসের হিস্ট্রিতে যাবে

        foreach ($flights as $index => $flight) {
            // আগের ফ্লাইটের ডিউরেশন (মিনিট) ঠিক রাখা হচ্ছে
            $oldDep = Carbon::parse($flight->departure_time);
            $oldArr = Carbon::parse($flight->arrival_time);
            $durationMinutes = max(45, $oldDep->diffInMinutes($oldArr));

            if ($index < $pastCount) {
                // গত ১ মাসের (১ থেকে ২৮ দিন আগের) কোনো একটি তারিখ
                $daysOffset = -1 * (($index % 28) + 1);
            } else {
                // আজ (০) থেকে আগামী ১৫ দিনের মধ্যে কোনো একটি তারিখ
                $daysOffset = ($index - $pastCount) % 16;
            }

            // আগের সময় (ঘণ্টা ও মিনিট) বজায় রেখে শুধু তারিখটি আপডেট করা হচ্ছে
            $newDep = $today->copy()
                ->addDays($daysOffset)
                ->setTime($oldDep->hour, $oldDep->minute, 0);

            $newArr = $newDep->copy()->addMinutes($durationMinutes);

            $flight->update([
                'departure_time' => $newDep->format('Y-m-d H:i:s'),
                'arrival_time'   => $newArr->format('Y-m-d H:i:s'),
            ]);
        }

        $this->info("সফলভাবে {$total}টি ফ্লাইটের তারিখ আপডেট হয়েছে (Past 30 Days & Today + 15 Days)!");
    }
}