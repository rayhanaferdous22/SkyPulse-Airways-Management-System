<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('flights', function (Blueprint $table) {
            if (!Schema::hasColumn('flights', 'status')) {
                $table->string('status')->default('on_time')->after('available_seats'); // on_time, delayed, rescheduled, cancelled
            }
            if (!Schema::hasColumn('flights', 'delay_reason')) {
                $table->string('delay_reason')->nullable()->after('status');
            }
            if (!Schema::hasColumn('flights', 'original_departure_time')) {
                $table->dateTime('original_departure_time')->nullable()->after('delay_reason');
            }
            if (!Schema::hasColumn('flights', 'original_arrival_time')) {
                $table->dateTime('original_arrival_time')->nullable()->after('original_departure_time');
            }
        });
    }

    public function down(): void
    {
        Schema::table('flights', function (Blueprint $table) {
            $table->dropColumn([
                'status',
                'delay_reason',
                'original_departure_time',
                'original_arrival_time',
            ]);
        });
    }
};