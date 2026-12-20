<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->string('payment_method')->default('Card')->after('total_price');
            $table->string('transaction_id')->nullable()->after('payment_method');
            $table->string('payment_status')->default('paid')->after('transaction_id');
            $table->timestamp('cancelled_at')->nullable()->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropColumn(['payment_method', 'transaction_id', 'payment_status', 'cancelled_at']);
        });
    }
};