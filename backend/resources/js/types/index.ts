export interface User {
    id: number;
    name: string;
    email: string;
    created_at?: string;
}

export interface Tenant {
    id: number;
    name: string;
    slug: string;
    account_key: string;
    email: string | null;
    whatsapp_number: string | null;
    status: 'active' | 'suspended';
    workflows_enabled?: boolean;
    api_key_prefix: string;
    has_copyable_key?: boolean;
    webhook_url: string | null;
    has_webhook_secret: boolean;
    rate_limit_per_minute: number;
    last_api_used_at: string | null;
    notes: string | null;
    created_at: string;
    whatsapp?: {
        status: WhatsAppStatusValue;
        phone_number: string | null;
        display_name: string | null;
        last_connected_at: string | null;
    } | null;
    stats?: {
        contacts: number;
        messages: number;
    };
}

export interface WebhookDelivery {
    id: number;
    event: string;
    url: string;
    status: string;
    http_status: number | null;
    error_message: string | null;
    attempts: number;
    created_at: string;
}

export type WhatsAppStatusValue =
    | 'disconnected'
    | 'connecting'
    | 'waiting_for_qr'
    | 'connected'
    | 'reconnecting'
    | 'logged_out'
    | 'connection_error';

export interface WhatsAppConnectionStatus {
    status: WhatsAppStatusValue;
    phone_number: string | null;
    display_name: string | null;
    qr_code: string | null;
    qr_updated_at?: string | null;
    last_connected_at?: string | null;
    last_disconnected_at?: string | null;
    last_error?: string | null;
    service_reachable?: boolean;
}

export interface Tag {
    id: number;
    name: string;
    color: string;
    description?: string | null;
    contacts_count?: number;
}

export interface ContactConsent {
    id: number;
    status: 'pending' | 'opted_in' | 'opted_out';
    source: string;
    consented_at?: string | null;
    revoked_at?: string | null;
    notes?: string | null;
    created_at: string;
}

export interface Contact {
    id: number;
    name: string | null;
    whatsapp_number: string;
    email: string | null;
    company: string | null;
    notes: string | null;
    source: string;
    consent_status: 'pending' | 'opted_in' | 'opted_out';
    consent_source: string | null;
    consent_timestamp: string | null;
    opted_out_at: string | null;
    created_at: string;
    tags?: Tag[];
    consents?: ContactConsent[];
    conversations?: Conversation[];
}

export interface Conversation {
    id: number;
    contact_id: number;
    remote_jid: string;
    status: 'open' | 'resolved' | 'archived';
    unread_count: number;
    last_message_preview: string | null;
    last_message_at: string | null;
    assigned_user_id: number | null;
    human_takeover: boolean;
    human_takeover_at: string | null;
    contact?: Contact;
    assigned_user?: User | null;
}

export interface Message {
    id: number;
    conversation_id: number;
    contact_id: number;
    direction: 'incoming' | 'outgoing';
    type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'unsupported';
    whatsapp_message_id: string | null;
    remote_jid: string;
    content: string | null;
    media_path: string | null;
    media_mime: string | null;
    media_name: string | null;
    status: 'pending' | 'sent' | 'delivered' | 'read' | 'failed';
    error_message: string | null;
    sent_at: string;
    created_at: string;
}

export interface MessageTemplate {
    id: number;
    name: string;
    category: string;
    template_scope: 'local_reusable' | 'meta_reference';
    type: 'text' | 'media';
    body: string;
    media_path: string | null;
    media_type: string | null;
    variables: string[] | null;
    is_active: boolean;
    created_at: string;
}

export interface AutomationAction {
    type:
        | 'send_text'
        | 'send_template'
        | 'add_tag'
        | 'remove_tag'
        | 'assign_conversation'
        | 'wait_duration'
        | 'notify_admin'
        | 'trigger_ai';
    text?: string;
    template_id?: number;
    tag_name?: string;
    tag_id?: number;
    user_id?: number;
    seconds?: number;
    message?: string;
    prompt?: string;
}

export interface AutomationCondition {
    type:
        | 'keyword_contains'
        | 'has_tag'
        | 'within_time_window'
        | 'outside_time_window'
        | 'when_away_mode'
        | 'has_active_conversation'
        | 'automation_enabled';
    value?: string;
    start?: string;
    end?: string;
}

export interface AutomationRule {
    id: number;
    name: string;
    description: string | null;
    trigger_type: 'incoming_message' | 'first_message' | 'keyword_detected' | 'new_contact' | 'contact_tag' | 'scheduled_time';
    trigger_config: Record<string, any> | null;
    conditions: AutomationCondition[] | null;
    actions: AutomationAction[];
    is_active: boolean;
    priority: number;
    stop_on_match: boolean;
    cooldown_seconds: number;
    executions_count?: number;
    created_at: string;
}

export interface Campaign {
    id: number;
    name: string;
    message_template_id: number | null;
    message_body: string;
    status: 'draft' | 'scheduled' | 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
    filter_tags: number[] | null;
    rate_limit_per_minute: number;
    scheduled_at: string | null;
    started_at: string | null;
    completed_at: string | null;
    total_recipients: number;
    queued_count: number;
    sent_count: number;
    delivered_count: number;
    read_count: number;
    failed_count: number;
    created_at: string;
    template?: { id: number; name: string } | null;
    recipients?: Array<{
        id: number;
        status: string;
        attempts: number;
        last_error: string | null;
        sent_at: string | null;
        delivered_at: string | null;
        read_at: string | null;
        contact?: { id: number; name: string | null; whatsapp_number: string; consent_status: string };
    }>;
}
