<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('avatar')->nullable()->after('passport_number');
            $table->string('nationality')->nullable()->after('avatar');
            $table->date('date_of_birth')->nullable()->after('nationality');
            $table->string('seat_preference')->default('Any')->after('date_of_birth');
            $table->string('meal_preference')->default('Standard')->after('seat_preference');
            $table->timestamp('password_changed_at')->nullable()->after('password');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'avatar',
                'nationality',
                'date_of_birth',
                'seat_preference',
                'meal_preference',
                'password_changed_at',
            ]);
        });
    }
};