<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
   public function up(): void
{
    Schema::create('failed_transactions', function (Blueprint $table) {
        $table->id();
        $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
        $table->foreignId('flight_id')->nullable()->constrained()->nullOnDelete();
        $table->string('passenger_name')->nullable();
        $table->string('seat_numbers')->nullable();
        $table->decimal('attempted_amount', 10, 2)->default(0);
        $table->string('payment_method', 50)->nullable();
        $table->string('payment_account', 100)->nullable();
        $table->string('error_code', 50)->default('PAYMENT_DECLINED');
        $table->string('failure_reason')->nullable();
        $table->timestamps();
    });
}
};
