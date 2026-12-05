/**
 * CareLink REST API client
 * ------------------------
 * Talks directly to the Express + MySQL backend (default: http://localhost:5000/api).
 * Automatically attaches the stored JWT token and parses standard
 * { success, message, data, errors } responses.
 */

export type BackendRole = 'patient' | 'doctor' | 'pharmacist';

export interface AuthUser {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  role: BackendRole;
  is_active: boolean;
  profile_id: number | null;
}

export interface ApiFieldError {
  field: string;
  message: string;
}

export class ApiClientError extends Error {
  status: number;
  errors: ApiFieldError[];

  constructor(status: number, message: string, errors: ApiFieldError[] = []) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.errors = errors;
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/+$/, '');
const TOKEN_KEY = 'carelink_jwt_token';

type UnauthorizedListener = () => void;
let unauthorizedListener: UnauthorizedListener | null = null;

export function setOnUnauthorizedHandler(listener: UnauthorizedListener | null) {
  unauthorizedListener = listener;
}

export function getApiBaseUrl(): string {
  return API_BASE;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiClientError(
      0,
      'Could not reach the CareLink backend server. Please verify the backend is running and VITE_API_BASE_URL is configured.'
    );
  }

  let payload: { success?: boolean; message?: string; data?: T; errors?: ApiFieldError[] } = {};
  try {
    payload = await response.json();
  } catch {
    // Non-JSON response fallback
  }

  if (!response.ok || payload.success === false) {
    if (response.status === 401 && token && path !== '/auth/login') {
      setStoredToken(null);
      if (unauthorizedListener) {
        unauthorizedListener();
      }
    }
    throw new ApiClientError(
      response.status,
      payload.message || `Request failed (${response.status})`,
      payload.errors || []
    );
  }

  return payload.data as T;
}

// ---- Auth ----

export async function loginApi(email: string, password: string) {
  return apiFetch<{ token: string; user: AuthUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function registerApi(payload: Record<string, unknown>) {
  return apiFetch<AuthUser>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getMeApi() {
  return apiFetch<AuthUser>('/auth/me');
}

export async function logoutApi() {
  try {
    await apiFetch<null>('/auth/logout', { method: 'POST' });
  } finally {
    setStoredToken(null);
  }
}

// ---- Profiles ----

function profileEndpoint(role: BackendRole) {
  if (role === 'patient') return '/patient/profile';
  if (role === 'doctor') return '/doctor/profile';
  return '/pharmacy/profile';
}

export async function getProfileApi(role: BackendRole) {
  return apiFetch<{
    id: number;
    full_name: string;
    email: string;
    phone: string | null;
    role: BackendRole;
    profile: Record<string, any> | null;
  }>(profileEndpoint(role));
}

export async function updateProfileApi(role: BackendRole, body: Record<string, unknown>) {
  return apiFetch<{
    id: number;
    full_name: string;
    email: string;
    phone: string | null;
    role: BackendRole;
    profile: Record<string, any> | null;
  }>(profileEndpoint(role), {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

// ---- Doctors ----

export interface DoctorSummary {
  doctor_id: number;
  user_id: number;
  full_name: string;
  phone: string | null;
  specialization: string;
  qualification: string;
  experience_years: number;
  consultation_fee: number;
}

export async function listDoctorsApi(params?: { search?: string; specialization?: string }) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.specialization) qs.set('specialization', params.specialization);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<DoctorSummary[]>(`/doctors${query}`);
}

export async function getDoctorByIdApi(doctorId: number) {
  return apiFetch<DoctorSummary & { created_at?: string }>(`/doctors/${doctorId}`);
}

// ---- Appointments ----

export interface Appointment {
  id: number;
  patient_id: number;
  doctor_id: number;
  appointment_datetime: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  reason: string | null;
  notes: string | null;
  created_at: string;
  doctor: {
    doctor_id: number;
    full_name: string;
    specialization: string;
    consultation_fee: number;
  };
  patient?: {
    patient_id: number;
    full_name: string;
    phone: string | null;
    date_of_birth: string | null;
    gender: string | null;
    blood_group: string | null;
  };
}

export async function listAppointmentsApi(status?: string) {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiFetch<Appointment[]>(`/appointments${query}`);
}

export async function bookAppointmentApi(body: {
  doctor_id: number;
  appointment_datetime: string;
  reason?: string;
}) {
  return apiFetch<Appointment>('/appointments', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function updateAppointmentStatusApi(
  appointmentId: number,
  body: { status: string; notes?: string }
) {
  return apiFetch<Appointment>(`/appointments/${appointmentId}/status`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

// ---- Prescriptions ----

export interface PrescriptionItem {
  id?: number;
  medicine_name: string;
  dosage_instructions: string;
  frequency: string;
  duration: string;
  quantity: number;
}

export interface Prescription {
  id: number;
  appointment_id: number;
  doctor_id: number;
  patient_id: number;
  diagnosis: string;
  notes: string | null;
  created_at: string;
  doctor_name: string;
  doctor_specialization: string;
  patient_name: string;
  items: PrescriptionItem[];
}

export async function listPrescriptionsApi() {
  return apiFetch<Prescription[]>('/prescriptions');
}

export async function createPrescriptionApi(
  appointmentId: number,
  body: { diagnosis: string; notes?: string; items: PrescriptionItem[] }
) {
  return apiFetch<Prescription>(`/appointments/${appointmentId}/prescriptions`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

// ---- Medicines & Pharmacy Inventory ----

export interface MedicineListing {
  inventory_id: number;
  pharmacy_id: number;
  pharmacy_name?: string;
  pharmacy_address?: string | null;
  pharmacy_contact?: string | null;
  medicine_id: number;
  medicine_name: string;
  generic_name: string | null;
  category: string | null;
  manufacturer: string | null;
  dosage_form: string;
  strength: string;
  requires_prescription: boolean;
  stock_quantity: number;
  unit_price: number;
  is_available: boolean;
}

export async function browseMedicinesApi(params?: { search?: string; category?: string }) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.category) qs.set('category', params.category);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<MedicineListing[]>(`/medicines${query}`);
}

export async function listPharmacyInventoryApi() {
  return apiFetch<MedicineListing[]>('/pharmacy/inventory');
}

export async function addPharmacyInventoryApi(body: Record<string, unknown>) {
  return apiFetch<MedicineListing>('/pharmacy/inventory', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function updatePharmacyInventoryApi(inventoryId: number, body: Record<string, unknown>) {
  return apiFetch<MedicineListing>(`/pharmacy/inventory/${inventoryId}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function deletePharmacyInventoryApi(inventoryId: number) {
  return apiFetch<null>(`/pharmacy/inventory/${inventoryId}`, {
    method: 'DELETE',
  });
}

// ---- Medicine Orders ----

export interface OrderItem {
  id: number;
  inventory_id: number | null;
  medicine_id: number;
  medicine_name_snapshot: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface MedicineOrder {
  id: number;
  patient_id: number;
  pharmacy_id: number;
  prescription_id: number | null;
  status: 'pending' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled';
  total_amount: number;
  delivery_address: string | null;
  notes: string | null;
  created_at: string;
  pharmacy_name: string;
  patient_name: string;
  patient_phone: string | null;
  items: OrderItem[];
  prescription?: {
    id: number;
    appointment_id: number;
    diagnosis: string;
    notes: string | null;
    doctor_name: string;
    doctor_specialization: string;
    items: PrescriptionItem[];
  } | null;
}

export async function listOrdersApi(status?: string) {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiFetch<MedicineOrder[]>(`/orders${query}`);
}

export async function getOrderByIdApi(orderId: number) {
  return apiFetch<MedicineOrder>(`/orders/${orderId}`);
}

export async function placeOrderApi(body: {
  pharmacy_id: number;
  prescription_id?: number | null;
  delivery_address?: string;
  notes?: string;
  items: { inventory_id: number; quantity: number }[];
}) {
  return apiFetch<MedicineOrder>('/orders', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function updateOrderStatusApi(orderId: number, status: string) {
  return apiFetch<MedicineOrder>(`/pharmacy/orders/${orderId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
