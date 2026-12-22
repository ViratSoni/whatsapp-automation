<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\WorkflowCredential;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkflowCredentialController extends Controller
{
    public function index(): JsonResponse
    {
        $credentials = WorkflowCredential::orderBy('name')->get(['id', 'name', 'type', 'created_at', 'updated_at']);

        return response()->json([
            'success' => true,
            'data' => $credentials,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'type' => ['required', 'in:bearer,api_key,basic,openai'],
            'data' => ['required', 'array'],
        ]);

        $credential = WorkflowCredential::create([
            'name' => $validated['name'],
            'type' => $validated['type'],
            'encrypted_data' => $validated['data'],
        ]);

        return response()->json([
            'success' => true,
            'data' => $credential->only(['id', 'name', 'type', 'created_at']),
            'message' => 'Credential saved securely.',
        ], 201);
    }

    public function destroy(int $id): JsonResponse
    {
        $credential = WorkflowCredential::findOrFail($id);
        $credential->delete();

        return response()->json([
            'success' => true,
            'message' => 'Credential deleted.',
        ]);
    }
}
