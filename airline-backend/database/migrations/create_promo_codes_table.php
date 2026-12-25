public function up(): void
{
    Schema::create('promo_codes', function (Blueprint $table) {
        $table->id();
        $table->string('code')->unique();
        $table->enum('type', ['percentage', 'fixed'])->default('percentage');
        $table->decimal('value', 10, 2);
        $table->decimal('max_discount', 10, 2)->nullable();
        $table->date('expires_at')->nullable();
        $table->boolean('is_active')->default(true);
        $table->timestamps();
    });
}