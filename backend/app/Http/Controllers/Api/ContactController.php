<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Contact;
use App\Models\ContactConsent;
use App\Models\ContactTag;
use App\Models\Conversation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ContactController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Contact::query()->with('tags');

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('whatsapp_number', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('company', 'like', "%{$search}%");
            });
        }

        if ($tagId = $request->query('tag_id')) {
            $query->whereHas('tags', fn ($tq) => $tq->where('tags.id', $tagId));
        }

        if ($consent = $request->query('consent_status')) {
            if ($consent !== 'all') {
                $query->where('consent_status', $consent);
            }
        }

        $contacts = $query->orderByDesc('id')->paginate((int) $request->query('per_page', 20));

        return response()->json([
            'success' => true,
            'data' => $contacts,
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $contact = Contact::with([
            'tags',
            'consents' => fn ($q) => $q->orderByDesc('id'),
            'conversations' => fn ($q) => $q->orderByDesc('last_message_at'),
        ])->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $contact,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['nullable', 'string', 'max:160'],
            'whatsapp_number' => ['required', 'string', 'max:32'],
            'email' => ['nullable', 'email', 'max:160'],
            'company' => ['nullable', 'string', 'max:160'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'source' => ['nullable', 'string', 'max:64'],
            'consent_status' => ['sometimes', 'in:pending,opted_in,opted_out'],
            'consent_source' => ['nullable', 'string', 'max:64'],
            'tag_ids' => ['sometimes', 'array'],
            'tag_ids.*' => ['integer', 'exists:tags,id'],
        ]);

        $normalized = Contact::normalizeNumber($validated['whatsapp_number']);
        if (strlen($normalized) < 7) {
            return response()->json([
                'success' => false,
                'message' => 'Please enter a valid WhatsApp phone number with country code.',
            ], 422);
        }

        if (Contact::where('whatsapp_number', $normalized)->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'A contact with this WhatsApp number already exists.',
            ], 422);
        }

        $contact = DB::transaction(function () use ($validated, $normalized, $request) {
            $consentStatus = $validated['consent_status'] ?? 'pending';
            $consentSource = $validated['consent_source'] ?? ($consentStatus === 'opted_in' ? 'manual_entry' : null);

            $contact = Contact::create([
                'name' => $validated['name'] ?? $normalized,
                'whatsapp_number' => $normalized,
                'email' => $validated['email'] ?? null,
                'company' => $validated['company'] ?? null,
                'notes' => $validated['notes'] ?? null,
                'source' => $validated['source'] ?? 'manual',
                'consent_status' => $consentStatus,
                'consent_source' => $consentSource,
                'consent_timestamp' => $consentStatus === 'opted_in' ? now() : null,
                'opted_out_at' => $consentStatus === 'opted_out' ? now() : null,
            ]);

            if ($consentStatus !== 'pending') {
                ContactConsent::create([
                    'contact_id' => $contact->id,
                    'status' => $consentStatus,
                    'source' => $consentSource ?? 'manual',
                    'consented_at' => $consentStatus === 'opted_in' ? now() : null,
                    'revoked_at' => $consentStatus === 'opted_out' ? now() : null,
                    'ip_address' => $request->ip(),
                ]);
            }

            if (! empty($validated['tag_ids'])) {
                $this->syncTagsWithAudit($contact, $validated['tag_ids'], $request->user()?->id, 'manual');
            }

            return $contact;
        });

        AuditLog::record('contact.created', Contact::class, $contact->id, ['whatsapp_number' => $normalized], $request);

        return response()->json([
            'success' => true,
            'data' => $contact->load('tags'),
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $contact = Contact::findOrFail($id);

        $validated = $request->validate([
            'name' => ['nullable', 'string', 'max:160'],
            'whatsapp_number' => ['sometimes', 'string', 'max:32'],
            'email' => ['nullable', 'email', 'max:160'],
            'company' => ['nullable', 'string', 'max:160'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'consent_status' => ['sometimes', 'in:pending,opted_in,opted_out'],
            'consent_source' => ['nullable', 'string', 'max:64'],
            'tag_ids' => ['sometimes', 'array'],
            'tag_ids.*' => ['integer', 'exists:tags,id'],
        ]);

        if (isset($validated['whatsapp_number'])) {
            $normalized = Contact::normalizeNumber($validated['whatsapp_number']);
            if (strlen($normalized) < 7) {
                return response()->json(['success' => false, 'message' => 'Invalid WhatsApp phone number.'], 422);
            }
            $duplicate = Contact::where('whatsapp_number', $normalized)->where('id', '!=', $contact->id)->exists();
            if ($duplicate) {
                return response()->json(['success' => false, 'message' => 'Another contact already uses this WhatsApp number.'], 422);
            }
            $validated['whatsapp_number'] = $normalized;
        }

        DB::transaction(function () use ($contact, $validated, $request) {
            $previousConsent = $contact->consent_status;
            $newConsent = $validated['consent_status'] ?? $previousConsent;

            if ($newConsent !== $previousConsent) {
                if ($newConsent === 'opted_in') {
                    $validated['consent_timestamp'] = now();
                    $validated['opted_out_at'] = null;
                    $validated['consent_source'] = $validated['consent_source'] ?? 'admin_update';
                } elseif ($newConsent === 'opted_out') {
                    $validated['opted_out_at'] = now();
                    $validated['consent_source'] = $validated['consent_source'] ?? 'admin_update';
                }

                ContactConsent::create([
                    'contact_id' => $contact->id,
                    'status' => $newConsent,
                    'source' => $validated['consent_source'] ?? 'admin_update',
                    'consented_at' => $newConsent === 'opted_in' ? now() : null,
                    'revoked_at' => $newConsent === 'opted_out' ? now() : null,
                    'ip_address' => $request->ip(),
                ]);
            }

            $contact->update(collect($validated)->except(['tag_ids'])->toArray());

            if (array_key_exists('tag_ids', $validated)) {
                $this->syncTagsWithAudit($contact, $validated['tag_ids'], $request->user()?->id, 'manual');
            }
        });

        AuditLog::record('contact.updated', Contact::class, $contact->id, [], $request);

        return response()->json([
            'success' => true,
            'data' => $contact->fresh(['tags']),
        ]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $contact = Contact::findOrFail($id);
        $contact->delete();

        AuditLog::record('contact.deleted', Contact::class, $contact->id, [], $request);

        return response()->json([
            'success' => true,
            'message' => 'Contact deleted successfully.',
        ]);
    }

    public function startConversation(Request $request, int $id): JsonResponse
    {
        $contact = Contact::findOrFail($id);
        $remoteJid = $contact->whatsapp_number.'@s.whatsapp.net';

        $conversation = Conversation::firstOrCreate(
            ['remote_jid' => $remoteJid],
            ['contact_id' => $contact->id, 'status' => 'open', 'unread_count' => 0]
        );

        return response()->json([
            'success' => true,
            'data' => $conversation->load('contact.tags'),
        ]);
    }

    public function import(Request $request): JsonResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt', 'max:5120'],
        ]);

        $handle = fopen($request->file('file')->getRealPath(), 'r');
        if (! $handle) {
            return response()->json(['success' => false, 'message' => 'Unable to read CSV file.'], 422);
        }

        $header = fgetcsv($handle);
        if (! is_array($header)) {
            fclose($handle);

            return response()->json(['success' => false, 'message' => 'Empty or invalid CSV file.'], 422);
        }

        $columns = array_map(fn ($col) => strtolower(trim((string) $col)), $header);
        $created = 0;
        $skipped = 0;

        DB::transaction(function () use ($handle, $columns, &$created, &$skipped) {
            while (($row = fgetcsv($handle)) !== false) {
                if (count($row) !== count($columns)) {
                    $skipped++;
                    continue;
                }
                $data = array_combine($columns, $row);
                $rawNumber = $data['whatsapp_number'] ?? $data['phone'] ?? $data['number'] ?? '';
                $normalized = Contact::normalizeNumber((string) $rawNumber);

                if (strlen($normalized) < 7 || Contact::withTrashed()->where('whatsapp_number', $normalized)->exists()) {
                    $skipped++;
                    continue;
                }

                // Imported contacts NEVER default to opted_in for unsolicited marketing
                $consent = in_array(strtolower((string) ($data['consent_status'] ?? '')), ['opted_in', 'opted_out', 'pending'], true)
                    ? strtolower((string) $data['consent_status'])
                    : 'pending';

                $contact = Contact::create([
                    'name' => trim((string) ($data['name'] ?? '')) ?: $normalized,
                    'whatsapp_number' => $normalized,
                    'email' => trim((string) ($data['email'] ?? '')) ?: null,
                    'company' => trim((string) ($data['company'] ?? '')) ?: null,
                    'notes' => trim((string) ($data['notes'] ?? '')) ?: null,
                    'source' => 'csv_import',
                    'consent_status' => $consent,
                    'consent_source' => $consent === 'opted_in' ? 'csv_import_verified' : null,
                    'consent_timestamp' => $consent === 'opted_in' ? now() : null,
                ]);

                if ($consent !== 'pending') {
                    ContactConsent::create([
                        'contact_id' => $contact->id,
                        'status' => $consent,
                        'source' => 'csv_import',
                        'consented_at' => $consent === 'opted_in' ? now() : null,
                        'revoked_at' => $consent === 'opted_out' ? now() : null,
                    ]);
                }

                $created++;
            }
        });

        fclose($handle);

        AuditLog::record('contact.csv_imported', Contact::class, null, ['created' => $created, 'skipped' => $skipped], $request);

        return response()->json([
            'success' => true,
            'data' => [
                'created' => $created,
                'skipped' => $skipped,
            ],
            'message' => "Imported {$created} contacts ({$skipped} skipped as invalid or duplicate).",
        ]);
    }

    public function export(): StreamedResponse
    {
        $filename = 'contacts-'.now()->format('Ymd-His').'.csv';

        return response()->streamDownload(function () {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['id', 'name', 'whatsapp_number', 'email', 'company', 'tags', 'consent_status', 'consent_source', 'source', 'created_at']);

            Contact::with('tags')->orderBy('id')->chunk(200, function ($contacts) use ($out) {
                foreach ($contacts as $c) {
                    fputcsv($out, [
                        $c->id,
                        $c->name,
                        $c->whatsapp_number,
                        $c->email,
                        $c->company,
                        $c->tags->pluck('name')->implode('; '),
                        $c->consent_status,
                        $c->consent_source,
                        $c->source,
                        $c->created_at?->toIso8601String(),
                    ]);
                }
            });

            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv']);
    }

    protected function syncTagsWithAudit(Contact $contact, array $tagIds, ?int $userId, string $source): void
    {
        $existingIds = $contact->tags()->pluck('tags.id')->all();
        $contact->tags()->sync($tagIds);
        $addedIds = array_diff($tagIds, $existingIds);

        foreach ($addedIds as $tagId) {
            ContactTag::create([
                'contact_id' => $contact->id,
                'tag_id' => $tagId,
                'assigned_by' => $userId,
                'source' => $source,
            ]);
        }
    }
}
