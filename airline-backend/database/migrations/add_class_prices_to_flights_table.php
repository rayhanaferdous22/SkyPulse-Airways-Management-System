<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('flights', function (Blueprint $table) {
            if (!Schema::hasColumn('flights', 'business_price')) {
                $table->decimal('business_price', 10, 2)->nullable();
            }
            if (!Schema::hasColumn('flights', 'first_class_price')) {
                $table->decimal('first_class_price', 10, 2)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('flights', function (Blueprint $table) {
            if (Schema::hasColumn('flights', 'business_price')) {
                $table->dropColumn('business_price');
            }
            if (Schema::hasColumn('flights', 'first_class_price')) {
                $table->dropColumn('first_class_price');
            }
        });
    }
};