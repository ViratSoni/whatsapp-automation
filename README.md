# WhatsApp Automation System (Laravel 12 + React + Node.js + Baileys)

A modular, local-first WhatsApp Automation Platform built with **Laravel 12** (REST API, Eloquent ORM, Queues, Scheduler, React + TypeScript + Tailwind SPA) and a standalone **Node.js + `@whiskeysockets/baileys`** service for WhatsApp Web connectivity.

---

## 1. Project Architecture

```text
whatsapp-automation/
├── backend/                 # Laravel 12 + MySQL + React/TypeScript SPA
│   ├── app/
│   │   ├── Http/Controllers/Api/
│   │   ├── Http/Middleware/
│   │   ├── Jobs/
│   │   ├── Models/
│   │   └── Services/
│   ├── config/whatsapp.php
│   ├── database/migrations/
│   ├── resources/js/        # React + TypeScript + Tailwind CSS UI
│   └── tests/Feature/
├── whatsapp-service/        # Node.js 20+ Express + Baileys service (localhost:3001)
│   ├── src/
│   │   ├── config.js
│   │   ├── index.js
│   │   ├── laravelClient.js
│   │   ├── routes.js
│   │   └── whatsappManager.js
│   └── auth_info_baileys/   # Local Baileys session keys (gitignored)
└── README.md
```

### Separation of Responsibilities
- **Laravel (`backend/`)**: Admin authentication, MySQL persistence, contact & consent management, 3-column inbox, local reusable templates, rule-based automation engine, rate-limited queued campaigns, AI assistant, reports, and security/audit logs.
- **Node.js (`whatsapp-service/`)**: Bound strictly to `127.0.0.1:3001`. Manages `@whiskeysockets/baileys` socket lifecycle, QR code generation, local session persistence, reconnection backoff, message deduplication, and authenticated event forwarding to Laravel via `X-Internal-Token`.

> **Important Technical Note on Templates:** Baileys connects over the WhatsApp Web protocol and does **not** support Meta Cloud API template submission/approval. All templates created in this platform are clearly labeled as **Local Reusable Templates** (with `meta_reference` kept strictly as a label/reference).

---

## 2. Requirements & Dependencies

- **PHP**: `8.2+` (with `pdo_mysql`, `mbstring`, `openssl`, `curl`, `zip`, `gd`, `fileinfo`)
- **Composer**: `2.x`
- **MySQL**: `8.0+` (WAMP Server or standalone MySQL)
- **Node.js**: `20+` and **npm**

### Key Dependencies
- **Backend (PHP / JS)**: `laravel/framework` (^12.0), `react`, `react-dom`, `lucide-react`, `tailwindcss`, `@tailwindcss/vite`, `axios`, `typescript`, `vite`
- **WhatsApp Service (Node.js)**: `@whiskeysockets/baileys`, `@hapi/boom`, `express`, `qrcode`, `pino`, `dotenv`

---

## 3. Installation & Setup (Windows PowerShell)

### Step 1: Create the MySQL Database
Make sure WAMP / MySQL is running, then create the `whatsapp-automation` database:

```powershell
mysql -u root -e "CREATE DATABASE IF NOT EXISTS ``whatsapp-automation`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

### Step 2: Configure & Install Laravel Backend
```powershell
cd backend
composer install
Copy-Item .env.example .env -Force
php artisan key:generate
```

Edit `backend/.env` and ensure MySQL + internal service values match:
```env
APP_URL=http://127.0.0.1:8000

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE="whatsapp-automation"
DB_USERNAME=root
DB_PASSWORD=

WHATSAPP_SERVICE_URL=http://127.0.0.1:3001
WHATSAPP_INTERNAL_TOKEN=your-shared-64-char-secret
```

Run migrations, seed the default admin account, and build the React frontend:
```powershell
php artisan migrate --force
php artisan db:seed --force
php artisan storage:link
npm install
npm run build
```

Default seeded administrator credentials:
- **Email**: `admin@whatsapp.local`
- **Password**: `password`
*(Change this immediately from the **Profile** page after signing in.)*

### Step 3: Configure & Install Node.js WhatsApp Service
```powershell
cd ..\whatsapp-service
npm install
Copy-Item .env.example .env -Force
```

Edit `whatsapp-service/.env` so `INTERNAL_API_TOKEN` matches `WHATSAPP_INTERNAL_TOKEN` in `backend/.env`:
```env
PORT=3001
HOST=127.0.0.1
LARAVEL_API_URL=http://127.0.0.1:8000/api/internal/whatsapp/events
INTERNAL_API_TOKEN=your-shared-64-char-secret
AUTH_STATE_DIR=./auth_info_baileys
LOG_LEVEL=info
```

---

## 4. Running the Application (Windows PowerShell)

Open separate PowerShell terminals:

1. **Start Laravel API & Frontend Server**:
   ```powershell
   cd backend
   php artisan serve --host=127.0.0.1 --port=8000
   ```

2. **Start Laravel Queue Worker** (required for Campaigns and delayed Automation actions):
   ```powershell
   cd backend
   php artisan queue:work --tries=3
   ```

3. **Start Laravel Scheduler** (required for scheduled Campaigns and scheduled-time Automations):
   ```powershell
   cd backend
   php artisan schedule:work
   ```

4. **Start Node.js Baileys Service** (bound to `127.0.0.1:3001` only):
   ```powershell
   cd whatsapp-service
   npm start
   ```

Open `http://127.0.0.1:8000` in your browser.

---

## 5. WhatsApp QR Connection Instructions

1. Sign in at `http://127.0.0.1:8000`.
2. Navigate to **WhatsApp Connection** in the left sidebar.
3. Click **Connect WhatsApp**.
4. Wait 2–5 seconds for Baileys to issue a QR code.
5. On your phone, open **WhatsApp → Linked Devices → Link a Device** and scan the QR code.
6. The status badge updates to **connected** with your WhatsApp phone number.
7. Credentials are saved in `whatsapp-service/auth_info_baileys/` and restored automatically when `whatsapp-service` restarts.

---

## 6. REST API Reference

All `/api/*` endpoints (except `/api/auth/*` and `/api/internal/whatsapp/events`) require an authenticated Laravel session.

| Area | Method & Endpoint | Description |
| --- | --- | --- |
| **Auth** | `POST /api/auth/login` | Session sign-in |
| | `POST /api/auth/logout` | Sign out & invalidate session |
| | `GET /api/auth/me` | Current user |
| | `PUT /api/auth/profile` | Update name, email, or password |
| | `POST /api/auth/password-reset/request` | Generate reset token |
| | `POST /api/auth/password-reset/confirm` | Reset password with token |
| **WhatsApp** | `POST /api/whatsapp/connect` | Initiate Baileys connection / QR |
| | `GET /api/whatsapp/status` | Fetch connection state & QR |
| | `POST /api/whatsapp/disconnect` | Disconnect (`{ "logout": true }` clears session) |
| **Inbox** | `GET /api/conversations` | Search & filter conversations |
| | `GET /api/conversations/{id}/messages` | Get chat history & mark read |
| | `PATCH /api/conversations/{id}` | Update status or `human_takeover` |
| | `POST /api/messages/send` | Send text or uploaded media attachment |
| **Contacts** | `GET /api/contacts` | Paginated contacts with tag/consent filters |
| | `POST /api/contacts` | Create contact (deduplicated phone) |
| | `PUT /api/contacts/{id}` | Update contact & tags |
| | `DELETE /api/contacts/{id}` | Soft-delete contact |
| | `POST /api/contacts/import` | Import CSV (defaults to `pending` consent) |
| | `GET /api/contacts/export` | Export CSV |
| **Templates** | `GET/POST/PUT/DELETE /api/templates` | Manage reusable templates |
| **Automations** | `GET/POST/PUT/DELETE /api/automations` | Manage trigger/condition/action rules |
| | `POST /api/automations/{id}/toggle` | Enable/disable rule |
| | `GET /api/automations/executions` | Execution history |
| | `GET /api/automations/logs` | Execution & error logs |
| **Campaigns** | `GET/POST /api/campaigns` | List / create opted-in campaigns |
| | `GET /api/campaigns/{id}` | Per-recipient status & counters |
| | `POST /api/campaigns/{id}/{start\|pause\|resume\|cancel}` | Campaign lifecycle control |
| **AI Assistant** | `GET/PUT /api/ai/config` | Configure knowledge base, FAQs, tone & key |
| | `POST /api/ai/test` | Test AI reply against business knowledge |
| **Reports** | `GET /api/reports?from=&to=` | Date-filtered messaging, growth & campaign analytics |
| **Settings** | `GET/PUT /api/settings` | Business profile, opt-out keywords & audit logs |
| **Customers (SaaS)** | `GET/POST/PUT/DELETE /api/tenants` | Admin-only customer provisioning & workspace switching |
| | `POST /api/tenants/{id}/rotate-key` | Rotate a customer's `wp_live_...` Bearer secret key |
| | `GET /api/tenants/{id}/webhooks` | Outbound customer webhook delivery logs |
| **Public SaaS API v1** | `GET /api/v1/account` | Customer workspace info (`Authorization: Bearer <secret_key>`) |
| | `POST /api/v1/whatsapp/connect` | Start customer's isolated Baileys WhatsApp session |
| | `GET /api/v1/whatsapp/status` | Get connection status & QR code (locked to that customer's key) |
| | `POST /api/v1/whatsapp/disconnect` | Disconnect or logout customer's WhatsApp session |
| | `POST /api/v1/messages/send` | Send text/template/media from customer's WhatsApp number |
| | `GET /api/v1/conversations` | List customer's conversations |
| | `GET/POST /api/v1/contacts` | Manage customer's contacts |
| **Internal** | `POST /api/internal/whatsapp/events` | Node.js → Laravel webhook (`X-Internal-Token`) |

---

## 7. Testing Instructions

### Automated Tests (Mocked Baileys)
Automated PHPUnit tests run against an in-memory SQLite database and mock the Node.js Baileys HTTP service (`Http::fake()`), so no real WhatsApp account is required:

```powershell
cd backend
php artisan test
```

Frontend TypeScript & production build check:
```powershell
cd backend
npm run typecheck
npm run build
```

### Manual Integration Testing (Real WhatsApp Account)
1. Start all four processes (`artisan serve`, `artisan queue:work`, `artisan schedule:work`, and `whatsapp-service`).
2. Scan the QR code on `/connection`.
3. Use **Quick Test Message** to send a message to a secondary phone number.
4. Reply from that phone and confirm the incoming message appears in **Inbox** within 3 seconds.
5. Create a keyword automation (e.g., `PRICE`) and send `PRICE` from the secondary phone to verify the automated reply and execution log.
6. Reply `STOP` from the secondary phone to verify the contact is marked `opted_out` and excluded from future campaigns.

---

## 8. Troubleshooting

- **MySQL 1071 "Specified key was too long"**: `AppServiceProvider` configures `Schema::defaultStringLength(191)` and `config/database.php` enforces `InnoDB`. Run `php artisan migrate:fresh --force`.
- **Node.js service unreachable**: Confirm `whatsapp-service` is running on `127.0.0.1:3001` and `INTERNAL_API_TOKEN` matches `WHATSAPP_INTERNAL_TOKEN`.
- **QR code not refreshing or stuck in `logged_out`**: Click **Logout Session** (or delete `whatsapp-service/auth_info_baileys/`), then click **Connect WhatsApp**.
- **Campaigns stay in `queued`**: Ensure `php artisan queue:work` is running in `backend/`.

---

## 9. Git & GitHub Actions CI/CD to cPanel

The repository includes `.github/workflows/ci-cd.yml` and `deploy/cpanel-deploy.sh`:
- Every pull request and push to `main` builds the Vite frontend, runs `php artisan test`, and verifies `whatsapp-service`.
- Pushing to `main` deploys to your cPanel server via SSH + `rsync` (preserving server `.env`, `storage/`, and `auth_info_baileys/`), runs `composer install --no-dev`, `php artisan migrate --force`, refreshes caches, and reloads `whatsapp-service` with PM2.

### GitHub Repository Secrets
Add these under **GitHub Repo → Settings → Secrets and variables → Actions**:

| Secret Name | Example / Description |
| --- | --- |
| `CPANEL_SSH_HOST` | `wp.denalan.com` or server IP |
| `CPANEL_SSH_PORT` | `22` (or your host's custom SSH port) |
| `CPANEL_SSH_USER` | Your cPanel SSH username |
| `CPANEL_SSH_PRIVATE_KEY` | Dedicated Ed25519/RSA private key whose `.pub` is authorized in cPanel → SSH Access |
| `CPANEL_APP_DIR` | `/home/cpuser/whatsapp-automation` |
| `CPANEL_PHP_BIN` | Optional (e.g., `/opt/cpanel/ea-php82/root/usr/bin/php`; defaults to `php`) |

### First-Time cPanel Server Preparation (Once)
1. Create the MySQL database in cPanel and point `wp.denalan.com` Document Root to `/home/cpuser/whatsapp-automation/backend/public`.
2. Create `/home/cpuser/whatsapp-automation/backend/.env` and `/home/cpuser/whatsapp-automation/whatsapp-service/.env` on the server (with matching `WHATSAPP_INTERNAL_TOKEN` / `INTERNAL_API_TOKEN` and `APP_KEY` generated via `php artisan key:generate`).
3. Add the two cPanel cron jobs (`schedule:run` and `flock`-guarded `queue:work --stop-when-empty`).
4. Push `main` to GitHub:
   ```powershell
   git remote add origin https://github.com/YOUR_USERNAME/whatsapp-automation.git
   git add .
   git commit -m "Initial commit with CI/CD pipeline"
   git push -u origin main
   ```
   After the first successful deploy, run `php artisan db:seed --force` once over SSH to create the initial admin user (`admin@whatsapp.local` / `password`), then change its password immediately.
