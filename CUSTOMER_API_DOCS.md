# WhatsApp Automation SaaS — Complete Customer API Reference (`/api/v1`)

**Base URL (Production):** `https://wp.denalan.com/api/v1`  
**Base URL (Local):** `http://127.0.0.1:8000/api/v1`

> Import [whatsapp-saas-api.postman_collection.json](file:///c:/wamp64/www/personal-git/whatsapp-automation/whatsapp-saas-api.postman_collection.json) into Postman or Insomnia to test every endpoint below immediately.

---

## Authentication & Global Headers

Every `/api/v1/*` endpoint requires your account's secret key (`wp_live_...`).

| Header | Required | Value |
| --- | --- | --- |
| `Authorization` | Yes (or `X-Api-Key`) | `Bearer wp_live_your_secret_key` |
| `X-Api-Key` | Alternative to `Authorization` | `wp_live_your_secret_key` |
| `Accept` | Recommended | `application/json` |
| `Content-Type` | Required for JSON bodies | `application/json` *(omit when using `multipart/form-data`)* |

### Rules & Error Codes
- **1 Account = 1 WhatsApp Number:** Each API key is bound to one registered WhatsApp number. Scanning a QR code from a different number or a number already linked to another account is automatically unlinked.
- **Phone Number Format:** Always include the country code without `+` or spaces (e.g., `919033802545`).
- **Rate Limits:** Per account (default `60` requests/minute).
- **Status Codes:** `200` / `201` Success · `401` Missing/Invalid key · `403` Suspended account · `404` Not found · `422` Validation / unregistered WhatsApp number / delivery failure · `429` Rate limited (`retry_after` seconds in body).

---

## 1. Account & WhatsApp Session

### 1.1 Get Account Info
`GET /api/v1/account`  
No parameters.

**Sample Response (`200`):**
```json
{
  "success": true,
  "data": {
    "id": 2,
    "name": "Acme Dental Clinic",
    "whatsapp_number": "919811110001",
    "status": "active",
    "rate_limit_per_minute": 60,
    "webhook_url": "https://customer-app.com/webhooks/whatsapp",
    "whatsapp": {
      "account_key": "tenant_2",
      "status": "connected",
      "phone_number": "919811110001",
      "display_name": "Acme Dental",
      "qr_code": null,
      "qr_updated_at": null,
      "last_connected_at": "2026-12-17T15:00:00+00:00",
      "last_disconnected_at": null,
      "last_error": null,
      "service_reachable": true
    }
  }
}
```

### 1.2 Start WhatsApp Connection (Generate QR)
`POST /api/v1/whatsapp/connect`  
No request body required.

**Response (`200`):** Returns `data` with `status` (`connecting`, `waiting_for_qr`, `connected`, etc.) and `qr_code` (if ready immediately).

### 1.3 Poll Status & QR Code
`GET /api/v1/whatsapp/status`  
No parameters. Poll every 2–3 seconds while `status` is `connecting` or `waiting_for_qr`.

**Sample Response (`200`):**
```json
{
  "success": true,
  "data": {
    "status": "waiting_for_qr",
    "phone_number": null,
    "display_name": null,
    "qr_code": "data:image/png;base64,iVBORw0KGgo...",
    "qr_updated_at": "2026-12-17T15:01:10+00:00",
    "last_connected_at": null,
    "last_error": null
  }
}
```
Possible `status` values: `disconnected`, `connecting`, `waiting_for_qr`, `connected`, `reconnecting`, `logged_out`, `connection_error`.

### 1.4 Disconnect / Logout WhatsApp
`POST /api/v1/whatsapp/disconnect`

| Body Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `logout` | boolean | No | `false` | `false` keeps session saved on disk; `true` logs out device and clears credentials |

```json
{
  "logout": false
}
```

---

## 2. Sending Messages & Attachments (Text, Template, PDF, Media)

### 2.1 Send Message
`POST /api/v1/messages/send`

At least one of `content`, `template_id`, `attachment`, or `media_base64` is required.

| Parameter | Type | Required | Constraints / Allowed Values | Description |
| --- | --- | --- | --- | --- |
| `phone_number` | string | **Yes** | Max 32 chars, include country code without `+` | Recipient WhatsApp number (e.g. `919033802545`) |
| `name` | string | No | Max 160 chars | Contact display name (used if contact is auto-created) |
| `content` | string | Conditional | Max 4096 chars | Text body (or caption when sending PDF/image/video/document) |
| `template_id` | integer | Conditional | Existing template `id` in your workspace | Renders saved template body instead of `content` |
| `variables` | object | No | Key-value map, e.g. `{"name":"Rahul"}` | Replaces `{{variable}}` placeholders when `template_id` is provided |
| `attachment` | file (`multipart/form-data`) | Conditional | Max 16 MB; `jpg,jpeg,png,webp,gif,pdf,doc,docx,xls,xlsx,csv,txt,mp4,mp3,ogg` | Binary file upload (PDF, image, doc, audio, video) |
| `media_base64` | string (JSON) | Conditional | Max 16 MB decoded; raw base64 or `data:<mime>;base64,...` | Base64-encoded PDF/image/document for JSON-only clients |
| `media_mime` | string (JSON) | No | Default `application/pdf`; allowed: `application/pdf`, `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `video/mp4`, `audio/mpeg`, `audio/ogg`, `text/plain`, `text/csv`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `application/vnd.ms-excel`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | MIME type of `media_base64` |
| `media_filename` | string (JSON) | No | Max 180 chars | Filename shown in WhatsApp (e.g. `invoice-104.pdf`) |

#### Example A — Send Plain Text (`application/json`)
```bash
curl -X POST http://127.0.0.1:8000/api/v1/messages/send \
  -H "Authorization: Bearer wp_live_xxx" \
  -H "Content-Type: application/json" \
  -d '{
    "phone_number": "919033802545",
    "name": "Rahul Sharma",
    "content": "Hello Rahul, your appointment is confirmed for 4 PM."
  }'
```

#### Example B — Send Saved Template (`application/json`)
```json
{
  "phone_number": "919033802545",
  "template_id": 1,
  "variables": {
    "name": "Rahul",
    "company": "Acme Corp"
  }
}
```

#### Example C — Attach PDF via `multipart/form-data`
```bash
curl -X POST http://127.0.0.1:8000/api/v1/messages/send \
  -H "Authorization: Bearer wp_live_xxx" \
  -F "phone_number=919033802545" \
  -F "content=Please find your invoice PDF attached." \
  -F "attachment=@C:/path/to/invoice.pdf"
```

#### Example D — Attach PDF via JSON Base64 (`application/json`)
```json
{
  "phone_number": "919033802545",
  "content": "Here is your receipt PDF.",
  "media_base64": "JVBERi0xLjQK...",
  "media_mime": "application/pdf",
  "media_filename": "receipt-104.pdf"
}
```

**Sample Response (`200`):**
```json
{
  "success": true,
  "data": {
    "id": 42,
    "conversation_id": 7,
    "contact_id": 5,
    "direction": "outgoing",
    "type": "document",
    "whatsapp_message_id": "3EB0A9C12F...",
    "remote_jid": "919033802545@s.whatsapp.net",
    "content": "Here is your receipt PDF.",
    "media_mime": "application/pdf",
    "media_name": "receipt-104.pdf",
    "status": "sent",
    "error_message": null,
    "sent_at": "2026-12-17T15:10:00+00:00",
    "updated_at": "2026-12-17T15:10:00+00:00"
  },
  "message": "Message sent."
}
```

---

## 3. Message Statuses

### 3.1 List Messages & Filter by Status
`GET /api/v1/messages`

| Query Parameter | Type | Required | Allowed / Default | Description |
| --- | --- | --- | --- | --- |
| `direction` | string | No | `incoming` \| `outgoing` | Filter by direction |
| `status` | string | No | `pending` \| `sent` \| `delivered` \| `read` \| `failed` | Filter by delivery status |
| `phone_number` | string | No | e.g. `919033802545` | Filter messages for a specific contact number |
| `per_page` | integer | No | `1`–`100` (default `30`) | Items per page |
| `page` | integer | No | Default `1` | Page number |

### 3.2 Get Single Message Status
`GET /api/v1/messages/{id}`

| Path Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | integer | **Yes** | Message `id` returned by `POST /api/v1/messages/send` |

**Sample Response (`200`):**
```json
{
  "success": true,
  "data": {
    "id": 42,
    "conversation_id": 7,
    "contact_id": 5,
    "direction": "outgoing",
    "type": "document",
    "whatsapp_message_id": "3EB0A9C12F...",
    "remote_jid": "919033802545@s.whatsapp.net",
    "content": "Here is your receipt PDF.",
    "media_mime": "application/pdf",
    "media_name": "receipt-104.pdf",
    "status": "delivered",
    "error_message": null,
    "sent_at": "2026-12-17T15:10:00+00:00",
    "updated_at": "2026-12-17T15:10:04+00:00",
    "contact": {
      "id": 5,
      "name": "Rahul Sharma",
      "whatsapp_number": "919033802545"
    }
  }
}
```

---

## 4. Conversations

### 4.1 List Conversations
`GET /api/v1/conversations`

| Query Parameter | Type | Required | Allowed / Default | Description |
| --- | --- | --- | --- | --- |
| `search` | string | No | Any string | Search contact name, number, or last message preview |
| `status` | string | No | `all` \| `open` \| `resolved` \| `archived` | Filter conversation status |
| `unread_only` | boolean (`1`/`0`) | No | `0` | Only return conversations with `unread_count > 0` |
| `human_takeover` | boolean (`1`/`0`) | No | `0` | Only return conversations paused for human takeover |
| `tag_id` | integer | No | Tag `id` | Filter by contact tag |
| `per_page` | integer | No | Default `30` | Items per page |

### 4.2 Get Messages in a Conversation
`GET /api/v1/conversations/{id}/messages`

| Parameter | Location | Type | Required | Default | Description |
| --- | --- | --- | --- | --- | --- |
| `id` | Path | integer | **Yes** | — | Conversation `id` |
| `mark_read` | Query | boolean (`1`/`0`) | No | `1` | Resets `unread_count` to `0` when `1` |

### 4.3 Update Conversation / Human Takeover
`PATCH /api/v1/conversations/{id}`

| Body Parameter | Type | Required | Allowed Values | Description |
| --- | --- | --- | --- | --- |
| `status` | string | No | `open` \| `resolved` \| `archived` | Conversation state |
| `human_takeover` | boolean | No | `true` \| `false` | `true` pauses automated & AI replies for this chat |
| `unread_count` | integer | No | `>= 0` | Manually override unread count |

---

## 5. Contacts & Tags

### 5.1 List Contacts
`GET /api/v1/contacts`

| Query Parameter | Type | Required | Allowed / Default | Description |
| --- | --- | --- | --- | --- |
| `search` | string | No | Any string | Searches `name`, `whatsapp_number`, `email`, `company` |
| `tag_id` | integer | No | Tag `id` | Filter by tag |
| `consent_status` | string | No | `all` \| `pending` \| `opted_in` \| `opted_out` | Filter by marketing consent status |
| `per_page` | integer | No | Default `20` | Items per page |

### 5.2 Create Contact
`POST /api/v1/contacts`

| Body Parameter | Type | Required | Constraints / Allowed Values | Description |
| --- | --- | --- | --- | --- |
| `whatsapp_number` | string | **Yes** | Max 32 chars, unique per account | Phone with country code (`919033802545`) |
| `name` | string | No | Max 160 chars | Contact name |
| `email` | string | No | Valid email, max 160 chars | Email address |
| `company` | string | No | Max 160 chars | Company name |
| `notes` | string | No | Max 2000 chars | Internal notes |
| `source` | string | No | Max 64 chars (default `manual`) | Lead source |
| `consent_status` | string | No | `pending` (default) \| `opted_in` \| `opted_out` | Consent status (campaigns only send to `opted_in`) |
| `consent_source` | string | No | Max 64 chars | Proof/origin of opt-in (e.g. `website_signup`) |
| `tag_ids` | integer[] | No | Array of existing tag IDs | Tags to attach |

### 5.3 Get Single Contact
`GET /api/v1/contacts/{id}` — Returns contact profile, `tags`, `consents` history, and `conversations`.

### 5.4 Update Contact
`PUT /api/v1/contacts/{id}` — Accepts any of `name`, `whatsapp_number`, `email`, `company`, `notes`, `consent_status`, `consent_source`, `tag_ids`.

### 5.5 Delete Contact
`DELETE /api/v1/contacts/{id}` — Soft-deletes the contact.

### 5.6 Import Contacts (CSV)
`POST /api/v1/contacts/import` (`multipart/form-data`)

| Parameter | Type | Required | Constraints | Description |
| --- | --- | --- | --- | --- |
| `file` | file | **Yes** | `.csv` / `.txt`, max 5 MB | Columns: `name,whatsapp_number,email,company,notes,consent_status` |

### 5.7 Export Contacts (CSV)
`GET /api/v1/contacts/export` — Streams a downloadable CSV of all contacts.

### 5.8 Tags
- `GET /api/v1/tags` — Lists all tags with `contacts_count`.
- `POST /api/v1/tags`:
  - `name` (string, **required**, max 64, unique per account)
  - `color` (string, optional, max 32, default `#16a34a`)
  - `description` (string, optional, max 255)
- `DELETE /api/v1/tags/{id}` — Deletes a tag.

---

## 6. Templates

### 6.1 List Templates
`GET /api/v1/templates`  
Optional query params: `category` (`all` or category string), `search` (string).

### 6.2 Create Template
`POST /api/v1/templates`

| Body Parameter | Type | Required | Constraints / Allowed Values | Description |
| --- | --- | --- | --- | --- |
| `name` | string | **Yes** | Max 128 chars | Template name |
| `body` | string | **Yes** | Max 4096 chars | Message text; placeholders like `{{name}}` are extracted automatically |
| `category` | string | No | Max 64 chars (default `general`) | e.g. `general`, `greeting`, `support`, `follow_up`, `utility` |
| `template_scope` | string | No | `local_reusable` (default) \| `meta_reference` | Clearly distinguishes local templates from Meta Cloud templates |
| `type` | string | No | `text` (default) \| `media` | Template type |
| `media_path` | string | No | Max 255 chars | Optional media path |
| `media_type` | string | No | `image` \| `video` \| `document` \| `audio` | Optional media type |
| `is_active` | boolean | No | Default `true` | Active flag |

### 6.3 Update / Delete / Preview Template
- `PUT /api/v1/templates/{id}` — Accepts any of the fields above.
- `DELETE /api/v1/templates/{id}` — Soft-deletes template.
- `POST /api/v1/templates/{id}/preview` — Body: `{"variables": {"name": "Rahul"}}`.

---

## 7. Automations

### 7.1 List Automations
`GET /api/v1/automations`

### 7.2 Create / Update Automation Rule
`POST /api/v1/automations` and `PUT /api/v1/automations/{id}` *(all fields optional on `PUT`)*

| Body Parameter | Type | Required on `POST` | Allowed Values / Structure | Description |
| --- | --- | --- | --- | --- |
| `name` | string | **Yes** | Max 160 chars | Rule name |
| `description` | string | No | Max 1000 chars | Rule description |
| `trigger_type` | string | **Yes** | `incoming_message` \| `first_message` \| `keyword_detected` \| `new_contact` \| `contact_tag` \| `scheduled_time` | Event that triggers this rule |
| `trigger_config` | object | No | For `keyword_detected`: `{"keywords":["PRICE","QUOTE"]}`<br>For `contact_tag`: `{"tag_name":"VIP"}`<br>For `scheduled_time`: `{"time":"09:00","tag_name":"VIP"}` | Trigger parameters |
| `conditions` | array | No | Items: `{"type":"keyword_contains\|has_tag\|within_time_window\|outside_time_window\|when_away_mode\|has_active_conversation\|automation_enabled","value":"...","start":"09:00","end":"18:00"}` | All conditions must pass |
| `actions` | array | **Yes** (`min:1`) | Each item requires `type`: `send_text`, `send_template`, `add_tag`, `remove_tag`, `assign_conversation`, `wait_duration`, `notify_admin`, `trigger_ai` | Ordered list of actions |
| `is_active` | boolean | No | Default `true` | Enable/disable rule |
| `priority` | integer | No | `1`–`1000` (default `100`) | Lower number runs first |
| `stop_on_match` | boolean | No | Default `false` | Stop evaluating lower-priority rules if matched |
| `cooldown_seconds` | integer | No | `0`–`86400` (default `0`) | Prevents re-running in same chat within cooldown |

#### Action Object Parameters (`actions[*]`)
- `send_text`: `{"type": "send_text", "text": "Hi {{name}}!"}`
- `send_template`: `{"type": "send_template", "template_id": 1}`
- `add_tag` / `remove_tag`: `{"type": "add_tag", "tag_name": "Lead"}` (or `tag_id`)
- `wait_duration`: `{"type": "wait_duration", "seconds": 30}` (runs remaining actions via persistent Laravel queue job)
- `notify_admin`: `{"type": "notify_admin", "message": "Customer asked for pricing"}`
- `trigger_ai`: `{"type": "trigger_ai"}`

### 7.3 Toggle, Delete, Executions & Logs
- `POST /api/v1/automations/{id}/toggle` — Flips `is_active`.
- `DELETE /api/v1/automations/{id}` — Soft-deletes rule.
- `GET /api/v1/automations/executions` — Query: `per_page` (default `25`).
- `GET /api/v1/automations/logs` — Query: `level` (`all` \| `info` \| `warning` \| `error`), `per_page` (default `30`).

### 7.4 Busy / Away Mode (Answer Automatically When Customer Is Busy)
`POST /api/v1/automations/busy-mode`

When enabled, any incoming inquiry that does not match a specific keyword rule (and if AI auto-reply is off) automatically receives your `away_message` once per `cooldown_minutes` per conversation.

| Body Parameter | Type | Required | Constraints / Default | Description |
| --- | --- | --- | --- | --- |
| `enabled` | boolean | **Yes** | `true` \| `false` | Turns Busy / Away mode ON or OFF |
| `message` | string | No | Max 2000 chars | Custom reply (supports `{{name}}`, `{{phone}}`, `{{company}}`) |
| `cooldown_minutes` | integer | No | `0`–`1440` (default `30`) | Prevents repeating busy reply to the same sender within cooldown |

```json
{
  "enabled": true,
  "message": "Hi {{name}}, I am currently busy with a client and will reply shortly!",
  "cooldown_minutes": 30
}
```

### 7.5 Test / Simulate Automation via API
`POST /api/v1/automations/simulate`

Test which rule, AI reply, or Busy/Away reply triggers for a customer inquiry—either as a `dry_run` preview or a live simulation (`send_real_reply: true`).

| Body Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `phone_number` | string | **Yes** | — | Simulated sender number (with country code, e.g. `919033802545`) |
| `name` | string | No | `"Test Customer"` | Simulated sender name |
| `content` | string | **Yes** | — | Sample incoming inquiry text (e.g. `"What is the PRICE?"`) |
| `send_real_reply` | boolean | No | `false` | `false`: dry-run preview; `true`: executes engine and sends real WhatsApp reply if connected |

### 7.6 Workspace Settings & AI Assistant APIs
- `GET /api/v1/settings` and `PUT /api/v1/settings` — Configure `business_name`, `business_hours`, `automation_enabled`, `away_mode_enabled`, `away_message`, `away_cooldown_minutes`, `opt_out_keywords`.
- `GET /api/v1/ai/config` and `PUT /api/v1/ai/config` — Configure `ai_enabled`, `ai_provider`, `ai_model`, `ai_tone`, `ai_system_instructions`, `ai_business_info`, `ai_faqs` (`[{"question":"...","answer":"..."}]`), `ai_fallback_response`, `ai_openai_api_key`.
- `POST /api/v1/ai/test` — Body: `{"prompt": "What are your working hours?"}` to test AI reply against your business knowledge.

---

## 8. Campaigns

Campaigns only target contacts with `consent_status = opted_in` and require `php artisan queue:work` running.

### 8.1 Create Campaign
`POST /api/v1/campaigns`

| Body Parameter | Type | Required | Constraints / Allowed Values | Description |
| --- | --- | --- | --- | --- |
| `name` | string | **Yes** | Max 160 chars | Campaign name |
| `message_body` | string | **Yes** | Max 4096 chars | Supports `{{name}}`, `{{phone}}`, `{{company}}`, `{{email}}` |
| `message_template_id` | integer | No | Existing template `id` | Optional linked template |
| `filter_tags` | integer[] | No | Array of tag IDs | Target opted-in contacts with any of these tags (omit for all opted-in) |
| `contact_ids` | integer[] | No | Array of contact IDs | Target specific opted-in contact IDs |
| `rate_limit_per_minute` | integer | No | `1`–`60` (default `20`) | Throttled sending speed |
| `scheduled_at` | string (ISO date) | No | Future date/time | Schedules campaign for `schedule:work` |
| `start_immediately` | boolean | No | Default `false` | If `true` and no `scheduled_at`, dispatches queue jobs immediately |

### 8.2 Campaign Lifecycle & Stats
- `GET /api/v1/campaigns` — Paginated list with counters (`total_recipients`, `queued_count`, `sent_count`, `delivered_count`, `read_count`, `failed_count`).
- `GET /api/v1/campaigns/{id}` — Full campaign + per-recipient status array.
- `POST /api/v1/campaigns/{id}/start`
- `POST /api/v1/campaigns/{id}/pause`
- `POST /api/v1/campaigns/{id}/resume`
- `POST /api/v1/campaigns/{id}/cancel`

---

## 9. Reports & Outbound Webhooks

### 9.1 Analytics Reports
`GET /api/v1/reports`

| Query Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `from` | date (`YYYY-MM-DD`) | No | 14 days ago | Start date |
| `to` | date (`YYYY-MM-DD`) | No | Today | End date |

### 9.2 Webhook Delivery Logs
`GET /api/v1/webhooks` — Returns last 50 outbound webhook attempts (`event`, `url`, `status`, `http_status`, `error_message`).

### 9.3 Outbound Webhook Verification
When `webhook_url` is set on a customer, Laravel signs every `POST` request with:
- `X-Webhook-Event`: `message.received` | `message.status` | `session.update`
- `X-Webhook-Signature`: `sha256=<hex_hmac_sha256(raw_body, webhook_secret)>`

**Node.js:**
```javascript
import crypto from 'node:crypto';
const expected = 'sha256=' + crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
const valid = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers['x-webhook-signature'] || ''));
```

**PHP:**
```php
$expected = 'sha256=' . hash_hmac('sha256', file_get_contents('php://input'), $webhookSecret);
$valid = hash_equals($expected, $_SERVER['HTTP_X_WEBHOOK_SIGNATURE'] ?? '');
```
