# MASTER DEVELOPMENT PROMPT
# WhatsApp Automation System – Laravel + Node.js + Baileys

Act as a Senior Software Architect, Senior Laravel Developer, Node.js Engineer, UI/UX Designer and QA Engineer.

Your task is to design and develop a complete, functional WhatsApp Automation System using Laravel and Baileys.

This is a local single-business installation initially. The application must have a modular architecture so that multi-business SaaS capabilities can be introduced in the future.

Do not build only a frontend prototype. All major features must be connected to real backend functionality and MySQL.

---

# 1. PROJECT OBJECTIVE

Build a modern WhatsApp Automation Platform that allows a business owner to:

- Connect their WhatsApp account through QR code.
- Send and receive WhatsApp messages.
- Manage contacts.
- View conversations in a shared inbox.
- Create automated replies.
- Configure keyword-based automation.
- Create scheduled messages.
- Manage message templates.
- Send campaigns to opted-in contacts.
- View message delivery information where available.
- Use AI to respond to customer queries.
- Monitor messaging activity through analytics.

The first development environment is Windows localhost.

---

# 2. TECHNOLOGY STACK

## Backend – Laravel

- Laravel 12 (or compatible stable Laravel version).
- PHP 8.2+.
- MySQL 8.
- Laravel Eloquent ORM.
- Laravel API routes.
- Laravel validation.
- Laravel authentication.
- Laravel queues and scheduler.

## WhatsApp Service – Node.js

- Node.js 20+.
- Express.js.
- @whiskeysockets/baileys.
- @hapi/boom.
- qrcode.
- dotenv.
- REST API communication with Laravel.

Follow the current Baileys documentation:
https://baileys.wiki/quickstart

Do not use deprecated Baileys methods or outdated examples.

## Frontend

- React with TypeScript.
- Tailwind CSS.
- Modern reusable components.
- Lucide icons.
- Responsive desktop and mobile layouts.
- Laravel API integration.

## Database

- MySQL.

## Future integrations

- Redis.
- Laravel Horizon.
- OpenAI API.
- Laravel Reverb.

Do not introduce unnecessary technologies in the initial implementation.

---

# 3. SYSTEM ARCHITECTURE

Create two independent applications inside one parent project.

whatsapp-automation/
    backend/
        Laravel application

    whatsapp-service/
        Node.js Baileys service

    README.md

Laravel responsibilities:

- User authentication.
- Admin dashboard.
- Contact management.
- Conversation management.
- Message history.
- Automation rules.
- Campaign management.
- Templates.
- Reports.
- Database management.
- AI integration.

Node.js responsibilities:

- WhatsApp connection.
- QR code generation.
- Session persistence.
- Authentication management.
- Sending messages.
- Receiving messages.
- Connection status.
- Reconnection.
- WhatsApp event handling.
- Sending events to Laravel.

Communication:

Laravel → Node.js:
- Connect WhatsApp.
- Get connection status.
- Disconnect WhatsApp.
- Send messages.
- Send media.

Node.js → Laravel:
- Incoming messages.
- Message status updates.
- Connection status updates.
- Other relevant WhatsApp events.

Use authenticated internal APIs.

Never expose WhatsApp session credentials or internal API tokens to the browser.

---

# 4. UI/UX DESIGN REQUIREMENTS

Create a professional SaaS-style dashboard.

Design direction:

- Modern, clean and minimal.
- White/light theme.
- Dark sidebar.
- Green accent color inspired by WhatsApp.
- Rounded cards.
- Consistent spacing.
- Professional typography.
- Responsive layouts.
- Good loading states.
- Empty states.
- Error states.
- Confirmation dialogs.
- Toast notifications.

Create a consistent design system.

Use reusable components for:
- Buttons.
- Input fields.
- Dropdowns.
- Tables.
- Modals.
- Cards.
- Status badges.
- Pagination.
- Search.
- Filters.

Do not use excessive gradients, oversized headings or unnecessary animations.

---

# 5. APPLICATION MODULES

## MODULE 1 – Authentication

Implement:

- Login.
- Logout.
- Password reset.
- Admin profile.
- Secure authenticated routes.

Initially, one business administrator is sufficient.

## MODULE 2 – Dashboard

Display:

- WhatsApp connection status.
- Total contacts.
- Total incoming messages.
- Total outgoing messages.
- Total conversations.
- Active automation rules.
- Campaign statistics.
- Recent conversations.
- Recent message activity.

All statistics must come from actual database records.

Do not use hardcoded dashboard numbers.

## MODULE 3 – WhatsApp Connection

Build a WhatsApp connection management page.

Requirements:

1. Connect WhatsApp button.
2. Generate QR code through Baileys.
3. Display QR code dynamically.
4. Refresh QR when expired or replaced.
5. Show connecting status.
6. Show connected status.
7. Display connected phone number.
8. Display disconnection status.
9. Disconnect button.
10. Reconnect functionality.
11. Persist authentication session.
12. Automatically restore connection after Node.js restart.

Connection states:

- Disconnected.
- Connecting.
- Waiting for QR.
- Connected.
- Reconnecting.
- Logged out.
- Connection error.

Only one active WhatsApp account is required initially.

## MODULE 4 – WhatsApp Inbox

Create a modern three-column WhatsApp inbox.

Left column:
- Conversation list.
- Customer name.
- Phone number.
- Last message.
- Last message time.
- Unread count.
- Search.
- Conversation filters.

Middle column:
- Chat history.
- Incoming messages.
- Outgoing messages.
- Message timestamps.
- Message status where available.
- Text input.
- Send button.
- Attachment button.

Right column:
- Customer information.
- Phone number.
- Contact tags.
- Notes.
- Conversation information.

Requirements:

- Real-time incoming message updates.
- Send text messages.
- Support message history.
- Auto-scroll to latest message.
- Mark conversations as read internally.
- Search conversations.
- Prevent duplicate messages.
- Show sending and failure states.

Do not simulate incoming messages.

## MODULE 5 – Contact Management

Create contact management.

Fields:

- Contact name.
- WhatsApp number.
- Email.
- Company.
- Tags.
- Notes.
- Source.
- Created date.
- Consent status.

Features:

- Add contact.
- Edit contact.
- Delete contact.
- Search contacts.
- Filter contacts by tags.
- Import CSV/Excel.
- Export contacts.
- Avoid duplicate phone numbers.
- Contact profile with conversation history.

Track consent status, consent source and consent timestamp.

Never use imported contacts for unsolicited marketing.

## MODULE 6 – Message Templates

Create a message template management module.

Allow administrators to:

- Create templates.
- Edit templates.
- Delete templates.
- Categorize templates.
- Add dynamic variables.
- Preview messages.
- Select templates for automation.

Example:

Hello {{name}},

Thank you for contacting us.

How can we help you today?

Support plain-text and media message templates where technically supported.

Clearly distinguish local reusable templates from WhatsApp-approved Meta templates. Baileys does not provide Meta template approval functionality.

## MODULE 7 – Automation Builder

This is one of the most important modules.

Build a rule-based automation engine.

Allow administrators to create rules using:

TRIGGERS:
- Incoming message.
- First message from a contact.
- Keyword detected.
- New contact.
- Specific contact tag.
- Scheduled time.

CONDITIONS:
- Message contains keyword.
- Contact has specific tag.
- Message is received within configured time.
- Contact has an active conversation.
- Automation is enabled.

ACTIONS:
- Send text message.
- Send saved template.
- Add contact tag.
- Remove contact tag.
- Assign conversation.
- Wait for configured duration.
- Notify administrator.
- Trigger AI response.

Example automation:

Trigger:
Customer sends "PRICE".

Action:
Send:
"Thank you for your interest. Please let us know which service you are interested in."

Provide:

- Create automation.
- Edit automation.
- Enable/disable.
- Delete automation.
- Execution history.
- Error logs.
- Trigger conditions.
- Action configuration.

Prevent automation loops and duplicate executions.

For delayed actions, use persistent scheduled jobs rather than JavaScript timers.

## MODULE 8 – Campaign Management

Build a campaign management system.

Features:

- Create campaign.
- Campaign name.
- Select contacts.
- Filter contacts by tags.
- Compose message.
- Insert variables.
- Schedule campaign.
- Pause campaign.
- Resume campaign.
- Cancel campaign.
- Campaign execution history.

Display:

- Total recipients.
- Queued.
- Sent.
- Delivered where available.
- Read where available.
- Failed.

Implement queue-based sending with configurable rate limits, retries and per-recipient status tracking.

Respect WhatsApp terms, consent, opt-outs and applicable anti-spam requirements.

Do not implement uncontrolled bulk messaging or spam functionality.

Include a global opt-out mechanism.

## MODULE 9 – AI Assistant

Create an AI-powered customer support module.

Use OpenAI API integration.

Features:

- Enable/disable AI.
- Configure system instructions.
- Configure business information.
- Add frequently asked questions.
- Configure response tone.
- Configure fallback response.
- Human handover.
- AI response logs.

Example:

Customer:
"What are your working hours?"

AI:
"Our working hours are Monday to Saturday, 9 AM to 7 PM."

Requirements:

- AI should answer based on configured business knowledge.
- AI should not invent business information.
- Allow human agents to take over conversations.
- Pause automation when human takeover is active.
- Keep API keys secure on the backend.

Make the AI provider configurable.

Do not make the OpenAI integration mandatory for the basic application.

## MODULE 10 – Reports and Analytics

Create reports for:

- Incoming messages.
- Outgoing messages.
- Daily messaging activity.
- Contact growth.
- Conversation volume.
- Automation execution.
- Campaign performance.
- Failed messages.

Include date filters and charts.

All reports must use actual database data.

## MODULE 11 – Settings

Include:

- Business profile.
- WhatsApp connection settings.
- Notification settings.
- Automation settings.
- AI settings.
- API configuration.
- Security settings.

Do not expose access tokens in frontend responses.

---

# 6. DATABASE DESIGN

Create normalized migrations and Eloquent models.

Required tables:

- users
- contacts
- contact_tags
- tags
- contact_tag
- contact_consents
- conversations
- messages
- message_templates
- automation_rules
- automation_executions
- automation_logs
- campaigns
- campaign_recipients
- whatsapp_connection
- application_settings

Add:

- Foreign keys.
- Appropriate indexes.
- Unique constraints.
- Created and updated timestamps.
- Soft deletes where appropriate.

Messages should support:

- Incoming/outgoing direction.
- Text/media message type.
- WhatsApp message ID.
- Remote JID.
- Message content.
- Media reference.
- Delivery status.
- Timestamp.

Use database transactions for operations that require consistency.

---

# 7. API DEVELOPMENT

Create clean REST APIs.

Suggested endpoints:

WhatsApp:

POST /api/whatsapp/connect
GET /api/whatsapp/status
POST /api/whatsapp/disconnect

Messages:

GET /api/conversations
GET /api/conversations/{id}/messages
POST /api/messages/send

Contacts:

GET /api/contacts
POST /api/contacts
PUT /api/contacts/{id}
DELETE /api/contacts/{id}

Automations:

GET /api/automations
POST /api/automations
PUT /api/automations/{id}
DELETE /api/automations/{id}

Campaigns:

GET /api/campaigns
POST /api/campaigns
GET /api/campaigns/{id}

Internal webhooks:

POST /api/internal/whatsapp/events

Protect all internal endpoints with authentication.

Validate all request payloads.

Use consistent API response structures.

---

# 8. BAILEYS DEVELOPMENT REQUIREMENTS

Follow the latest official Baileys documentation.

Documentation:
https://baileys.wiki/quickstart

Requirements:

- Use current Baileys APIs.
- Implement a modular connection service.
- Handle connection.update events.
- Handle creds.update events.
- Handle messages.upsert events.
- Handle message status updates where available.
- Implement QR generation.
- Persist authentication credentials.
- Handle reconnects safely.
- Prevent multiple sockets for the same account.
- Handle logged-out sessions.
- Handle server shutdown gracefully.
- Implement message deduplication.
- Implement safe error handling.
- Handle network interruptions.

Use database-backed session persistence for production readiness.

For local development, a secure local authentication directory is acceptable.

Never commit session credentials to Git.

Do not log authentication keys.

Do not assume that a successful sendMessage call means the recipient has received or read the message.

---

# 9. REAL-TIME COMMUNICATION

For the initial version:

- Use polling or Server-Sent Events where appropriate.
- Keep the architecture ready for Laravel Reverb.

The inbox must refresh when new messages arrive.

Do not create unnecessary WebSocket complexity before the basic messaging functionality works.

---

# 10. SECURITY REQUIREMENTS

Implement:

- Laravel authentication.
- CSRF protection where applicable.
- API authentication.
- Input validation.
- SQL injection protection through Eloquent.
- XSS protection.
- Rate limiting.
- Internal API authentication.
- Secure session storage.
- Environment-based secrets.
- Safe file upload validation.
- Access control.
- Audit logs for important actions.

Bind the local Node.js service to localhost.

Never expose port 3001 publicly.

---

# 11. DEVELOPMENT WORKFLOW

Do not attempt to build the entire application in one untested step.

Follow this implementation sequence:

PHASE 1:
- Project setup.
- Laravel setup.
- Node.js setup.
- Baileys integration.
- QR connection.
- Session persistence.
- Send text messages.
- Receive text messages.

PHASE 2:
- Database structure.
- Contact management.
- Conversation management.
- WhatsApp inbox.

PHASE 3:
- Message templates.
- Automation rules.
- Trigger/action engine.
- Automation execution history.

PHASE 4:
- Campaign management.
- Queue processing.
- Scheduling.
- Delivery statistics.

PHASE 5:
- AI customer support.
- Knowledge base.
- Human handover.

PHASE 6:
- Reports.
- Analytics.
- Security improvements.
- Testing.
- Documentation.

After each phase:

1. Run migrations.
2. Run backend tests.
3. Test APIs.
4. Test frontend integration.
5. Fix errors.
6. Update README.
7. Report completed features and remaining tasks.

Do not mark a feature as completed unless it actually works.

---

# 12. TESTING REQUIREMENTS

Create automated tests for:

- Authentication.
- WhatsApp connection endpoints.
- Session restoration.
- Message sending.
- Incoming message processing.
- Duplicate message prevention.
- Contact management.
- Automation execution.
- Campaign recipient processing.
- API authentication.

Use mocked Baileys connections for automated tests.

Do not require an actual WhatsApp account for every automated test.

Provide manual integration testing instructions for real WhatsApp connections.

---

# 13. README DOCUMENTATION

Create a detailed README.md containing:

- Project architecture.
- Installation instructions.
- PHP dependencies.
- Node.js dependencies.
- MySQL setup.
- Environment configuration.
- Laravel startup commands.
- Node.js startup commands.
- WhatsApp QR connection instructions.
- API documentation.
- Troubleshooting.
- Testing instructions.

Provide Windows PowerShell commands.

---

# 14. IMPORTANT RULES FOR ANTIGRAVITY

1. First inspect the existing project directory.
2. Do not overwrite existing files without inspecting them.
3. If PRD.md exists, read it.
4. Keep Laravel and Node.js responsibilities separate.
5. Do not place Baileys code inside Laravel controllers.
6. Do not use fake dashboard data.
7. Do not create non-functional buttons.
8. Do not skip database implementation.
9. Do not use outdated Baileys examples.
10. Do not use unofficial browser automation alternatives.
11. Do not hardcode API credentials.
12. Do not expose session files.
13. Do not implement multi-tenancy in this initial version.
14. Keep code modular and maintainable.
15. Prioritize a working WhatsApp connection before advanced features.

If any requirement is technically incompatible with Baileys, explain the limitation and propose a suitable implementation instead of silently faking the functionality.

---

# FINAL DELIVERABLE

Build a complete local WhatsApp Automation application.

At completion, I should be able to:

1. Start Laravel.
2. Start the Node.js Baileys service.
3. Open the admin dashboard.
4. Scan a QR code.
5. Connect my WhatsApp account.
6. Send a message from the dashboard.
7. Receive messages from customers.
8. View conversations and message history.
9. Create automated replies.
10. Manage contacts and campaigns.

Start by inspecting the project and preparing an implementation plan.

Then implement Phase 1 completely, test it, and continue through the remaining phases in sequence.

Do not stop after generating a plan or creating UI mockups. Build and verify the actual application.