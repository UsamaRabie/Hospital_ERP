import axios from 'axios';
import toast from 'react-hot-toast';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

/* The session token is an httpOnly cookie set by the API, so it is sent
   automatically and is never readable from page JavaScript. */
const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

/* Double-submit CSRF: the API puts a random token in a readable cookie and
   refuses any cookie-authenticated write that does not echo it back. */
const readCookie = (name: string): string => {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : '';
};

api.interceptors.request.use((config) => {
  const token = readCookie('csrf');
  if (token) config.headers['X-CSRF-Token'] = token;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.message || 'حدث خطأ غير متوقع';
    if (error.response?.status === 401) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    toast.error(message);
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (data: { name: string; email: string; password: string }) =>
    api.post('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  googleAuth: (data: { credential: string; role?: string }) =>
    api.post('/auth/google', data),
  getMe: () => api.get('/auth/me'),
  forgotPassword: (data: { email: string }) => api.post('/auth/forgot-password', data),
  resetPassword: (data: { token: string; password: string }) => api.post('/auth/reset-password', data),
  logout: () => api.post('/auth/logout'),
  verifyEmail: (data: { token: string }) => api.post('/auth/verify-email', data),
  resendVerification: (data: { email: string }) => api.post('/auth/resend-verification', data),
  updateProfile: (data: FormData) =>
    api.put('/auth/profile', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
};

export const doctorApi = {
  getAll: (params?: Record<string, string | number>) =>
    api.get('/doctors', { params }),
  getById: (id: string) => api.get(`/doctors/${id}`),
  getMyProfile: () => api.get('/doctors/me'),
  updateProfile: (data: FormData) =>
    api.put('/doctors/profile', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  getAppointments: (params?: Record<string, string | number>) =>
    api.get('/doctors/appointments/list', { params }),
  getStats: () => api.get('/doctors/stats/dashboard'),
  getWeeklyView: () => api.get('/doctors/weekly-view'),
};

/* ===== ERP APIs ===== */

export const hospitalApi = {
  getPublicInfo: () => api.get('/hospital/public/info'),
  getDepartments: () => api.get('/hospital/public/departments'),
  getSpecialties: (departmentId?: string) =>
    api.get('/hospital/public/specialties', { params: departmentId ? { department: departmentId } : {} }),
  getBranches: () => api.get('/hospital/branches'),

  /* Admin management */
  listDepartments: () => api.get('/hospital/departments'),
  createDepartment: (data: any) => api.post('/hospital/departments', data),
  updateDepartment: (id: string, data: any) => api.put(`/hospital/departments/${id}`, data),
  deleteDepartment: (id: string) => api.delete(`/hospital/departments/${id}`),

  listSpecialties: () => api.get('/hospital/specialties'),
  createSpecialty: (data: any) => api.post('/hospital/specialties', data),
  updateSpecialty: (id: string, data: any) => api.put(`/hospital/specialties/${id}`, data),
  deleteSpecialty: (id: string) => api.delete(`/hospital/specialties/${id}`),

  createBranch: (data: any) => api.post('/hospital/branches', data),
  updateBranch: (id: string, data: any) => api.put(`/hospital/branches/${id}`, data),
  deleteBranch: (id: string) => api.delete(`/hospital/branches/${id}`),

  getSettings: () => api.get('/hospital/settings'),
  updateSettings: (data: any) => api.put('/hospital/settings', data),
};

export const doctorAdminApi = {
  getAll: (params?: Record<string, string | number>) =>
    api.get('/doctors-admin', { params }),
  create: (data: any) => api.post('/doctors-admin', data),
  update: (id: string, data: any) => api.put(`/doctors-admin/${id}`, data),
  setStatus: (id: string, employmentStatus: string, reason?: string) =>
    api.patch(`/doctors-admin/${id}/status`, { employmentStatus, reason }),
  getSchedule: (doctorId: string) => api.get(`/doctors-admin/${doctorId}/schedule`),
  saveSchedule: (doctorId: string, data: any) => api.put(`/doctors-admin/${doctorId}/schedule`, data),
  getLeaves: (params?: Record<string, string | number>) =>
    api.get('/doctors-admin/leaves', { params }),
  createLeave: (data: any) => api.post('/doctors-admin/leaves', data),
  cancelLeave: (id: string) => api.delete(`/doctors-admin/leaves/${id}`),
};

export const patientsAdminApi = {
  search: (q?: string, page?: number, limit?: number) =>
    api.get('/staff-patients', { params: { q, page, limit } }),
  getById: (id: string) => api.get(`/staff-patients/${id}`),
  create: (data: any) => api.post('/staff-patients', data),
  update: (id: string, data: any) => api.put(`/staff-patients/${id}`, data),
};

export const visitApi = {
  getQueue: () => api.get('/visits/queue'),
  getPatientVisits: (patientId: string) => api.get(`/visits/patient/${patientId}`),
  getMyVisits: () => api.get('/visits/my'),
  getDoctorVisits: (params?: Record<string, string | number>) => api.get('/visits/mine', { params }),
  create: (data: any) => api.post('/visits', data),
  update: (id: string, data: any) => api.put(`/visits/${id}`, data),
  /* Phase 5 — clinical lifecycle */
  get: (id: string) => api.get(`/visits/${id}`),
  getByAppointment: (appointmentId: string) => api.get(`/visits/by-appointment/${appointmentId}`),
  addService: (id: string, serviceId: string, quantity?: number) =>
    api.post(`/visits/${id}/services`, { serviceId, quantity }),
  removeService: (id: string, itemId: string) => api.delete(`/visits/${id}/services/${itemId}`),
  complete: (id: string) => api.post(`/visits/${id}/complete`),
  generateInvoice: (id: string) => api.post(`/visits/${id}/invoice`),
};

export const catalogApi = {
  /* Doctor-facing price-free clinical catalog */
  list: (params?: { q?: string; category?: string }) => api.get('/services/catalog', { params }),
};

export const prescriptionApi = {
  getMy: () => api.get('/prescriptions/my'),
  getByDoctor: (patientId?: string) =>
    api.get('/prescriptions/doctor', { params: patientId ? { patientId } : {} }),
  create: (data: any) => api.post('/prescriptions', data),
};

export const employeeApi = {
  getAll: (params?: Record<string, string | number>) =>
    api.get('/employees', { params }),
  create: (data: any) => api.post('/employees', data),
  update: (id: string, data: any) => api.put(`/employees/${id}`, data),
};

export const financeApi = {
  getReport: (params?: Record<string, string | number>) =>
    api.get('/finance/report', { params }),
  getExpenses: (params?: Record<string, string | number>) =>
    api.get('/finance/expenses', { params }),
  createExpense: (data: any) => api.post('/finance/expenses', data),
  updateExpense: (id: string, data: any) => api.put(`/finance/expenses/${id}`, data),
  deleteExpense: (id: string) => api.delete(`/finance/expenses/${id}`),
};

export const auditApi = {
  getLogs: (params?: Record<string, string | number>) =>
    api.get('/audit-logs', { params }),
  getStats: () => api.get('/audit-logs/stats'),
};

export const dashboardApi = {
  getSummary: () => api.get('/dashboard/summary'),
};

export const appointmentApi = {
  book: (data: { doctorId: string; date: string; startTime: string; endTime: string; reason?: string; familyMemberId?: string; familyMemberName?: string; familyMemberRelation?: string }) =>
    api.post('/appointments', data),
  getConsultationPrice: () => api.get('/appointments/consultation-price'),
  getAvailability: (doctorId: string, date: string) =>
    api.get('/appointments/availability', { params: { doctorId, date } }),
  getRangeAvailability: (doctorId: string, from: string, to: string) =>
    api.get('/appointments/range-availability', { params: { doctorId, from, to } }),
  getMyAppointments: (params?: Record<string, string | number>) =>
    api.get('/appointments/my-appointments', { params }),
  getAll: (params?: Record<string, string | number>) =>
    api.get('/appointments/all', { params }),
  createReceptionBooking: (data: any) =>
    api.post('/appointments/reception', data),
  updateStatus: (id: string, data: { status: string; cancellationReason?: string }) =>
    api.put(`/appointments/${id}/status`, data),
  reschedule: (id: string, data: { date: string; startTime: string; endTime: string; reason?: string }) =>
    api.put(`/appointments/${id}/reschedule`, data),
  /* Money is collected ONLY through the invoice domain (invoicesApi.pay) */
  cancel: (id: string, reason?: string) =>
    api.put(`/appointments/${id}/cancel`, { reason }),
  addTreatment: (id: string, data: { treatment: string; markCompleted?: boolean }) =>
    api.put(`/appointments/${id}/treatment`, data),
  getQueueInfo: (doctorId: string) =>
    api.get(`/appointments/queue/${doctorId}`),
};

export const patientApi = {
  getMyProfile: () => api.get('/patients/profile'),
  updateProfile: (data: Record<string, any>) =>
    api.put('/patients/profile', data),
  getFamilyMembers: () => api.get('/patients/family'),
  addFamilyMember: (data: any) => api.post('/patients/family', data),
  updateFamilyMember: (id: string, data: any) => api.put(`/patients/family/${id}`, data),
  deleteFamilyMember: (id: string) => api.delete(`/patients/family/${id}`),
  getMedicalHistory: (params?: string) => api.get(`/patients/medical-history${params || ''}`),
  addMedicalHistory: (data: any) => api.post('/patients/medical-history', data),
  getLabResults: (params?: string) => api.get(`/patients/lab-results${params || ''}`),
  addLabResult: (data: any) => api.post('/patients/lab-results', data),
  uploadLabFile: (data: FormData) => api.post('/patients/lab-results/upload', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  deleteLabResult: (id: string, params?: string) => api.delete(`/patients/lab-results/${id}${params || ''}`),
  getChronicDiseases: (params?: string) => api.get(`/patients/chronic-diseases${params || ''}`),
  addChronicDisease: (data: any) => api.post('/patients/chronic-diseases', data),
  getPatientFullHistory: (patientId: string, params?: Record<string, string>) => api.get(`/patients/${patientId}/full-history`, { params }),
  getMyTreatments: (params?: string) => api.get(`/patients/treatments${params || ''}`),
};


export const notificationApi = {
  getAll: (params?: Record<string, string | number>) =>
    api.get('/notifications', { params }),
  markAsRead: (id: string) => api.put(`/notifications/${id}/read`),
  markAllAsRead: () => api.put('/notifications/read-all'),
};

export const messageApi = {
  send: (data: { receiverId: string; content: string; appointmentId?: string }) =>
    api.post('/messages', data),
  getConversations: () => api.get('/messages/conversations'),
  getConversation: (userId: string, params?: Record<string, string | number>) =>
    api.get(`/messages/${userId}`, { params }),
};

export const adminApi = {
  getDashboard: () => api.get('/admin/dashboard'),
  getDoctors: (params?: Record<string, string | number>) =>
    api.get('/admin/doctors', { params }),
  toggleUserStatus: (id: string) => api.put(`/admin/users/${id}/toggle-status`),
  getPatients: (params?: Record<string, string | number>) =>
    api.get('/admin/patients', { params }),
  getAllUsers: (params?: Record<string, string | number>) =>
    api.get('/admin/users', { params }),
  /* Hospital admin creates a login for any staff role */
  createUser: (data: {
    name: string;
    email: string;
    password: string;
    role: string;
    phone?: string;
  }) => api.post('/admin/users', data),
  getAnalytics: () => api.get('/admin/analytics'),
  getSettings: () => api.get('/admin/settings'),
  updateSettings: (data: any) => api.put('/admin/settings', data),
};

export const telegramApi = {
  getStatus: () => api.get('/telegram/status'),
  generateLink: () => api.post('/telegram/link'),
  unlink: () => api.delete('/telegram/unlink'),
  test: () => api.post('/telegram/test'),
};

/* ================= Billing (Phase 4) ================= */

export const servicesApi = {
  list: (params?: Record<string, string | number>) => api.get('/services', { params }),
  create: (data: Record<string, unknown>) => api.post('/services', data),
  update: (id: string, data: Record<string, unknown>) => api.put(`/services/${id}`, data),
  setStatus: (id: string, active: boolean) => api.patch(`/services/${id}/status`, { active }),
  remove: (id: string) => api.delete(`/services/${id}`),
};

export const invoicesApi = {
  list: (params?: Record<string, string | number>) => api.get('/invoices', { params }),
  get: (id: string) => api.get(`/invoices/${id}`),
  create: (data: Record<string, unknown>) => api.post('/invoices', data),
  updateDraft: (id: string, data: Record<string, unknown>) => api.put(`/invoices/${id}`, data),
  issue: (id: string) => api.post(`/invoices/${id}/issue`),
  cancel: (id: string, reason: string) => api.post(`/invoices/${id}/cancel`, { reason }),
  removeDraft: (id: string) => api.delete(`/invoices/${id}`),
  pay: (
    id: string,
    data: { amount: number; method: string; referenceNumber?: string; notes?: string; idempotencyKey?: string }
  ) => api.post(`/invoices/${id}/payments`, data),
  myInvoices: (params?: Record<string, string | number>) => api.get('/invoices/my', { params }),
};

export const paymentsApi = {
  list: (params?: Record<string, string | number>) => api.get('/payments', { params }),
  get: (id: string) => api.get(`/payments/${id}`),
  receipt: (id: string) => api.get(`/payments/${id}/receipt`),
  reverse: (id: string, reason: string) => api.post(`/payments/${id}/reverse`, { reason }),
  myPayments: (params?: Record<string, string | number>) => api.get('/payments/my', { params }),
};

/* ================= Diagnostics — Lab & Radiology (Phase 7) ================= */

export const diagnosticsApi = {
  list: (params?: Record<string, string | number>) => api.get('/diagnostics', { params }),
  get: (id: string) => api.get(`/diagnostics/${id}`),
  create: (data: { domain: 'lab' | 'radiology'; patientId: string; doctorId?: string; priority?: string; clinicalIndication?: string; items: Array<{ serviceId: string; bodyPart?: string }> }) =>
    api.post('/diagnostics', data),
  accept: (id: string) => api.post(`/diagnostics/${id}/accept`),
  specimen: (id: string, data: { type: string; accessionNumber?: string; notes?: string }) =>
    api.post(`/diagnostics/${id}/specimen`, data),
  start: (id: string) => api.post(`/diagnostics/${id}/start`),
  perform: (id: string) => api.post(`/diagnostics/${id}/perform`),
  cancel: (id: string, reason: string) => api.post(`/diagnostics/${id}/cancel`, { reason }),
  submitResult: (id: string, data: Record<string, unknown>) => api.post(`/diagnostics/${id}/result`, data),
  finalize: (id: string) => api.post(`/diagnostics/${id}/result/finalize`),
  amend: (id: string, data: Record<string, unknown> & { reason: string }) =>
    api.put(`/diagnostics/${id}/result/amend`, data),
  review: (id: string, notes?: string) => api.post(`/diagnostics/${id}/review`, { notes }),
  invoice: (id: string) => api.post(`/diagnostics/${id}/invoice`),
  myResults: (params?: Record<string, string | number>) => api.get('/diagnostics/my/results', { params }),
  myResult: (id: string) => api.get(`/diagnostics/my/results/${id}`),
};

/* ================= HR, Attendance, Leave & Payroll (Phase 8) ================= */

export const hrApi = {
  /* employees */
  employees: (params?: Record<string, string | number | undefined>) => api.get('/hr/employees', { params }),
  employee: (id: string) => api.get(`/hr/employees/${id}`),
  createEmployee: (data: Record<string, unknown>) => api.post('/hr/employees', data),
  updateEmployee: (id: string, data: Record<string, unknown>) => api.put(`/hr/employees/${id}`, data),
  setEmployeeStatus: (id: string, status: string) => api.patch(`/hr/employees/${id}/status`, { status }),
  positions: () => api.get('/hr/positions'),
  createPosition: (data: Record<string, unknown>) => api.post('/hr/positions', data),
  setPositionStatus: (id: string, active: boolean) => api.patch(`/hr/positions/${id}/status`, { active }),

  /* contracts */
  contracts: (params?: Record<string, string | number | undefined>) => api.get('/hr/contracts', { params }),
  contract: (id: string) => api.get(`/hr/contracts/${id}`),
  createContract: (data: Record<string, unknown>) => api.post('/hr/contracts', data),
  activateContract: (id: string) => api.patch(`/hr/contracts/${id}/activate`),
  terminateContract: (id: string, data: Record<string, unknown>) => api.patch(`/hr/contracts/${id}/terminate`, data),

  /* schedules & shifts */
  shifts: (params?: Record<string, string | number | undefined>) => api.get('/hr/shifts', { params }),
  createShift: (data: Record<string, unknown>) => api.post('/hr/shifts', data),
  updateShift: (id: string, data: Record<string, unknown>) => api.put(`/hr/shifts/${id}`, data),
  schedules: (params?: Record<string, string | number | undefined>) => api.get('/hr/schedules', { params }),
  createSchedule: (data: Record<string, unknown>) => api.post('/hr/schedules', data),
  deleteSchedule: (id: string) => api.delete(`/hr/schedules/${id}`),
  holidays: (params?: Record<string, string | number | undefined>) => api.get('/hr/holidays', { params }),
  createHoliday: (data: Record<string, unknown>) => api.post('/hr/holidays', data),
  updateHoliday: (id: string, data: Record<string, unknown>) => api.put(`/hr/holidays/${id}`, data),
  deleteHoliday: (id: string) => api.delete(`/hr/holidays/${id}`),

  /* attendance & corrections */
  attendance: (params?: Record<string, string | number | undefined>) => api.get('/hr/attendance', { params }),
  manualCheckIn: (data: Record<string, unknown>) => api.post('/hr/attendance/manual-check-in', data),
  manualCheckOut: (data: Record<string, unknown>) => api.post('/hr/attendance/manual-check-out', data),
  createAttendance: (data: Record<string, unknown>) => api.post('/hr/attendance', data),
  requestCorrection: (id: string, data: Record<string, unknown>) => api.post(`/hr/attendance/${id}/corrections`, data),
  corrections: (params?: Record<string, string | number | undefined>) => api.get('/hr/corrections', { params }),
  decideCorrection: (id: string, decision: 'approve' | 'reject', reviewNotes?: string) =>
    api.patch(`/hr/corrections/${id}/decide`, { decision, reviewNotes }),

  /* leave */
  leaveTypes: () => api.get('/hr/leave-types'),
  createLeaveType: (data: Record<string, unknown>) => api.post('/hr/leave-types', data),
  balances: (params?: Record<string, string | number | undefined>) => api.get('/hr/balances', { params }),
  allocateBalance: (data: Record<string, unknown>) => api.post('/hr/balances/allocate', data),
  leaveRequests: (params?: Record<string, string | number | undefined>) => api.get('/hr/leave-requests', { params }),
  submitLeaveRequest: (data: Record<string, unknown>) => api.post('/hr/leave-requests', data),
  approveLeaveRequest: (id: string) => api.patch(`/hr/leave-requests/${id}/approve`),
  rejectLeaveRequest: (id: string, reason?: string) => api.patch(`/hr/leave-requests/${id}/reject`, { reason }),
  cancelLeaveRequest: (id: string) => api.patch(`/hr/leave-requests/${id}/cancel`),

  /* payroll */
  payrollPeriods: (params?: Record<string, string | number | undefined>) => api.get('/hr/payroll/periods', { params }),
  createPayrollPeriod: (data: { from: string; to: string; notes?: string }) => api.post('/hr/payroll/periods', data),
  calculatePeriod: (id: string) => api.post(`/hr/payroll/periods/${id}/calculate`),
  approvePeriod: (id: string) => api.patch(`/hr/payroll/periods/${id}/approve`),
  payPeriod: (id: string) => api.patch(`/hr/payroll/periods/${id}/pay`),
  closePeriod: (id: string) => api.patch(`/hr/payroll/periods/${id}/close`),
  payrollRecords: (params?: Record<string, string | number | undefined>) => api.get('/hr/payroll/records', { params }),
  payrollRecord: (id: string) => api.get(`/hr/payroll/records/${id}`),
  payslip: (id: string) => api.get(`/hr/payroll/payslips/${id}`),

  /* reports */
  attendanceReport: (params?: Record<string, string | number | undefined>) => api.get('/hr/reports/attendance', { params }),
  leaveReport: (params?: Record<string, string | number | undefined>) => api.get('/hr/reports/leave', { params }),
  payrollReport: (params?: Record<string, string | number | undefined>) => api.get('/hr/reports/payroll', { params }),
};

export const hrSelfApi = {
  myAttendance: (params?: Record<string, string | number | undefined>) => api.get('/hr/me/attendance', { params }),
  checkIn: () => api.post('/hr/attendance/check-in'),
  checkOut: () => api.post('/hr/attendance/check-out'),
  myBalances: (params?: Record<string, string | number | undefined>) => api.get('/hr/me/balances', { params }),
  myLeaveRequests: (params?: Record<string, string | number | undefined>) => api.get('/hr/me/leave-requests', { params }),
};

/* ================= HR Phase 15 (Overtime, Advances, Settings, Adjustments, Analytics) ================= */

export const hrPhase15Api = {
  /* overtime */
  overtime: (params?: Record<string, string | number | undefined>) => api.get('/hr/overtime', { params }),
  overtimeById: (id: string) => api.get(`/hr/overtime/${id}`),
  createOvertime: (data: Record<string, unknown>) => api.post('/hr/overtime', data),
  approveOvertime: (id: string) => api.patch(`/hr/overtime/${id}/approve`),
  rejectOvertime: (id: string, reason: string) => api.patch(`/hr/overtime/${id}/reject`, { reason }),
  cancelOvertime: (id: string, cancellationReason: string) => api.patch(`/hr/overtime/${id}/cancel`, { cancellationReason }),

  /* advances / loans */
  advances: (params?: Record<string, string | number | undefined>) => api.get('/hr/advances', { params }),
  createAdvance: (data: Record<string, unknown>) => api.post('/hr/advances', data),
  approveAdvance: (id: string) => api.patch(`/hr/advances/${id}/approve`),
  rejectAdvance: (id: string, reason: string) => api.patch(`/hr/advances/${id}/reject`, { reason }),
  cancelAdvance: (id: string, cancellationReason: string) => api.patch(`/hr/advances/${id}/cancel`, { cancellationReason }),

  /* payroll settings */
  payrollSettings: () => api.get('/hr/payroll-settings'),
  updatePayrollSettings: (data: Record<string, unknown>) => api.put('/hr/payroll-settings', data),

  /* payroll adjustments */
  adjustments: (params?: Record<string, string | number | undefined>) => api.get('/hr/adjustments', { params }),
  createAdjustment: (data: Record<string, unknown>) => api.post('/hr/adjustments', data),
  revertAdjustment: (id: string, reason: string) => api.patch(`/hr/adjustments/${id}/revert`, { reason }),

  /* contract amend / renew */
  amendContract: (id: string, data: Record<string, unknown>) => api.patch(`/hr/contracts/${id}/amend`, data),
  renewContract: (id: string, data: { newEndDate: string; newBaseSalary?: number; reason?: string }) =>
    api.post(`/hr/contracts/${id}/renew`, data),

  /* analytics */
  hrDashboard: (params?: Record<string, string | number | undefined>) => api.get('/hr/analytics/dashboard', { params }),
  workforceAnalytics: (params?: Record<string, string | number | undefined>) => api.get('/hr/analytics/workforce', { params }),
  attendanceAnalytics: (params?: Record<string, string | number | undefined>) => api.get('/hr/analytics/attendance', { params }),
  payrollAnalytics: (params?: Record<string, string | number | undefined>) => api.get('/hr/analytics/payroll', { params }),

  /* payroll posting */
  postPeriod: (id: string) => api.patch(`/hr/payroll/periods/${id}/post`),
};

/* ================= Inventory & Procurement (Phase 9) ================= */

export const inventoryApi = {
  /* The endpoint answers { data, pagination }. The inventory screens were
     written against a `stock` key, so they rendered an empty table while the
     pagination said "21 items". Normalise here, once, so every screen reads
     the same shape. */
  getStock: (params?: Record<string, unknown>) =>
    api.get('/inventory/stock', { params }).then((res) => {
      const body = res.data || {};
      const raw = (body.stock ?? body.data ?? []) as Array<Record<string, unknown>>;
      /* The API groups batches per item and warehouse and reports the sum as
         totalAvailable. Screens read availableQuantity, so expose both. */
      const rows = raw.map((r) => ({
        ...r,
        availableQuantity: Number(r.availableQuantity ?? r.totalAvailable ?? 0),
        receivedQuantity: Number(r.receivedQuantity ?? r.totalReceived ?? 0),
      }));
      return { ...res, data: { ...body, stock: rows } };
    }),
  getMovements: (params?: Record<string, unknown>) => api.get('/inventory/movements', { params }),
  getLowStock: () => api.get('/inventory/low-stock'),
  getExpiring: (params?: Record<string, unknown>) => api.get('/inventory/expiring', { params }),
  getExpired: () => api.get('/inventory/expired'),
  receive: (data: Record<string, unknown>) => api.post('/inventory/receive', data),
  adjust: (data: Record<string, unknown>) => api.post('/inventory/adjust', data),
  deduct: (data: Record<string, unknown>) => api.post('/inventory/deduct', data),
  transfer: (data: Record<string, unknown>) => api.post('/inventory/transfer', data),
  getWarehouseStock: (warehouseId: string, params?: Record<string, unknown>) =>
    api.get(`/inventory/warehouse/${warehouseId}/stock`, { params }),
  getItemStock: (itemId: string, params?: Record<string, unknown>) =>
    api.get(`/inventory/item/${itemId}/stock`, { params }),
  getItemLedger: (itemId: string, params?: Record<string, unknown>) =>
    api.get(`/inventory/item/${itemId}/ledger`, { params }),
};

export const procurementApi = {
  // Suppliers
  createSupplier: (data: Record<string, unknown>) => api.post('/procurement/suppliers', data),
  listSuppliers: (params?: Record<string, unknown>) => api.get('/procurement/suppliers', { params }),
  getSupplier: (id: string) => api.get(`/procurement/suppliers/${id}`),
  updateSupplier: (id: string, data: Record<string, unknown>) => api.put(`/procurement/suppliers/${id}`, data),
  toggleSupplierActive: (id: string, isActive: boolean) =>
    api.patch(`/procurement/suppliers/${id}/toggle-active`, { isActive }),
  getSupplierPerformance: (id: string) => api.get(`/procurement/suppliers/${id}/performance`),
  // Purchase Requests
  createPR: (data: Record<string, unknown>) => api.post('/procurement/purchase-requests', data),
  listPRs: (params?: Record<string, unknown>) => api.get('/procurement/purchase-requests', { params }),
  getPR: (id: string) => api.get(`/procurement/purchase-requests/${id}`),
  submitPR: (id: string) => api.patch(`/procurement/purchase-requests/${id}/submit`),
  approvePR: (id: string, notes?: string) =>
    api.patch(`/procurement/purchase-requests/${id}/approve`, { notes }),
  rejectPR: (id: string, reason: string) =>
    api.patch(`/procurement/purchase-requests/${id}/reject`, { reason }),
  // Purchase Orders
  createPO: (data: Record<string, unknown>) => api.post('/procurement/purchase-orders', data),
  listPOs: (params?: Record<string, unknown>) => api.get('/procurement/purchase-orders', { params }),
  getPO: (id: string) => api.get(`/procurement/purchase-orders/${id}`),
  issuePO: (id: string) => api.patch(`/procurement/purchase-orders/${id}/issue`),
  cancelPO: (id: string, reason: string) =>
    api.patch(`/procurement/purchase-orders/${id}/cancel`, { reason }),
  closePO: (id: string) => api.patch(`/procurement/purchase-orders/${id}/close`),
  // Goods Receipts
  createGRN: (data: Record<string, unknown>) => api.post('/procurement/goods-receipts', data),
  listGRNs: (params?: Record<string, unknown>) => api.get('/procurement/goods-receipts', { params }),
  getGRN: (id: string) => api.get(`/procurement/goods-receipts/${id}`),
  postGRN: (id: string) => api.patch(`/procurement/goods-receipts/${id}/post`),
  cancelGRN: (id: string, reason: string) =>
    api.patch(`/procurement/goods-receipts/${id}/cancel`, { reason }),
  // RFQs (Phase 14)
  createRFQ: (data: Record<string, unknown>) => api.post('/procurement/rfqs', data),
  listRFQs: (params?: Record<string, unknown>) => api.get('/procurement/rfqs', { params }),
  getRFQ: (id: string) => api.get(`/procurement/rfqs/${id}`),
  issueRFQ: (id: string) => api.patch(`/procurement/rfqs/${id}/issue`),
  cancelRFQ: (id: string, reason: string) => api.patch(`/procurement/rfqs/${id}/cancel`, { reason }),
  addSupplierToRFQ: (id: string, supplierId: string) =>
    api.post(`/procurement/rfqs/${id}/suppliers`, { supplierId }),
  removeSupplierFromRFQ: (id: string, supplierId: string) =>
    api.delete(`/procurement/rfqs/${id}/suppliers/${supplierId}`),
  compareQuotations: (id: string) => api.get(`/procurement/rfqs/${id}/compare`),
  // Supplier Quotations (Phase 14)
  createQuotation: (data: Record<string, unknown>) => api.post('/procurement/quotations', data),
  listQuotations: (params?: Record<string, unknown>) => api.get('/procurement/quotations', { params }),
  getQuotation: (id: string) => api.get(`/procurement/quotations/${id}`),
  submitQuotation: (id: string) => api.patch(`/procurement/quotations/${id}/submit`),
  selectQuotation: (id: string) => api.patch(`/procurement/quotations/${id}/select`),
  rejectQuotation: (id: string, reason: string) =>
    api.patch(`/procurement/quotations/${id}/reject`, { reason }),
  // Purchase Returns (Phase 14)
  createReturn: (data: Record<string, unknown>) => api.post('/procurement/purchase-returns', data),
  listReturns: (params?: Record<string, unknown>) => api.get('/procurement/purchase-returns', { params }),
  getReturn: (id: string) => api.get(`/procurement/purchase-returns/${id}`),
  submitReturn: (id: string) => api.patch(`/procurement/purchase-returns/${id}/submit`),
  approveReturn: (id: string) => api.patch(`/procurement/purchase-returns/${id}/approve`),
  processReturn: (id: string) => api.patch(`/procurement/purchase-returns/${id}/process`),
  cancelReturn: (id: string, reason: string) =>
    api.patch(`/procurement/purchase-returns/${id}/cancel`, { reason }),
  // Supplier Invoices (Phase 14)
  createSupplierInvoice: (data: Record<string, unknown>) => api.post('/procurement/supplier-invoices', data),
  listSupplierInvoices: (params?: Record<string, unknown>) => api.get('/procurement/supplier-invoices', { params }),
  getSupplierInvoice: (id: string) => api.get(`/procurement/supplier-invoices/${id}`),
  matchSupplierInvoice: (id: string) => api.patch(`/procurement/supplier-invoices/${id}/match`),
  approveSupplierInvoice: (id: string) => api.patch(`/procurement/supplier-invoices/${id}/approve`),
  postSupplierInvoice: (id: string) => api.patch(`/procurement/supplier-invoices/${id}/post`),
  cancelSupplierInvoice: (id: string, reason: string) =>
    api.patch(`/procurement/supplier-invoices/${id}/cancel`, { reason }),
  // Procurement Budgets (Phase 14)
  createBudget: (data: Record<string, unknown>) => api.post('/procurement/budgets', data),
  listBudgets: (params?: Record<string, unknown>) => api.get('/procurement/budgets', { params }),
  getBudget: (id: string) => api.get(`/procurement/budgets/${id}`),
  updateBudget: (id: string, data: Record<string, unknown>) => api.put(`/procurement/budgets/${id}`, data),
  activateBudget: (id: string) => api.patch(`/procurement/budgets/${id}/activate`),
  closeBudget: (id: string) => api.patch(`/procurement/budgets/${id}/close`),
  // Supplier Evaluations (Phase 14)
  createEvaluation: (data: Record<string, unknown>) => api.post('/procurement/supplier-evaluations', data),
  listEvaluations: (params?: Record<string, unknown>) => api.get('/procurement/supplier-evaluations', { params }),
  getEvaluation: (id: string) => api.get(`/procurement/supplier-evaluations/${id}`),
  // Performance & Analytics (Phase 14)
  getSupplierPerformanceEnhanced: (id: string) =>
    api.get(`/procurement/suppliers/${id}/performance-enhanced`),
  getDashboard: (params?: Record<string, unknown>) => api.get('/procurement/analytics/dashboard', { params }),
  getSpendAnalytics: (params?: Record<string, unknown>) => api.get('/procurement/analytics/spend', { params }),
  getVarianceAnalytics: (params?: Record<string, unknown>) => api.get('/procurement/analytics/variance', { params }),
};

/* ================= Insurance & Claims (Phase 10) ================= */

export const insuranceApi = {
  // Companies
  createCompany: (data: Record<string, unknown>) => api.post('/insurance/companies', data),
  listCompanies: (params?: Record<string, unknown>) => api.get('/insurance/companies', { params }),
  getCompany: (id: string) => api.get(`/insurance/companies/${id}`),
  updateCompany: (id: string, data: Record<string, unknown>) => api.put(`/insurance/companies/${id}`, data),
  toggleCompanyActive: (id: string, isActive: boolean) => api.patch(`/insurance/companies/${id}/toggle-active`, { isActive }),
  getCompanyStats: (id: string) => api.get(`/insurance/companies/${id}/stats`),
  // Plans
  createPlan: (data: Record<string, unknown>) => api.post('/insurance/plans', data),
  listPlans: (params?: Record<string, unknown>) => api.get('/insurance/plans', { params }),
  getPlan: (id: string) => api.get(`/insurance/plans/${id}`),
  updatePlan: (id: string, data: Record<string, unknown>) => api.put(`/insurance/plans/${id}`, data),
  togglePlanActive: (id: string, isActive: boolean) => api.patch(`/insurance/plans/${id}/toggle-active`, { isActive }),
  // Policies
  createPolicy: (data: Record<string, unknown>) => api.post('/insurance/policies', data),
  listPolicies: (params?: Record<string, unknown>) => api.get('/insurance/policies', { params }),
  getPolicy: (id: string) => api.get(`/insurance/policies/${id}`),
  updatePolicy: (id: string, data: Record<string, unknown>) => api.put(`/insurance/policies/${id}`, data),
  getPatientPolicies: (patientId: string) => api.get(`/insurance/policies/patient/${patientId}`),
  // Eligibility
  checkEligibility: (data: Record<string, unknown>) => api.post('/insurance/eligibility', data),
  listEligibility: (params?: Record<string, unknown>) => api.get('/insurance/eligibility', { params }),
  // Claims
  createClaim: (data: Record<string, unknown>) => api.post('/insurance/claims', data),
  updateClaimDraft: (id: string, data: Record<string, unknown>) => api.patch(`/insurance/claims/${id}/draft`, data),
  markReady: (id: string) => api.patch(`/insurance/claims/${id}/ready`),
  submitClaim: (id: string) => api.post(`/insurance/claims/${id}/submit`),
  decideClaim: (id: string, data: Record<string, unknown>) => api.post(`/insurance/claims/${id}/decision`, data),
  cancelClaim: (id: string, reason: string) => api.patch(`/insurance/claims/${id}/cancel`, { reason }),
  listClaims: (params?: Record<string, unknown>) => api.get('/insurance/claims', { params }),
  getClaim: (id: string) => api.get(`/insurance/claims/${id}`),
  // Reports
  getSummary: (params?: Record<string, unknown>) => api.get('/insurance/reports/summary', { params }),
  getByInsurer: (params?: Record<string, unknown>) => api.get('/insurance/reports/by-insurer', { params }),
  // Patient
  myPolicies: () => api.get('/insurance/my-policies'),
  myClaims: (params?: Record<string, unknown>) => api.get('/insurance/my-claims', { params }),
  myClaimDetail: (id: string) => api.get(`/insurance/my-claims/${id}`),
};

/* ================= Accounting & GL (Phase 11) ================= */

export const accountingApi = {
  // Accounts
  createAccount: (data: Record<string, unknown>) => api.post('/accounting', data),
  listAccounts: (params?: Record<string, unknown>) => api.get('/accounting', { params }),
  getAccountHierarchy: () => api.get('/accounting/hierarchy'),
  getAccount: (id: string) => api.get(`/accounting/${id}`),
  updateAccount: (id: string, data: Record<string, unknown>) => api.put(`/accounting/${id}`, data),
  toggleAccountActive: (id: string, isActive: boolean) => api.patch(`/accounting/${id}/toggle-active`, { isActive }),
  getAccountBalance: (id: string, params?: Record<string, unknown>) => api.get(`/accounting/${id}/balance`, { params }),
  // Journals
  createJournal: (data: Record<string, unknown>) => api.post('/accounting/journals', data),
  listJournals: (params?: Record<string, unknown>) => api.get('/accounting/journals', { params }),
  getJournal: (id: string) => api.get(`/accounting/journals/${id}`),
  addJournalLine: (id: string, data: Record<string, unknown>) => api.post(`/accounting/journals/${id}/lines`, data),
  validateJournal: (id: string) => api.post(`/accounting/journals/${id}/validate`),
  postJournal: (id: string) => api.post(`/accounting/journals/${id}/post`),
  reverseJournal: (id: string, reason: string) => api.post(`/accounting/journals/${id}/reverse`, { reason }),
  // Periods
  listPeriods: (params?: Record<string, unknown>) => api.get('/accounting/periods', { params }),
  createPeriod: (data: Record<string, unknown>) => api.post('/accounting/periods', data),
  closePeriod: (id: string) => api.post(`/accounting/periods/${id}/close`),
  // Reports
  getTrialBalance: (params?: Record<string, unknown>) => api.get('/accounting/reports/trial-balance', { params }),
  getGeneralLedger: (params?: Record<string, unknown>) => api.get('/accounting/reports/general-ledger', { params }),
  getProfitLoss: (params?: Record<string, unknown>) => api.get('/accounting/reports/profit-loss', { params }),
  getBalanceSheet: (params?: Record<string, unknown>) => api.get('/accounting/reports/balance-sheet', { params }),
  getAccountsReceivable: () => api.get('/accounting/reports/accounts-receivable'),
  getAccountsPayable: () => api.get('/accounting/reports/accounts-payable'),
  getDashboard: () => api.get('/accounting/reports/dashboard'),
};

/* ================= Treasury & Cash Management (Phase 12) ================= */

export const treasuryApi = {
  // Drawers
  createDrawer: (data: Record<string, unknown>) => api.post('/treasury/drawers', data),
  listDrawers: (params?: Record<string, unknown>) => api.get('/treasury/drawers', { params }),
  getDrawer: (id: string) => api.get(`/treasury/drawers/${id}`),
  updateDrawer: (id: string, data: Record<string, unknown>) => api.put(`/treasury/drawers/${id}`, data),
  // Sessions
  openSession: (data: Record<string, unknown>) => api.post('/treasury/sessions/open', data),
  closeSession: (id: string, data: Record<string, unknown>) => api.put(`/treasury/sessions/${id}/close`, data),
  reconcileSession: (id: string, data?: Record<string, unknown>) => api.put(`/treasury/sessions/${id}/reconcile`, data),
  listSessions: (params?: Record<string, unknown>) => api.get('/treasury/sessions', { params }),
  getSession: (id: string) => api.get(`/treasury/sessions/${id}`),
  // Movements
  recordMovement: (data: Record<string, unknown>) => api.post('/treasury/movements', data),
  reverseMovement: (id: string, reason: string) => api.post(`/treasury/movements/${id}/reverse`, { reason }),
  listMovements: (params?: Record<string, unknown>) => api.get('/treasury/movements', { params }),
  getMovement: (id: string) => api.get(`/treasury/movements/${id}`),
  // Deposits
  createDeposit: (data: Record<string, unknown>) => api.post('/treasury/deposits', data),
  confirmDeposit: (id: string) => api.put(`/treasury/deposits/${id}/confirm`),
  rejectDeposit: (id: string, reason: string) => api.put(`/treasury/deposits/${id}/reject`, { reason }),
  listDeposits: (params?: Record<string, unknown>) => api.get('/treasury/deposits', { params }),
  getDeposit: (id: string) => api.get(`/treasury/deposits/${id}`),
  // Treasury Accounts
  createTreasuryAccount: (data: Record<string, unknown>) => api.post('/treasury/accounts', data),
  listTreasuryAccounts: (params?: Record<string, unknown>) => api.get('/treasury/accounts', { params }),
  getTreasuryAccount: (id: string) => api.get(`/treasury/accounts/${id}`),
  updateTreasuryAccount: (id: string, data: Record<string, unknown>) => api.put(`/treasury/accounts/${id}`, data),
  // Transfers
  createTransfer: (data: Record<string, unknown>) => api.post('/treasury/transfers', data),
  approveTransfer: (id: string) => api.put(`/treasury/transfers/${id}/approve`),
  completeTransfer: (id: string, data?: Record<string, unknown>) => api.put(`/treasury/transfers/${id}/complete`, data),
  cancelTransfer: (id: string, reason: string) => api.put(`/treasury/transfers/${id}/cancel`, { reason }),
  rejectTransfer: (id: string, reason: string) => api.put(`/treasury/transfers/${id}/reject`, { reason }),
  listTransfers: (params?: Record<string, unknown>) => api.get('/treasury/transfers', { params }),
  getTransfer: (id: string) => api.get(`/treasury/transfers/${id}`),
  // Daily Close
  createDailyClose: (data: Record<string, unknown>) => api.post('/treasury/daily-close', data),
  closeDay: (id: string, data: Record<string, unknown>) => api.put(`/treasury/daily-close/${id}/close`, data),
  reviewDailyClose: (id: string, data?: Record<string, unknown>) => api.put(`/treasury/daily-close/${id}/review`, data),
  listDailyCloses: (params?: Record<string, unknown>) => api.get('/treasury/daily-close', { params }),
  getDailyClose: (id: string) => api.get(`/treasury/daily-close/${id}`),
  // Dashboard
  getDashboard: (params?: Record<string, unknown>) => api.get('/treasury/dashboard', { params }),
};

/* ================= Expenses (Phase 12) ================= */

export const expenseApi = {
  create: (data: Record<string, unknown>) => api.post('/expenses', data),
  list: (params?: Record<string, unknown>) => api.get('/expenses', { params }),
  get: (id: string) => api.get(`/expenses/${id}`),
  submit: (id: string) => api.put(`/expenses/${id}/submit`),
  approve: (id: string) => api.put(`/expenses/${id}/approve`),
  reject: (id: string, reason: string) => api.put(`/expenses/${id}/reject`, { reason }),
  pay: (id: string, data?: Record<string, unknown>) => api.put(`/expenses/${id}/pay`, data),
  reverse: (id: string, reason: string) => api.put(`/expenses/${id}/reverse`, { reason }),
  getDashboard: (params?: Record<string, unknown>) => api.get('/expenses/dashboard', { params }),
};

/* ================= Analytics (Phase 13) ================= */

export const analyticsApi = {
  getExecutive: (params?: Record<string, string | number>) => api.get('/analytics/executive', { params }),
  getClinical: (params?: Record<string, string | number>) => api.get('/analytics/clinical', { params }),
  getFinancial: (params?: Record<string, string | number>) => api.get('/analytics/financial', { params }),
  getInsurance: (params?: Record<string, string | number>) => api.get('/analytics/insurance', { params }),
  getTreasury: (params?: Record<string, string | number>) => api.get('/analytics/treasury', { params }),
  getInventory: (params?: Record<string, string | number>) => api.get('/analytics/inventory', { params }),
  getDoctors: (params?: Record<string, string | number>) => api.get('/analytics/doctors', { params }),
  getDepartments: (params?: Record<string, string | number>) => api.get('/analytics/departments', { params }),
  getBranches: (params?: Record<string, string | number>) => api.get('/analytics/branches', { params }),
  getPatients: (params?: Record<string, string | number>) => api.get('/analytics/patients', { params }),
  getAppointments: (params?: Record<string, string | number>) => api.get('/analytics/appointments', { params }),
  getExpenses: (params?: Record<string, string | number>) => api.get('/analytics/expenses', { params }),
};

/* ================= Supplier Settlements (Phase 12) ================= */

export const supplierSettlementApi = {
  create: (data: Record<string, unknown>) => api.post('/supplier-settlements', data),
  list: (params?: Record<string, unknown>) => api.get('/supplier-settlements', { params }),
  get: (id: string) => api.get(`/supplier-settlements/${id}`),
  submit: (id: string) => api.put(`/supplier-settlements/${id}/submit`),
  approve: (id: string) => api.put(`/supplier-settlements/${id}/approve`),
  pay: (id: string, data?: Record<string, unknown>) => api.put(`/supplier-settlements/${id}/pay`, data),
  cancel: (id: string, reason: string) => api.put(`/supplier-settlements/${id}/cancel`, { reason }),
  reverse: (id: string, reason: string) => api.put(`/supplier-settlements/${id}/reverse`, { reason }),
  getAgeing: (params?: Record<string, unknown>) => api.get('/supplier-settlements/ageing', { params }),
};

/* ================= Inpatient (Phase 16): Wards, Beds, Admissions, Transfers, Clinical, Discharge, Analytics ================= */

export const medicationApi = {
  list: (params?: Record<string, string | number | undefined>) => api.get('/medications', { params }),
  get: (id: string) => api.get(`/medications/${id}`),
  create: (data: Record<string, unknown>) => api.post('/medications', data),
  update: (id: string, data: Record<string, unknown>) => api.put(`/medications/${id}`, data),
  archive: (id: string) => api.patch(`/medications/${id}/archive`),
};

/* ================= Pharmacy operations (queue, dispensing, history) ================= */

export const pharmacyApi = {
  queue: (params?: Record<string, string | number | undefined>) =>
    api.get('/pharmacy/queue', { params }),
  dispensing: (params?: Record<string, string | number | undefined>) =>
    api.get('/pharmacy/dispensing', { params }),
  getDispensing: (id: string) => api.get(`/pharmacy/dispensing/${id}`),
  dispense: (
    prescriptionId: string,
    data: { lines: { itemId: string; quantity: number }[]; idempotencyKey?: string; notes?: string }
  ) => api.post(`/pharmacy/prescriptions/${prescriptionId}/dispense`, data),
  cancelDispensing: (id: string, reason?: string) =>
    api.post(`/pharmacy/dispensing/${id}/cancel`, { reason }),
};

export const inpatientApi = {
  /* wards */
  wards: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/wards', { params }),
  ward: (id: string) => api.get(`/inpatient/wards/${id}`),
  createWard: (data: Record<string, unknown>) => api.post('/inpatient/wards', data),
  updateWard: (id: string, data: Record<string, unknown>) => api.put(`/inpatient/wards/${id}`, data),
  setWardActive: (id: string, active: boolean) => api.patch(`/inpatient/wards/${id}/active`, { active }),

  /* rooms */
  rooms: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/rooms', { params }),
  createRoom: (data: Record<string, unknown>) => api.post('/inpatient/rooms', data),
  updateRoom: (id: string, data: Record<string, unknown>) => api.put(`/inpatient/rooms/${id}`, data),
  setRoomStatus: (id: string, status: string) => api.patch(`/inpatient/rooms/${id}/status`, { status }),

  /* beds */
  beds: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/beds', { params }),
  availability: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/beds/availability', { params }),
  createBed: (data: Record<string, unknown>) => api.post('/inpatient/beds', data),
  updateBed: (id: string, data: Record<string, unknown>) => api.put(`/inpatient/beds/${id}`, data),
  setBedStatus: (id: string, status: string, maintenanceReason?: string) =>
    api.patch(`/inpatient/beds/${id}/status`, { status, maintenanceReason }),

  /* admission requests */
  requests: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/requests', { params }),
  request: (id: string) => api.get(`/inpatient/requests/${id}`),
  createRequest: (data: Record<string, unknown>) => api.post('/inpatient/requests', data),
  approveRequest: (id: string) => api.patch(`/inpatient/requests/${id}/approve`),
  rejectRequest: (id: string, reason: string) => api.patch(`/inpatient/requests/${id}/reject`, { reason }),
  cancelRequest: (id: string) => api.patch(`/inpatient/requests/${id}/cancel`),

  /* staff picker for the admission screens (name + role only) */
  staff: () => api.get('/inpatient/staff'),

  /* admissions */
  admissions: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/admissions', { params }),
  admission: (id: string) => api.get(`/inpatient/admissions/${id}`),
  admit: (data: Record<string, unknown>) => api.post('/inpatient/admissions', data),
  cancelAdmission: (id: string, reason: string) => api.patch(`/inpatient/admissions/${id}/cancel`, { reason }),
  setAdmissionOnLeave: (id: string) => api.patch(`/inpatient/admissions/${id}/on-leave`),
  returnAdmission: (id: string) => api.patch(`/inpatient/admissions/${id}/return`),
  assignAttendingDoctor: (id: string, doctorId: string) => api.patch(`/inpatient/admissions/${id}/attending-doctor`, { doctorId }),
  addConsultingDoctor: (id: string, doctorId: string) => api.patch(`/inpatient/admissions/${id}/consulting-doctor`, { doctorId }),
  assignNurse: (id: string, data: { employeeId: string; role?: string; shift?: string }) =>
    api.patch(`/inpatient/admissions/${id}/nurse`, data),

  /* transfers */
  transfers: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/transfers', { params }),
  requestTransfer: (data: { admission: string; toBed: string; reason: string }) => api.post('/inpatient/transfers', data),
  approveTransfer: (id: string) => api.patch(`/inpatient/transfers/${id}/approve`),
  completeTransfer: (id: string) => api.patch(`/inpatient/transfers/${id}/complete`),
  cancelTransfer: (id: string, reason: string) => api.patch(`/inpatient/transfers/${id}/cancel`, { reason }),

  /* encounters */
  encounters: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/encounters', { params }),
  createEncounter: (data: Record<string, unknown>) => api.post('/inpatient/encounters', data),
  updateEncounter: (id: string, data: Record<string, unknown>) => api.put(`/inpatient/encounters/${id}`, data),
  finalizeEncounter: (id: string) => api.patch(`/inpatient/encounters/${id}/finalize`),

  /* progress notes */
  progressNotes: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/progress-notes', { params }),
  createProgressNote: (data: Record<string, unknown>) => api.post('/inpatient/progress-notes', data),
  updateProgressNote: (id: string, data: Record<string, unknown>) => api.put(`/inpatient/progress-notes/${id}`, data),
  finalizeProgressNote: (id: string) => api.patch(`/inpatient/progress-notes/${id}/finalize`),
  amendProgressNote: (id: string, note: string) => api.patch(`/inpatient/progress-notes/${id}/amend`, { note }),

  /* vitals */
  vitals: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/vitals', { params }),
  latestVitals: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/vitals/latest', { params }),
  recordVital: (data: Record<string, unknown>) => api.post('/inpatient/vitals', data),

  /* medication administration */
  medAdministrations: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/medications', { params }),
  scheduleMedication: (data: Record<string, unknown>) => api.post('/inpatient/medications', data),
  administerMedication: (id: string) => api.patch(`/inpatient/medications/${id}/administer`),
  updateMedicationStatus: (id: string, status: string) => api.patch(`/inpatient/medications/${id}/status`, { status }),

  /* discharge */
  dischargePlan: (admissionId: string) => api.get(`/inpatient/discharge-plan/${admissionId}`),
  upsertDischargePlan: (admissionId: string, data: Record<string, unknown>) => api.put(`/inpatient/discharge-plan/${admissionId}`, data),
  dischargeSummary: (admissionId: string) => api.get(`/inpatient/discharge-summary/${admissionId}`),
  createDischargeSummary: (data: Record<string, unknown>) => api.post('/inpatient/discharge-summaries', data),
  updateDischargeSummary: (id: string, data: Record<string, unknown>) => api.put(`/inpatient/discharge-summaries/${id}`, data),
  signDischargeSummary: (id: string) => api.patch(`/inpatient/discharge-summaries/${id}/sign`),
  amendDischargeSummary: (id: string, note: string) => api.patch(`/inpatient/discharge-summaries/${id}/amend`, { note }),
  processDischarge: (id: string, data: { disposition?: string; notes?: string }) => api.post(`/inpatient/admissions/${id}/discharge`, data),

  /* analytics */
  dashboard: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/analytics/dashboard', { params }),
  occupancy: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/analytics/occupancy', { params }),
  admissionTrend: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/analytics/admissions', { params }),
  dischargeTrend: (params?: Record<string, string | number | undefined>) => api.get('/inpatient/analytics/discharges', { params }),
};

export default api;
