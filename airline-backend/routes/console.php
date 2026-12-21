<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// every night at 12:00 AM, the flight dates will be automatically updated (Past 30 Days & Today + 15 Days)
Schedule::command('flights:sync-schedule')->dailyAt('00:00');