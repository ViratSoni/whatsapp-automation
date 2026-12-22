<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Conversation;
use App\Models\Message;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ConversationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Conversation::query()
            ->with(['contact.tags', 'assignedUser:id,name,email']);

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('last_message_preview', 'like', "%{$search}%")
                    ->orWhereHas('contact', function ($cq) use ($search) {
                        $cq->where('name', 'like', "%{$search}%")
                            ->orWhere('whatsapp_number', 'like', "%{$search}%");
                    });
            });
        }

        if ($status = $request->query('status')) {
            if ($status !== 'all') {
                $query->where('status', $status);
            }
        }

        if ($request->boolean('unread_only')) {
            $query->where('unread_count', '>', 0);
        }

        if ($request->boolean('human_takeover')) {
            $query->where('human_takeover', true);
        }

        if ($tagId = $request->query('tag_id')) {
            $query->whereHas('contact.tags', fn ($tq) => $tq->where('tags.id', $tagId));
        }

        $conversations = $query
            ->orderByDesc('last_message_at')
            ->orderByDesc('id')
            ->paginate((int) $request->query('per_page', 30));

        return response()->json([
            'success' => true,
            'data' => $conversations,
        ]);
    }

    public function messages(Request $request, int $id): JsonResponse
    {
        $conversation = Conversation::with(['contact.tags', 'assignedUser:id,name,email'])->findOrFail($id);

        if ($request->boolean('mark_read', true) && $conversation->unread_count > 0) {
            $conversation->update(['unread_count' => 0]);
        }

        $messages = Message::where('conversation_id', $conversation->id)
            ->orderBy('sent_at')
            ->orderBy('id')
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'conversation' => $conversation->fresh(['contact.tags', 'assignedUser:id,name,email']),
                'messages' => $messages,
            ],
        ]);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $conversation = Conversation::findOrFail($id);

        $validated = $request->validate([
            'status' => ['sometimes', 'in:open,resolved,archived'],
            'human_takeover' => ['sometimes', 'boolean'],
            'assigned_user_id' => ['nullable', 'exists:users,id'],
            'unread_count' => ['sometimes', 'integer', 'min:0'],
        ]);

        if (array_key_exists('human_takeover', $validated)) {
            $validated['human_takeover_at'] = $validated['human_takeover'] ? now() : null;
            AuditLog::record(
                $validated['human_takeover'] ? 'conversation.human_takeover_enabled' : 'conversation.human_takeover_disabled',
                Conversation::class,
                $conversation->id,
                [],
                $request
            );
        }

        $conversation->update($validated);

        return response()->json([
            'success' => true,
            'data' => $conversation->fresh(['contact.tags', 'assignedUser:id,name,email']),
        ]);
    }
}
