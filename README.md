# CareLink — Healthcare Management System (Full-Stack MVP)

CareLink is a role-based healthcare management web application built for a hackathon MVP with three separate dashboards:

1. **Patient Dashboard** — Manage personal profile & emergency details, browse doctors, book/cancel appointments, view digital prescriptions, browse pharmacy inventory, place medicine orders, and track order status.
2. **Doctor Dashboard** — Manage professional profile, view assigned appointments and relevant patient care details, update appointment statuses through valid transitions, and issue multi-item digital prescriptions.
3. **Pharmacy Dashboard** — Manage pharmacy profile, add/update/remove medicine inventory with stock quantities and decimal prices, view assigned orders & linked prescriptions, and advance order fulfillment statuses (with automatic stock restoration on cancellation).

---

## 1. Technology Stack & Verified Versions

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript 5.7, Vite 6.2, custom CSS (`Frontend/src/index.css`) |
| **Backend** | Node.js (v20+ LTS; verified on v24.15.0), Express 5.3 (CommonJS), `express-validator`, `helmet`, `cors`, `dotenv`, `nodemon` |
| **Authentication** | `bcrypt` password hashing (12 rounds), `jsonwebtoken` (HS256) with MySQL live role & active-status re-verification |
| **Database** | MySQL 8.0+ (verified on 8.0.46, InnoDB, `utf8mb4`), `mysql2` connection pooling with parameterized queries & transactions |
| **Testing** | Node built-in `node:test` runner (unit, MySQL constraint, and end-to-end API suites), Postman collection |

---

## 2. Environment Variables (Where They Belong)

Never commit `.env` files or place database credentials / JWT secrets in frontend code.

### Backend (`backend/.env` — copy from `backend/.env.example`)
| Variable | Purpose |
|---|---|
| `PORT` | HTTP port for Express (default `5000`) |
| `NODE_ENV` | `development` or `production` |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | MySQL host (`localhost`), port (`3306`), database (`healthcare_management`) |
| `DB_USER`, `DB_PASSWORD` | MySQL credentials (never exposed to frontend or logs) |
| `JWT_SECRET` | Random secret (>= 32 chars). Generate with: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| `JWT_EXPIRES_IN` | Token lifetime (e.g. `1h`) |
| `FRONTEND_URL` | Exact allowed frontend origin(s), e.g. `http://localhost:5173` (no wildcard `*`) |

### Frontend (`Frontend/.env` — copy from `Frontend/.env.example`)
| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend API base URL (e.g. `http://localhost:5000/api`) |

---

## 3. Safe Database Setup & Migration Order

All SQL files use `CREATE ... IF NOT EXISTS` and contain **no** destructive `DROP`, `TRUNCATE`, or `DELETE` commands.

Execute in **MySQL Workbench** (as an admin user) in this exact order:

1. `backend/database/schema.sql` — creates `healthcare_management` and Phase 1 tables (`users`, `doctor_profiles`, `patient_profiles`, `pharmacy_profiles`).
2. `backend/database/create_app_user.sql` *(recommended)* — creates least-privilege MySQL user `carelink_app` (set your own strong password before running).
3. `backend/database/migrations/002_phase2_workflows.sql` — additive Phase 2 migration (`appointments`, `prescriptions`, `prescription_items`, `medicines`, `pharmacy_inventory`, `medicine_orders`, `medicine_order_items`).
4. **Demo data (local development only — never run in production):**
   - `backend/database/seed.sql` creates 3 fictional demo accounts (`seed.patient@example.com`, `seed.doctor@example.com`, `seed.pharmacist@example.com`) using pre-hashed bcrypt passwords. You can also register brand-new fictional accounts directly from `/register` in the UI.
   - `backend/database/seed_phase2.sql` adds 3 fictional demo medicines to the seed pharmacy's inventory.

Verify database health anytime:
```powershell
cd backend
npm run db:check
```

---

## 4. Running Locally (Exact Commands & Startup Order)

1. **Ensure MySQL Server is running** (e.g., Windows service `MySQL80`).
2. **Start the Backend (Terminal 1):**
   ```powershell
   cd backend
   npm install
   npm run db:check
   npm run dev
   ```
   Backend runs at `http://localhost:5000` (`GET /api/health`).
3. **Start the Frontend (Terminal 2):**
   ```powershell
   cd Frontend
   npm install
   npm run dev
   ```
   Frontend runs at `http://localhost:5173`.

---

## 5. Running Tests & Builds

```powershell
# Backend unit & HTTP security tests (no DB required)
cd backend
npm run test:unit

# Backend MySQL constraint tests (every test rolls back its transaction)
npm run test:db

# Backend end-to-end Phase 1 + Phase 2 API workflow tests (cleans up only its own test rows)
npm run test:api

# Run all backend suites sequentially
npm test

# Frontend TypeScript & production bundle build
cd ..\Frontend
npm run build
```

- **Full API reference:** [backend/API_DOCS.md](./backend/API_DOCS.md)
- **Postman collection:** [backend/tests/CareLink-Phase2.postman_collection.json](./backend/tests/CareLink-Phase2.postman_collection.json)

---

## 6. Current Limitations & Out-of-Scope MVP Features

- **Hackathon MVP scope:** No payment gateway, insurance claims, real-time chat, video consultations, AI diagnosis, email/SMS notifications, or license-document verification workflow for doctors/pharmacists.
- **JWT storage:** Browser stores the Bearer JWT in `localStorage` (preserving the Phase 1/2 API contract). For hardened production deployments, consider migrating to `HttpOnly; Secure; SameSite` cookies + refresh tokens and token revocation.
- **Account self-registration:** Doctors and pharmacists can register immediately in the MVP; real healthcare systems must verify official medical/pharmacy licenses before activation.

---

## 7. Troubleshooting

| Symptom | Likely Cause & Fix |
|---|---|
| `ECONNREFUSED` on backend startup | MySQL service is stopped or `DB_PORT` is wrong. Start `MySQL80`. |
| `ER_ACCESS_DENIED_ERROR` | `DB_USER` / `DB_PASSWORD` in `backend/.env` don't match MySQL. |
| `ER_BAD_DB_ERROR` | Run `backend/database/schema.sql` first. |
| Browser CORS error | Ensure `FRONTEND_URL` in `backend/.env` includes `http://localhost:5173` and restart the backend. |
| `401` on protected pages | Token expired or missing — sign in again at `/login`. |

---

## 8. Hackathon Demo Checklist

- [ ] MySQL `healthcare_management` is running and `cd backend; npm run db:check` shows `OK` for all 11 tables.
- [ ] Backend is running on `http://localhost:5000` (`GET /api/health` returns `200`).
- [ ] Frontend is running on `http://localhost:5173`.
- [ ] **Patient flow:** Sign in → update profile → browse doctors → book appointment → browse medicines → place order → view order details.
- [ ] **Doctor flow:** Sign in → view assigned appointment → confirm appointment → create multi-item prescription → verify prescription history.
- [ ] **Pharmacy flow:** Sign in → add/update inventory item → view assigned order + linked prescription → advance order status (and/or cancel to show stock restoration).
- [ ] **Security highlight:** Show that manually navigating to `/doctor` while logged in as a patient redirects back to `/patient`, and unauthorized API calls return `403`.

---

## 9. Deployment-Readiness Checklist (Before Any Future Public Hosting)

- [ ] Switch `DB_USER` from `root` to least-privilege `carelink_app` with a strong unique password.
- [ ] Set `NODE_ENV=production`, a freshly generated 64-byte `JWT_SECRET`, and exact HTTPS `FRONTEND_URL`.
- [ ] Serve both frontend and backend over HTTPS behind a reverse proxy / TLS terminator.
- [ ] Do **not** run `seed.sql` or `seed_phase2.sql` in production.
- [ ] Add rate limiting on `/api/auth/login` and `/api/auth/register`, structured request logging, and automated database backups.
- [ ] Build `Frontend/` with production `VITE_API_BASE_URL` pointing to the deployed HTTPS API.
