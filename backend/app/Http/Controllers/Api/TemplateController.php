<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\MessageTemplate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TemplateController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = MessageTemplate::query();

        if ($category = $request->query('category')) {
            if ($category !== 'all') {
                $query->where('category', $category);
            }
        }

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('body', 'like', "%{$search}%");
            });
        }

        return response()->json([
            'success' => true,
            'data' => $query->orderByDesc('id')->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:128'],
            'category' => ['nullable', 'string', 'max:64'],
            'template_scope' => ['sometimes', 'in:local_reusable,meta_reference'],
            'type' => ['sometimes', 'in:text,media'],
            'body' => ['required', 'string', 'max:4096'],
            'media_path' => ['nullable', 'string', 'max:255'],
            'media_type' => ['nullable', 'in:image,video,document,audio'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $template = MessageTemplate::create([
            'name' => $validated['name'],
            'category' => $validated['category'] ?? 'general',
            'template_scope' => $validated['template_scope'] ?? 'local_reusable',
            'type' => $validated['type'] ?? 'text',
            'body' => $validated['body'],
            'media_path' => $validated['media_path'] ?? null,
            'media_type' => $validated['media_type'] ?? null,
            'variables' => MessageTemplate::extractVariables($validated['body']),
            'is_active' => $validated['is_active'] ?? true,
        ]);

        AuditLog::record('template.created', MessageTemplate::class, $template->id, ['name' => $template->name], $request);

        return response()->json([
            'success' => true,
            'data' => $template,
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $template = MessageTemplate::findOrFail($id);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:128'],
            'category' => ['sometimes', 'string', 'max:64'],
            'template_scope' => ['sometimes', 'in:local_reusable,meta_reference'],
            'type' => ['sometimes', 'in:text,media'],
            'body' => ['sometimes', 'string', 'max:4096'],
            'media_path' => ['nullable', 'string', 'max:255'],
            'media_type' => ['nullable', 'in:image,video,document,audio'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        if (isset($validated['body'])) {
            $validated['variables'] = MessageTemplate::extractVariables($validated['body']);
        }

        $template->update($validated);
        AuditLog::record('template.updated', MessageTemplate::class, $template->id, [], $request);

        return response()->json([
            'success' => true,
            'data' => $template->fresh(),
        ]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $template = MessageTemplate::findOrFail($id);
        $template->delete();

        AuditLog::record('template.deleted', MessageTemplate::class, $template->id, [], $request);

        return response()->json([
            'success' => true,
            'message' => 'Template deleted successfully.',
        ]);
    }

    public function preview(Request $request, int $id): JsonResponse
    {
        $template = MessageTemplate::findOrFail($id);
        $values = $request->input('variables', []);

        return response()->json([
            'success' => true,
            'data' => [
                'rendered' => $template->renderBody(is_array($values) ? $values : []),
                'variables' => $template->variables ?? [],
            ],
        ]);
    }
}
