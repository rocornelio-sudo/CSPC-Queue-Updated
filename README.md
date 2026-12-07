# CSPC Student Queueing System

Web-based queueing for Camarines Sur Polytechnic Colleges. Students pick a department and service, get a ticket code (for example **A-45**) with an estimated wait and a QR ticket, and follow the line live. Staff call, complete, skip, and re-queue tickets, watch live statistics, and post announcements.

**Stack:** Node.js, Express, EJS, SQLite (better-sqlite3), HTML/CSS, JavaScript + jQuery. The look follows the supplied mockups (frosted-glass panels over the campus photo) and switches between light and dark automatically.

---

## 1. Windows setup (step by step)

### 1.1 Install Node.js
1. Go to https://nodejs.org and download the **LTS** installer (Windows 64-bit `.msi`). Run it with the default options.
2. Open **Command Prompt** (press `Win`, type `cmd`, Enter) and check:
   ```
   node -v
   npm -v
   ```
   Both must print a version number (Node 18 or newer).

### 1.2 Put the project in a folder
Unzip `cspc-queue.zip` so you have, for example, `C:\cspc-queue` containing `package.json`, `server.js`, and the folders `routes`, `views`, `public`, etc.

### 1.3 Install dependencies
```
cd C:\cspc-queue
npm install
```
This needs internet and takes about a minute. (It installs Express, EJS, better-sqlite3, bcryptjs, helmet, qrcode, jQuery, and the others.)

### 1.4 Create the configuration and the first staff account
```
npm run setup
```
It asks for:
- **Username** (Enter for `admin`)
- **Full name**
- **Department code** to assign (optional): `A` Registrar, `B` Cashier, `C` Accounting, `D` Guidance. Staff with a department see it under their name and *Call Next* serves that department. Leave it empty if the account should choose a department on the dashboard.
- **Password** (at least 10 characters, letters and numbers), entered twice and hidden.

It creates `.env` with a random 96-character `SESSION_SECRET`, creates the database `data\queue.db` with all tables, and stores your password only as a **bcrypt hash**. Run it again to add another account or reset a password (existing usernames get the new password).

### 1.5 Start the server
```
npm start
```
You should see `CSPC Queue System running at http://127.0.0.1:3000`. Keep this window open while the system is in use; stop with `Ctrl + C`.

### 1.6 Open it in a browser
- Students: http://localhost:3000
- Staff: http://localhost:3000/staff/login

### 1.7 Let phones and other computers connect (optional)
1. Stop the server, open `.env` in Notepad, change `HOST=127.0.0.1` to `HOST=0.0.0.0`.
2. Run `ipconfig` and note the **IPv4 Address** (e.g. `192.168.1.20`).
3. Start the server; if Windows Firewall asks, click **Allow access** (private networks).
4. On another device on the same network open `http://192.168.1.20:3000`.

For a public deployment use HTTPS (nginx, IIS, or a host) and set `COOKIE_SECURE=true` and `TRUST_PROXY=true` in `.env`.

### 1.8 Upgrading from the first version
If you already ran the earlier version (codes like `REG-001`), the first start of this version upgrades the database automatically. **Staff accounts are kept.** Old tickets and history are saved to a `queue.db.legacy-....bak` file next to the database, and the new departments (A to D) are created.

---

## 2. Contact details, logo, photo, and look

- **Footer and Contact page:** edit these lines in `.env` (blank lines are hidden):
  `CONTACT_ADDRESS`, `CONTACT_PHONE`, `CONTACT_EMAIL`, `OFFICE_HOURS`. Restart the server after editing.
- **Logo:** `public\images\logo.png` (replace the file to change it).
- **Background photo:** `public\images\campus.webp`. The supplied photo is small (328 x 222), so it looks soft when stretched. For a sharper result replace it with a wide photo (1600 px or more, WebP) using the same file name.
- **Light/dark theme:** follows the device setting automatically. The small **Theme** button in the header cycles Auto, Light, Dark and remembers the choice.
- **Corner roundness:** the design uses rounded panels and pill buttons as in the mockups. To make everything square, set `--r-sm`, `--r-md`, `--r-lg`, `--r-pill` to `2px` at the top of `public\css\style.css`.
- **Departments and services:** the defaults (A Registrar, B Cashier, C Accounting, D Guidance and their services) are created on first start from the list in `db\database.js`. Edit that list before the first run to change them.

---

**Navigation and hover effect (v1.1):** the menu now has Home, Live Queue, Services, My Status, Help, Contact, Staff and a highlighted *Get a Ticket* button; on phones a bottom bar gives one-tap access to Home, Live Queue, Get Ticket, and My Status. Every button, menu link, and chip has a flat 2D *shine* on hover (CSS only, see the "2D shine" block near the end of `public\css\style.css`; change `--shine` to alter the color).

## 3. What each page does

**Students**
| Page | What it does |
|------|--------------|
| Home `/` | Live queue cards for every department (updates by itself), "How it works" steps, "Currently serving", how it works, services, and staff announcements |
| Services `/services` | Each department, its services, live waiting count and status, and a direct "Get a Ticket" |
| Get a Ticket `/ticket/new` | Choose a department (pills or rows), choose the service, enter name and student ID. Shows the next ticket code and estimated wait before you submit |
| Ticket `/ticket/<token>` | Ticket code, estimated wait, status, people ahead, QR code, **Print Ticket**, **Download QR Ticket** (PNG); updates automatically |
| Live Queue `/queue` | Live department cards (now serving, waiting, estimated wait, up next, Smooth/Busy/Crowded), totals, and "My Ticket" for the ticket saved on this device. Updates every 4 seconds; a card flashes when a number is called and your own ticket is highlighted |
| Big-Screen Display `/display` | Full-screen board for a TV or monitor in the waiting area: large now-serving numbers, up-next lists, clock, latest announcement, and a QR code to get a ticket. Press the Full screen button (or F11) |
| My Status `/status` | Find today's ticket with ticket code + student ID, or reopen the one saved on this device |
| FAQ, Contact | Answers and contact details |

**Staff** (login required)
| Page | What it does |
|------|--------------|
| Dashboard | Currently serving (student, service, running timer), **Mark Done / Skip / Call Next**, recent activity feed, queue summary (students in queue, average wait, available staff), and service queues with status lights; refreshes itself |
| Queue Management | Serving, waiting, skipped, completed lists; call next; re-queue or recall skipped tickets; filter by service and date |
| Reports | Ticket history with filters (date range, service, status, search), statistics, and the activity log |
| Settings | Choose your counter (department), change your password, post and remove announcements |

**How the numbers are computed**
- *Ticket code:* department letter + number that restarts every day (A-01, A-02, ...).
- *Estimated wait* = people ahead x the department's average service time (last 14 days of completed tickets, 5 minutes until there is data) / counters currently working.
- *Live Status:* green up to 10 minutes, yellow 11 to 20, red above 20.
- *Available staff:* staff who used the system in the last 5 minutes.

---

## 4. Testing every feature

Use two browser windows: a normal one (student) and a private/incognito one (staff).

| # | Test | Steps | Expected |
|---|------|-------|----------|
| 1 | Home | Open `/` | Hero, wait-time pills, "Currently Serving", three info cards |
| 2 | Validation | `/ticket/new`: submit empty; then name `J`, ID `!!` | Inline errors; nothing saved |
| 3 | Get a ticket | Pick *Registrar*, service *Enrollment*, name `Juan Dela Cruz`, ID `2024-0001`, submit | Ticket **A-01** with service "Registrar - Enrollment", date, status, wait, QR |
| 4 | Daily numbers | Another ID, same department; then another department | `A-02`; `B-01` starts its own series |
| 5 | Duplicate block | Repeat step 3 with the same ID and department | Error: you already have an active ticket (A-01) |
| 6 | Live preview | Switch departments on the form | "Next ticket code" and wait change |
| 7 | Live queue | Open `/queue` | Board A-D, upcoming tickets, auto-refresh, Refresh button |
| 8 | Your Status | After step 3 open `/queue` on the same browser | My Ticket, My Counter, Estimated Wait, People Ahead are filled |
| 9 | My Status lookup | `/status` with `A-01` and the student ID | Opens the ticket; wrong ID shows a generic "no ticket" message |
| 10 | Print / QR | On the ticket page press **Print Ticket** and **Download QR Ticket** | Print preview of the ticket; a PNG downloads (scan it to reopen the ticket) |
| 11 | Login | `/staff/login`, wrong password, then the right one | Generic error; then the dashboard |
| 12 | Route protection | Logged out, open `/staff/dashboard` | Redirected to login |
| 13 | Call next | Dashboard **Call Next** | A-01 shown with its timer running; student's ticket page says "Now serving" within 5 seconds |
| 14 | One at a time | While serving, check **Call Next** | Disabled |
| 15 | Skip / re-queue / recall | Skip, then in Queue Management re-queue (goes to end of line) or recall | Works; re-queue limited to 2 per ticket |
| 16 | Mark done | **Mark Done** | Completed count and activity feed update |
| 17 | Dashboard live | Get a ticket in another window | Queue summary and service queues update within 8 seconds |
| 18 | Filters / Reports | Queue Management and Reports: service, date, status, search | Lists and statistics follow the filters; activity log tab shows actions |
| 19 | Settings | Change counter, change password, post and remove an announcement | Saved; the announcement appears on Home |
| 20 | Persistence | Stop with `Ctrl + C`, run `npm start` | Tickets, history, accounts, and login remain |
| 21 | Theme | Switch Windows between dark and light, or use the Theme button | Whole site follows |
| 22 | Mobile | Narrow the browser | Hamburger menu, stacked rows and tables |

---

## 5. Project structure

```
cspc-queue/
├── server.js                  Entry point (loads .env, starts server, end-of-day cleanup)
├── app.js                     Express app: security headers, sessions, CSRF, routes, errors
├── package.json  .env.example
├── db/
│   ├── database.js            Tables, indexes, upgrade of old data, default departments/services
│   └── sessionStore.js        SQLite-backed sessions
├── services/queueService.js   All queue logic: tickets, estimates, staff actions, stats, dashboard
├── routes/
│   ├── public.js              Home, Services, Get a Ticket, Ticket, QR, Live Queue, My Status, FAQ, Contact
│   ├── api.js                 Read-only JSON for live updates (no student names or IDs)
│   └── staff.js               Login/logout, dashboard, queue, reports, settings
├── middleware/                auth.js, csrf.js, locals.js
├── utils/                     validate.js, time.js, icons.js, qr.js
├── scripts/create-admin.js    npm run setup
├── views/                     EJS pages; partials/ (header, footer, status chip); staff/ (login, dashboard, queue, history, settings)
├── public/
│   ├── css/style.css          Theme (light/dark) and layout
│   ├── js/                    theme.js, main.js, home.js, ticket-form.js, ticket.js, live-queue.js, status.js, dashboard.js
│   └── images/                logo.png, campus.webp, logo-placeholder.svg
└── data/                      queue.db is created here automatically
```

## 6. Data integrity and security

- **Unique numbers:** `UNIQUE(queue_date, service_id, seq)` and `UNIQUE(queue_date, ticket_number)`; numbers are assigned inside an `IMMEDIATE` transaction.
- **No duplicates:** a partial unique index allows one waiting/serving ticket per student ID per department per day.
- **No conflicting actions:** every staff action is a transaction that changes a row only if it is still in the expected status.
- **Audit trail:** every action is stored in `queue_history` and shown in Reports and the dashboard feed.
- **Passwords:** bcrypt (cost 12); login is rate-limited and does constant-time work for unknown users.
- **Sessions:** HttpOnly, SameSite=Lax, optional Secure, 8-hour rolling expiry, ID regenerated on login, stored in SQLite.
- **CSRF** token on every POST; **Helmet** headers with a strict Content-Security-Policy; prepared statements everywhere; EJS escapes all output; inputs are validated and length-limited on the server.
- **Privacy:** public pages and JSON show ticket numbers only. A ticket page uses an unguessable token and masks the student ID. My Status requires ticket code plus student ID and is rate-limited. Full names and IDs are visible only to logged-in staff.
- Back up `data\queue.db` regularly (copy it while the server is stopped).

## 7. Troubleshooting

| Problem | Fix |
|---------|-----|
| `npm install` fails on `better-sqlite3` | Use Node.js **LTS**. If it tries to compile, install "Desktop development with C++" from *Visual Studio Build Tools*, then run `npm install` again. |
| `SESSION_SECRET is missing` | Run `npm run setup`. |
| `EADDRINUSE` | Change `PORT=3000` in `.env`. |
| QR code or Download QR Ticket is missing | Run `npm install` again (the `qrcode` package must be installed). |
| Forgot the staff password | Run `npm run setup` with the same username and a new password. |
| Start with a clean database | Stop the server, delete `data\queue.db` (and `.db-wal`, `.db-shm`), run `npm run setup`. |
| Other devices cannot connect | Follow section 1.7 and allow Node.js through Windows Firewall. |
