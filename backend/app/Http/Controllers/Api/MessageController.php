<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Conversation;
use App\Services\MessageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class MessageController extends Controller
{
    public function __construct(
        protected MessageService $messageService
    ) {}

    public function send(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'conversation_id' => ['nullable', 'integer', 'exists:conversations,id'],
            'phone_number' => ['nullable', 'string', 'max:32'],
            'name' => ['nullable', 'string', 'max:160'],
            'content' => ['nullable', 'string', 'max:4096'],
            'attachment' => ['nullable', 'file', 'max:16384', 'mimes:jpg,jpeg,png,webp,gif,pdf,doc,docx,xls,xlsx,csv,txt,mp4,mp3,ogg'],
        ]);

        if (empty($validated['conversation_id']) && empty($validated['phone_number'])) {
            return response()->json([
                'success' => false,
                'message' => 'Either conversation_id or phone_number is required.',
            ], 422);
        }

        if (empty($validated['content']) && ! $request->hasFile('attachment')) {
            return response()->json([
                'success' => false,
                'message' => 'Message content or attachment is required.',
            ], 422);
        }

        if (! empty($validated['conversation_id'])) {
            $conversation = Conversation::with('contact')->findOrFail($validated['conversation_id']);
        } else {
            [, $conversation] = $this->messageService->findOrCreateContactAndConversation(
                $validated['phone_number'],
                $validated['name'] ?? null
            );
        }

        if ($request->hasFile('attachment')) {
            $file = $request->file('attachment');
            $storedPath = $file->store('whatsapp-media', 'public');
            $absolutePath = Storage::disk('public')->path($storedPath);
            $mime = $file->getMimeType() ?: 'application/octet-stream';

            $mediaType = match (true) {
                str_starts_with($mime, 'image/') => 'image',
                str_starts_with($mime, 'video/') => 'video',
                str_starts_with($mime, 'audio/') => 'audio',
                default => 'document',
            };

            $message = $this->messageService->sendMedia(
                $conversation,
                $absolutePath,
                '/storage/'.$storedPath,
                $mediaType,
                $mime,
                $file->getClientOriginalName(),
                $validated['content'] ?? null,
                ['sent_by_user_id' => $request->user()?->id]
            );
        } else {
            $message = $this->messageService->sendText(
                $conversation,
                (string) $validated['content'],
                ['sent_by_user_id' => $request->user()?->id]
            );
        }

        $statusCode = $message->status === 'failed' ? 502 : 200;

        return response()->json([
            'success' => $message->status !== 'failed',
            'data' => $message,
            'message' => $message->status === 'failed' ? ($message->error_message ?? 'Message failed to send.') : 'Message processed.',
        ], $statusCode);
    }
}
