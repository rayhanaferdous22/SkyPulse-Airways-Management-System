<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        if (!Schema::hasTable('airports')) {
            Schema::create('airports', function (Blueprint $table) {
                $table->id();
                $table->string('name');
                $table->string('code', 10)->unique();
                $table->string('city');
                $table->string('country');
                $table->timestamps();
            });

            // Default Airports Seed
            DB::table('airports')->insert([
                ['name' => 'Hazrat Shahjalal International Airport', 'code' => 'DAC', 'city' => 'Dhaka', 'country' => 'Bangladesh', 'created_at' => now(), 'updated_at' => now()],
                ['name' => "Cox's Bazar Airport", 'code' => 'CXB', 'city' => "Cox's Bazar", 'country' => 'Bangladesh', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'Shah Amanat International Airport', 'code' => 'CGP', 'city' => 'Chattogram', 'country' => 'Bangladesh', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'Osmani International Airport', 'code' => 'ZYL', 'city' => 'Sylhet', 'country' => 'Bangladesh', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'Dubai International Airport', 'code' => 'DXB', 'city' => 'Dubai', 'country' => 'UAE', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'Changi Airport', 'code' => 'SIN', 'city' => 'Singapore', 'country' => 'Singapore', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'Kuala Lumpur International Airport', 'code' => 'KUL', 'city' => 'Kuala Lumpur', 'country' => 'Malaysia', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'Heathrow Airport', 'code' => 'LHR', 'city' => 'London', 'country' => 'UK', 'created_at' => now(), 'updated_at' => now()],
            ]);
        }

        if (Schema::hasTable('bookings')) {
            Schema::table('bookings', function (Blueprint $table) {
                if (!Schema::hasColumn('bookings', 'passport_nid')) {
                    $table->string('passport_nid')->nullable()->after('passenger_email');
                }
                if (!Schema::hasColumn('bookings', 'passenger_phone')) {
                    $table->string('passenger_phone')->nullable()->after('passport_nid');
                }
                if (!Schema::hasColumn('bookings', 'emergency_contact')) {
                    $table->string('emergency_contact')->nullable()->after('passenger_phone');
                }
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('airports');
    }
};