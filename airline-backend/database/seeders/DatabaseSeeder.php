<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Admin Account Creation
        User::create([
            'name' => 'System Admin',
            'email' => 'admin@airastra.com',
            'password' => Hash::make('password123'),
            'role' => 'admin',
        ]);

        // General Passenger Account Creation
        User::create([
            'name' => 'User Passenger',
            'email' => 'user@gmail.com',
            'password' => Hash::make('password123'),
            'role' => 'user',
        ]);
    }
}