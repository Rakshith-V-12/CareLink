# CareLink API Documentation (Phases 1 & 2)

Base URL: `http://localhost:5000/api`

All private endpoints require:
```http
Authorization: Bearer <jwt_token>
```

## Response Format

Success:
```json
{
  "success": true,
  "message": "Request completed successfully",
  "data": {}
}
```

Error:
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [{ "field": "email", "message": "Please provide a valid email address" }]
}
```

Status codes: `200` OK, `201` Created, `400` Validation / bad input, `401` Unauthenticated, `403` Forbidden (wrong role or not owner), `404` Not found, `409` Conflict (duplicate email/slot, insufficient stock, active order reference), `500` Server error.

---

## 1. Health & Authentication

### `GET /api/health` (Public)
Returns server status and uptime.

### `POST /api/auth/register` (Public)
Registers a `patient`, `doctor`, or `pharmacist` (creates user + role profile atomically in a transaction).
- Required: `full_name`, `email`, `password` (min 8 chars, letters + numbers), `role`.
- Doctor requires `profile.specialization`, `profile.qualification`.
- Pharmacist requires `profile.pharmacy_name`.

Example request (Doctor):
```json
{
  "full_name": "Dr. Demo Smith",
  "email": "dr.demo@example.com",
  "password": "Password123",
  "phone": "+919876543210",
  "role": "doctor",
  "profile": {
    "specialization": "Cardiology",
    "qualification": "MBBS, MD",
    "experience_years": 7,
    "consultation_fee": 500
  }
}
```

### `POST /api/auth/login` (Public)
Body: `{ "email": "...", "password": "..." }`
Returns `{ "token": "<jwt>", "user": { "id", "full_name", "email", "phone", "role", "is_active", "profile_id" } }`.

### `GET /api/auth/me` (Authenticated: any role)
Returns the authenticated user's basic info, role, and `profile_id` from MySQL.

### `POST /api/auth/logout` (Authenticated: any role)
Stateless JWT logout confirmation (client discards token).

---

## 2. Role Profiles & Dashboards

| Method & Endpoint | Allowed Roles | Description |
|---|---|---|
| `GET /api/patient/profile` | `patient` | Get own patient profile |
| `PUT /api/patient/profile` | `patient` | Update own `full_name`, `phone`, `date_of_birth`, `gender`, `blood_group`, `address`, `emergency_contact` |
| `GET /api/doctor/profile` | `doctor` | Get own doctor profile |
| `PUT /api/doctor/profile` | `doctor` | Update own `full_name`, `phone`, `specialization`, `qualification`, `experience_years`, `consultation_fee` |
| `GET /api/pharmacy/profile` | `pharmacist` | Get own pharmacy profile |
| `PUT /api/pharmacy/profile` | `pharmacist` | Update own `full_name`, `phone`, `pharmacy_name`, `license_number`, `address`, `contact_number` |
| `GET /api/users/profile` / `PUT /api/users/profile` | Any authenticated | Generic own-profile endpoints from Phase 1 |
| `GET /api/patient/dashboard` | `patient` | Patient dashboard summary |
| `GET /api/doctor/dashboard` | `doctor` | Doctor dashboard summary |
| `GET /api/pharmacy/dashboard` | `pharmacist` | Pharmacy dashboard summary |

Restricted fields (`role`, `is_active`, `password`, `password_hash`, `email`, `id`, `user_id`) are rejected with `400`.

---

## 3. Doctor Discovery

### `GET /api/doctors` (`patient`, `doctor`, `pharmacist`)
Query params (optional): `specialization`, `search`.
Returns active doctor profiles (`doctor_id`, `full_name`, `phone`, `specialization`, `qualification`, `experience_years`, `consultation_fee`).

### `GET /api/doctors/:doctorId` (`patient`, `doctor`, `pharmacist`)
Returns a single active doctor profile (`404` if not found).

---

## 4. Appointments

### `POST /api/appointments` (`patient`)
Books a future appointment with an active doctor. Returns `409` if the doctor already has a `pending` or `confirmed` appointment at that exact time.
```json
{
  "doctor_id": 1,
  "appointment_datetime": "2027-01-15T10:30:00Z",
  "reason": "Annual heart checkup"
}
```

### `GET /api/appointments` (`patient`, `doctor`)
Query params (optional): `status` (`pending` | `confirmed` | `completed` | `cancelled`).
Returns only appointments belonging to the authenticated patient or doctor.

### `GET /api/appointments/:appointmentId` (`patient`, `doctor`)
Returns appointment details. Enforces ownership (`403` for unrelated users). Doctor responses include relevant patient info (`full_name`, `phone`, `date_of_birth`, `gender`, `blood_group`).

### `PATCH /api/appointments/:appointmentId/status` (`patient`, `doctor`)
Body: `{ "status": "confirmed", "notes": "Optional doctor notes" }`
Valid transitions:
- **Patient**: `pending -> cancelled`, `confirmed -> cancelled`
- **Doctor**: `pending -> confirmed | cancelled`, `confirmed -> completed | cancelled`
Invalid transitions return `400`.

---

## 5. Prescriptions

### `POST /api/appointments/:appointmentId/prescriptions` (`doctor`)
Creates a prescription + items inside a transaction. Doctor must own the appointment and its status must be `confirmed` or `completed`.
```json
{
  "diagnosis": "Seasonal viral fever",
  "notes": "Rest and hydrate",
  "items": [
    {
      "medicine_name": "Demo Paracetamol",
      "dosage_instructions": "1 tablet after meals",
      "frequency": "Twice daily",
      "duration": "5 days",
      "quantity": 10
    }
  ]
}
```

### `GET /api/prescriptions` (`patient`, `doctor`)
Returns the patient's received prescriptions or the doctor's issued prescriptions, including `items`.

### `GET /api/prescriptions/:prescriptionId` (`patient`, `doctor`, `pharmacist`)
- Patient/Doctor: must own the prescription (`403` otherwise).
- Pharmacist: allowed only if the prescription is linked to an order assigned to their pharmacy (`403` otherwise).

---

## 6. Medicines & Pharmacy Inventory

### `GET /api/medicines` (`patient`, `doctor`, `pharmacist`)
Browse available in-stock medicines across active pharmacies.
Query params (optional): `search`, `category`, `pharmacy_id`.

### `GET /api/pharmacy/inventory` (`pharmacist`)
Lists all inventory rows owned by the authenticated pharmacy.

### `POST /api/pharmacy/inventory` (`pharmacist`)
Adds a medicine to the pharmacy's inventory (provide either `medicine_id` OR `name` + optional metadata).
```json
{
  "name": "Demo Paracetamol",
  "generic_name": "Acetaminophen",
  "category": "Analgesic",
  "dosage_form": "tablet",
  "strength": "500mg",
  "requires_prescription": false,
  "stock_quantity": 50,
  "unit_price": 25.00
}
```

### `PUT /api/pharmacy/inventory/:inventoryId` (`pharmacist`)
Updates `stock_quantity`, `unit_price`, and/or `is_available` for the pharmacy's own inventory item (`403` if another pharmacy owns it).

### `DELETE /api/pharmacy/inventory/:inventoryId` (`pharmacist`)
Removes an inventory item owned by the pharmacy. Returns `409` if active orders currently reference it.

---

## 7. Medicine Orders

### `POST /api/orders` (`patient`)
Places an order with a pharmacy inside a database transaction (`SELECT ... FOR UPDATE` locks stock rows, validates stock & prescription ownership, deducts stock, and creates order + line items).
```json
{
  "pharmacy_id": 1,
  "prescription_id": 1,
  "delivery_address": "1 Test Street, Sample City",
  "notes": "Call on arrival",
  "items": [
    { "inventory_id": 1, "quantity": 2 }
  ]
}
```
Returns `409` if stock is insufficient or an item is unavailable (no partial stock deduction).

### `GET /api/orders` (`patient`, `pharmacist`)
Query params (optional): `status`.
Returns patient's own orders or pharmacy's assigned orders, including `items`.

### `GET /api/orders/:orderId` (`patient`, `pharmacist`)
Ownership-enforced order details including `items` and linked `prescription` (with prescription items) when present.

### `PATCH /api/pharmacy/orders/:orderId/status` (`pharmacist`)
Body: `{ "status": "confirmed" }`
Valid transitions:
- `pending -> confirmed | cancelled`
- `confirmed -> preparing | cancelled`
- `preparing -> ready | cancelled`
- `ready -> completed`
Cancelling an order restores the ordered quantities back to `pharmacy_inventory` inside a transaction.
