# CareLink — Healthcare Management Backend (Phases 1 & 2)

Node.js + Express + MySQL REST API powering three separate dashboards:
1. **Patient Dashboard** — profiles, doctor discovery, appointment booking/cancellation, prescriptions, medicine browsing, medicine orders
2. **Doctor Dashboard** — professional profiles, assigned appointments, status updates, prescriptions with line items
3. **Pharmacy Dashboard** — pharmacy profiles, inventory CRUD, assigned medicine orders, order status updates & linked prescription viewing

---

## 1. Tech Stack

- **Runtime & Framework**: Node.js (LTS, CommonJS), Express 5
- **Database**: MySQL 8 (InnoDB, `utf8mb4`), `mysql2` connection pool with parameterized queries & transactions
- **Auth & Security**: `bcrypt`, `jsonwebtoken` (HS256), `helmet`, `cors` (strict origin allowlist), `express-validator`, `dotenv`
- **Dev & Testing**: `nodemon`, Node built-in test runner (`node:test`)

---

## 2. Prerequisites & Quick Checks

Run these commands in the VS Code PowerShell terminal to verify your tools:

```powershell
node -v        # v20+ recommended
npm -v
mysql --version
```

---

## 3. Installation

```powershell
cd backend
npm install
```

---

## 4. Environment Configuration (`backend/.env`)

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Generate a secure `JWT_SECRET`:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```
3. Edit `backend/.env` with your MySQL credentials (`DB_USER`, `DB_PASSWORD`), generated `JWT_SECRET`, and `FRONTEND_URL` (e.g. `http://localhost:3000` or `http://localhost:5173`).

> Never commit `backend/.env` to Git (it is listed in `.gitignore`).

---

## 5. Database Setup & Safe Migrations (MySQL Workbench)

All SQL files use `CREATE ... IF NOT EXISTS` and contain **no** destructive `DROP`, `TRUNCATE`, or `DELETE` commands.

Run them in **MySQL Workbench** (connected as `root`) in this exact order:

1. **Phase 1 schema** — `backend/database/schema.sql`
   Creates `healthcare_management` and tables: `users`, `doctor_profiles`, `patient_profiles`, `pharmacy_profiles`.
2. **Dedicated app user (recommended)** — `backend/database/create_app_user.sql`
   Replace `CHANGE_ME_STRONG_PASSWORD` with a strong password, run it, and put the same password into `backend/.env`.
3. **Phase 1 demo seed (development only)** — `backend/database/seed.sql`
   Creates 3 fictional demo accounts (passwords stored as bcrypt hashes only):
   - Doctor: `seed.doctor@example.com` / `Doctor@123`
   - Patient: `seed.patient@example.com` / `Patient@123`
   - Pharmacist: `seed.pharmacist@example.com` / `Pharma@123`
4. **Phase 2 additive migration** — `backend/database/migrations/002_phase2_workflows.sql`
   Adds 7 tables without modifying Phase 1 tables or data:
   - `appointments`
   - `prescriptions`
   - `prescription_items`
   - `medicines`
   - `pharmacy_inventory`
   - `medicine_orders`
   - `medicine_order_items`
5. **Phase 2 demo seed (optional, development only)** — `backend/database/seed_phase2.sql`
   Adds 3 fictional demo medicines to `seed.pharmacist@example.com`'s inventory.

### Verify the database connection & tables

```powershell
cd backend
npm run db:check
```

You should see `OK` for the MySQL connection and all 11 tables.

---

## 6. Database Tables & Relationships Summary

- `users (1) <-> (0..1) doctor_profiles | patient_profiles | pharmacy_profiles` (composite FK `(user_id, user_role) -> users(id, role)` guarantees each user can only own the profile matching their role)
- `patient_profiles (1) -> (N) appointments <- (1) doctor_profiles` (unique active-slot index prevents double-booking a doctor at the same time)
- `appointments (1) -> (N) prescriptions (1) -> (N) prescription_items`
- `pharmacy_profiles (1) -> (N) pharmacy_inventory <- (1) medicines` (`UNIQUE(pharmacy_id, medicine_id)`, `unit_price` stored as `DECIMAL(10,2)`)
- `patient_profiles (1) -> (N) medicine_orders <- (1) pharmacy_profiles` (optional FK to `prescriptions(id)`)
- `medicine_orders (1) -> (N) medicine_order_items` (stores `unit_price`, `subtotal`, and `medicine_name_snapshot`)

---

## 7. Running the Backend

Development mode (auto-reloads on file changes):
```powershell
cd backend
npm run dev
```

Production-style start:
```powershell
cd backend
npm start
```

Verify liveness:
```powershell
Invoke-RestMethod http://localhost:5000/api/health
```

---

## 8. Automated Tests

Tests use Node's built-in `node:test` runner and never wipe or reset your database:

```powershell
cd backend
npm run test:unit   # Pure unit & HTTP middleware/validation tests (no DB required)
npm run test:db     # MySQL constraint tests (every test rolls back its transaction)
npm run test:api    # End-to-end Phase 1 + Phase 2 API tests (cleans up only its own test records)
npm test            # Run all suites
```

---

## 9. API Documentation & Postman Testing

- Complete endpoint reference: see [API_DOCS.md](./API_DOCS.md).
- Importable Postman collection: `backend/tests/CareLink-Phase2.postman_collection.json`.

### How to test in Postman
1. Open Postman -> **Import** -> select `backend/tests/CareLink-Phase2.postman_collection.json`.
2. Ensure the collection variable `baseUrl` is `http://localhost:5000`.
3. Run **Auth -> Login (Patient / Doctor / Pharmacist)**; the collection's test scripts automatically save `patientToken`, `doctorToken`, and `pharmacyToken` into collection variables.
4. Run the requests in **Patient**, **Doctor**, and **Pharmacy** folders to walk through the complete booking -> prescription -> inventory -> order workflow.

---

## 10. Common Troubleshooting

| Error | Cause & Fix |
|---|---|
| `ECONNREFUSED` | MySQL service isn't running or `DB_PORT` is wrong. Start `MySQL80` in Windows Services. |
| `ER_ACCESS_DENIED_ERROR` | Wrong `DB_USER` or `DB_PASSWORD` in `backend/.env`, or `create_app_user.sql` wasn't run yet. |
| `ER_BAD_DB_ERROR` | `healthcare_management` doesn't exist yet. Run `backend/database/schema.sql`. |
| `CONFIG ERROR: Missing required environment variable` | Copy `.env.example` to `.env` and fill in every variable (`JWT_SECRET` must be >= 32 chars). |
| `EADDRINUSE` | Another process is already using port `5000`. Stop it or change `PORT` in `backend/.env`. |
| `401 Invalid authentication token` | Missing `Bearer ` prefix in `Authorization` header, wrong secret, or expired token. |
| `409 Conflict` | Duplicate email/license, conflicting active doctor appointment slot, or insufficient medicine stock. |
