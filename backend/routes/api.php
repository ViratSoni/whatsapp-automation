<?php

use App\Http\Controllers\Api\AiAssistantController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AutomationController;
use App\Http\Controllers\Api\CampaignController;
use App\Http\Controllers\Api\ContactController;
use App\Http\Controllers\Api\ConversationController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\InternalWhatsAppWebhookController;
use App\Http\Controllers\Api\MessageController;
use App\Http\Controllers\Api\PublicApiController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\TagController;
use App\Http\Controllers\Api\TemplateController;
use App\Http\Controllers\Api\TenantController;
use App\Http\Controllers\Api\WhatsAppConnectionController;
use App\Http\Controllers\Api\WorkflowController;
use App\Http\Controllers\Api\WorkflowCredentialController;
use App\Http\Controllers\Api\WorkflowWebhookController;
use Illuminate\Support\Facades\Route;

// Public authentication endpoints (rate-limited)
Route::prefix('auth')->middleware('throttle:20,1')->group(function () {
    Route::get('/csrf', [AuthController::class, 'csrf']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/password-reset/request', [AuthController::class, 'requestPasswordReset']);
    Route::post('/password-reset/confirm', [AuthController::class, 'resetPassword']);
});

// Internal webhook from local Node.js Baileys service (authenticated via X-Internal-Token)
Route::post('/internal/whatsapp/events', [InternalWhatsAppWebhookController::class, 'handle'])
    ->middleware('internal.whatsapp');

// Public inbound webhook trigger for active customer workflows (resolved by workflow UUID)
Route::post('/v1/workflows/{uuid}/trigger', [WorkflowWebhookController::class, 'trigger'])
    ->middleware('throttle:120,1');

// Public SaaS Customer API v1 (authenticated strictly by per-tenant Bearer secret key)
Route::prefix('v1')->middleware('tenant.api')->group(function () {
    // Account & WhatsApp Session
    Route::get('/account', [PublicApiController::class, 'account']);
    Route::post('/whatsapp/connect', [PublicApiController::class, 'connect']);
    Route::get('/whatsapp/status', [PublicApiController::class, 'status']);
    Route::post('/whatsapp/disconnect', [PublicApiController::class, 'disconnect']);

    // Messages (text, templates, PDF/media multipart or base64) & Message Statuses
    Route::post('/messages/send', [PublicApiController::class, 'sendMessage']);
    Route::get('/messages', [PublicApiController::class, 'messages']);
    Route::get('/messages/{id}', [PublicApiController::class, 'messageStatus']);

    // Conversations
    Route::get('/conversations', [ConversationController::class, 'index']);
    Route::get('/conversations/{id}/messages', [ConversationController::class, 'messages']);
    Route::patch('/conversations/{id}', [ConversationController::class, 'update']);

    // Contacts & Tags
    Route::get('/contacts/export', [ContactController::class, 'export']);
    Route::post('/contacts/import', [ContactController::class, 'import']);
    Route::get('/contacts', [ContactController::class, 'index']);
    Route::post('/contacts', [ContactController::class, 'store']);
    Route::get('/contacts/{id}', [ContactController::class, 'show']);
    Route::put('/contacts/{id}', [ContactController::class, 'update']);
    Route::delete('/contacts/{id}', [ContactController::class, 'destroy']);

    Route::get('/tags', [TagController::class, 'index']);
    Route::post('/tags', [TagController::class, 'store']);
    Route::delete('/tags/{id}', [TagController::class, 'destroy']);

    // Templates
    Route::get('/templates', [TemplateController::class, 'index']);
    Route::post('/templates', [TemplateController::class, 'store']);
    Route::put('/templates/{id}', [TemplateController::class, 'update']);
    Route::delete('/templates/{id}', [TemplateController::class, 'destroy']);
    Route::post('/templates/{id}/preview', [TemplateController::class, 'preview']);

    // Automations & Busy/Away Mode
    Route::get('/automations/executions', [AutomationController::class, 'executions']);
    Route::get('/automations/logs', [AutomationController::class, 'logs']);
    Route::post('/automations/busy-mode', [PublicApiController::class, 'setBusyMode']);
    Route::post('/automations/simulate', [PublicApiController::class, 'simulateAutomation']);
    Route::get('/automations', [AutomationController::class, 'index']);
    Route::post('/automations', [AutomationController::class, 'store']);
    Route::put('/automations/{id}', [AutomationController::class, 'update']);
    Route::post('/automations/{id}/toggle', [AutomationController::class, 'toggle']);
    Route::delete('/automations/{id}', [AutomationController::class, 'destroy']);

    // AI Assistant (Answer inquiries using business knowledge & FAQs)
    Route::get('/ai/config', [AiAssistantController::class, 'config']);
    Route::put('/ai/config', [AiAssistantController::class, 'update']);
    Route::post('/ai/test', [AiAssistantController::class, 'test']);

    // Workspace Settings (Busy mode, Business hours, Opt-out keywords)
    Route::get('/settings', [PublicApiController::class, 'getSettings']);
    Route::put('/settings', [PublicApiController::class, 'updateSettings']);

    // Campaigns
    Route::get('/campaigns', [CampaignController::class, 'index']);
    Route::post('/campaigns', [CampaignController::class, 'store']);
    Route::get('/campaigns/{id}', [CampaignController::class, 'show']);
    Route::post('/campaigns/{id}/start', [CampaignController::class, 'start']);
    Route::post('/campaigns/{id}/pause', [CampaignController::class, 'pause']);
    Route::post('/campaigns/{id}/resume', [CampaignController::class, 'resume']);
    Route::post('/campaigns/{id}/cancel', [CampaignController::class, 'cancel']);

    // Reports & Webhook Logs
    Route::get('/reports', [ReportController::class, 'index']);
    Route::get('/webhooks', [PublicApiController::class, 'webhooks']);

    // Visual Workflows (n8n-style DAG Engine)
    Route::get('/workflows/diagnostics', [WorkflowController::class, 'diagnostics']);
    Route::get('/workflows', [WorkflowController::class, 'index']);
    Route::post('/workflows', [WorkflowController::class, 'store']);
    Route::get('/workflows/{id}', [WorkflowController::class, 'show']);
    Route::put('/workflows/{id}', [WorkflowController::class, 'update']);
    Route::post('/workflows/{id}/toggle', [WorkflowController::class, 'toggle']);
    Route::post('/workflows/{id}/test', [WorkflowController::class, 'test']);
    Route::delete('/workflows/{id}', [WorkflowController::class, 'destroy']);
    Route::get('/workflows/{id}/executions', [WorkflowController::class, 'executions']);
    Route::get('/workflow-executions/{executionId}/logs', [WorkflowController::class, 'executionLogs']);
    Route::get('/workflow-credentials', [WorkflowCredentialController::class, 'index']);
    Route::post('/workflow-credentials', [WorkflowCredentialController::class, 'store']);
    Route::delete('/workflow-credentials/{id}', [WorkflowCredentialController::class, 'destroy']);
});

// Authenticated platform administrator APIs
Route::middleware(['auth', 'admin.tenant', 'throttle:120,1'])->group(function () {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::put('/auth/profile', [AuthController::class, 'updateProfile']);

    // Multi-tenant Customer & Secret Key Management
    Route::get('/tenants/postman-collection', [TenantController::class, 'postmanCollection']);
    Route::get('/tenants', [TenantController::class, 'index']);
    Route::post('/tenants', [TenantController::class, 'store']);
    Route::put('/tenants/{id}', [TenantController::class, 'update']);
    Route::post('/tenants/{id}/rotate-key', [TenantController::class, 'rotateApiKey']);
    Route::post('/tenants/{id}/reveal-key', [TenantController::class, 'revealApiKey']);
    Route::post('/tenants/{id}/rotate-webhook-secret', [TenantController::class, 'rotateWebhookSecret']);
    Route::get('/tenants/{id}/webhooks', [TenantController::class, 'webhooks']);
    Route::delete('/tenants/{id}', [TenantController::class, 'destroy']);

    // Dashboard (scoped to active workspace via X-Tenant-Id)
    Route::get('/dashboard', [DashboardController::class, 'index']);

    // WhatsApp Connection
    Route::prefix('whatsapp')->group(function () {
        Route::post('/connect', [WhatsAppConnectionController::class, 'connect']);
        Route::get('/status', [WhatsAppConnectionController::class, 'status']);
        Route::post('/disconnect', [WhatsAppConnectionController::class, 'disconnect']);
    });

    // Inbox & Messages
    Route::get('/conversations', [ConversationController::class, 'index']);
    Route::get('/conversations/{id}/messages', [ConversationController::class, 'messages']);
    Route::patch('/conversations/{id}', [ConversationController::class, 'update']);
    Route::post('/messages/send', [MessageController::class, 'send']);

    // Contacts & Tags
    Route::get('/contacts/export', [ContactController::class, 'export']);
    Route::post('/contacts/import', [ContactController::class, 'import']);
    Route::get('/contacts', [ContactController::class, 'index']);
    Route::post('/contacts', [ContactController::class, 'store']);
    Route::get('/contacts/{id}', [ContactController::class, 'show']);
    Route::put('/contacts/{id}', [ContactController::class, 'update']);
    Route::delete('/contacts/{id}', [ContactController::class, 'destroy']);
    Route::post('/contacts/{id}/conversation', [ContactController::class, 'startConversation']);

    Route::get('/tags', [TagController::class, 'index']);
    Route::post('/tags', [TagController::class, 'store']);
    Route::delete('/tags/{id}', [TagController::class, 'destroy']);

    // Templates
    Route::get('/templates', [TemplateController::class, 'index']);
    Route::post('/templates', [TemplateController::class, 'store']);
    Route::put('/templates/{id}', [TemplateController::class, 'update']);
    Route::delete('/templates/{id}', [TemplateController::class, 'destroy']);
    Route::post('/templates/{id}/preview', [TemplateController::class, 'preview']);

    // Automations & Busy/Away Mode
    Route::get('/automations/executions', [AutomationController::class, 'executions']);
    Route::get('/automations/logs', [AutomationController::class, 'logs']);
    Route::post('/automations/busy-mode', [PublicApiController::class, 'setBusyMode']);
    Route::post('/automations/simulate', [PublicApiController::class, 'simulateAutomation']);
    Route::get('/automations', [AutomationController::class, 'index']);
    Route::post('/automations', [AutomationController::class, 'store']);
    Route::put('/automations/{id}', [AutomationController::class, 'update']);
    Route::post('/automations/{id}/toggle', [AutomationController::class, 'toggle']);
    Route::delete('/automations/{id}', [AutomationController::class, 'destroy']);

    // AI Assistant (Answer inquiries using business knowledge & FAQs)
    Route::get('/ai/config', [AiAssistantController::class, 'config']);
    Route::put('/ai/config', [AiAssistantController::class, 'update']);
    Route::post('/ai/test', [AiAssistantController::class, 'test']);

    // Workspace Settings (Busy mode, Business hours, Opt-out keywords)
    Route::get('/settings', [PublicApiController::class, 'getSettings']);
    Route::put('/settings', [PublicApiController::class, 'updateSettings']);

    // Campaigns
    Route::get('/campaigns', [CampaignController::class, 'index']);
    Route::post('/campaigns', [CampaignController::class, 'store']);
    Route::get('/campaigns/{id}', [CampaignController::class, 'show']);
    Route::post('/campaigns/{id}/start', [CampaignController::class, 'start']);
    Route::post('/campaigns/{id}/pause', [CampaignController::class, 'pause']);
    Route::post('/campaigns/{id}/resume', [CampaignController::class, 'resume']);
    Route::post('/campaigns/{id}/cancel', [CampaignController::class, 'cancel']);
    Route::delete('/campaigns/{id}', [CampaignController::class, 'destroy']);

    // AI Assistant
    Route::get('/ai/config', [AiAssistantController::class, 'config']);
    Route::put('/ai/config', [AiAssistantController::class, 'update']);
    Route::post('/ai/test', [AiAssistantController::class, 'test']);

    // Reports & Settings
    Route::get('/reports', [ReportController::class, 'index']);
    Route::get('/settings', [SettingsController::class, 'index']);
    Route::put('/settings', [SettingsController::class, 'update']);

    // Visual Workflows (n8n-style DAG Engine)
    Route::get('/workflows/diagnostics', [WorkflowController::class, 'diagnostics']);
    Route::get('/workflows', [WorkflowController::class, 'index']);
    Route::post('/workflows', [WorkflowController::class, 'store']);
    Route::get('/workflows/{id}', [WorkflowController::class, 'show']);
    Route::put('/workflows/{id}', [WorkflowController::class, 'update']);
    Route::post('/workflows/{id}/toggle', [WorkflowController::class, 'toggle']);
    Route::post('/workflows/{id}/test', [WorkflowController::class, 'test']);
    Route::delete('/workflows/{id}', [WorkflowController::class, 'destroy']);
    Route::get('/workflows/{id}/executions', [WorkflowController::class, 'executions']);
    Route::get('/workflow-executions/{executionId}/logs', [WorkflowController::class, 'executionLogs']);
    Route::get('/workflow-credentials', [WorkflowCredentialController::class, 'index']);
    Route::post('/workflow-credentials', [WorkflowCredentialController::class, 'store']);
    Route::delete('/workflow-credentials/{id}', [WorkflowCredentialController::class, 'destroy']);
});
