<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->string('baggage_allowance')->default('20kg Standard')->after('seat_numbers');
            $table->string('promo_code')->nullable()->after('baggage_allowance');
            $table->decimal('discount_amount', 10, 2)->default(0)->after('promo_code');
        });
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropColumn(['baggage_allowance', 'promo_code', 'discount_amount']);
        });
    }
};