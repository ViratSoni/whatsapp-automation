<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class WorkflowCredential extends Model
{
    use BelongsToTenant;

    protected $fillable = [
        'tenant_id',
        'name',
        'type',
        'encrypted_data',
    ];

    protected $hidden = [
        'encrypted_data',
    ];

    protected function casts(): array
    {
        return [
            'encrypted_data' => 'encrypted:array',
        ];
    }
}
