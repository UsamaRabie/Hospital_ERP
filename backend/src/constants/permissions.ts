export const PERMISSIONS = {
  APPOINTMENTS_VIEW: 'appointments.view',
  APPOINTMENTS_CREATE: 'appointments.create',
  APPOINTMENTS_UPDATE: 'appointments.update',
  APPOINTMENTS_APPROVE: 'appointments.approve',
  APPOINTMENTS_REJECT: 'appointments.reject',
  APPOINTMENTS_CANCEL: 'appointments.cancel',
  APPOINTMENTS_RESCHEDULE: 'appointments.reschedule',
  APPOINTMENTS_CHECKIN: 'appointments.checkin',
  APPOINTMENTS_NOSHOW: 'appointments.noshow',

  PATIENTS_VIEW: 'patients.view',
  PATIENTS_SEARCH: 'patients.search',
  PATIENTS_CREATE: 'patients.create',
  PATIENTS_UPDATE: 'patients.update',

  MEDICAL_RECORDS_VIEW: 'medical_records.view',
  MEDICAL_RECORDS_CREATE: 'medical_records.create',
  MEDICAL_RECORDS_UPDATE: 'medical_records.update',

  PRESCRIPTIONS_VIEW: 'prescriptions.view',
  PRESCRIPTIONS_CREATE: 'prescriptions.create',

  /* Pharmacy domain — Medication catalog (master data, no stock) */
  MEDICATIONS_VIEW: 'medications.view',
  MEDICATIONS_CREATE: 'medications.create',
  MEDICATIONS_UPDATE: 'medications.update',
  MEDICATIONS_ARCHIVE: 'medications.archive',

  /* Pharmacy operations — queue + dispensing */
  PHARMACY_VIEW: 'pharmacy.view',
  PHARMACY_DISPENSE: 'pharmacy.dispense',
  PHARMACY_CANCEL_DISPENSE: 'pharmacy.cancel_dispense',

  DOCTORS_VIEW: 'doctors.view',
  DOCTORS_CREATE: 'doctors.create',
  DOCTORS_UPDATE: 'doctors.update',
  DOCTORS_DEACTIVATE: 'doctors.deactivate',
  DOCTORS_SCHEDULE_MANAGE: 'doctors.schedule.manage',
  DOCTORS_LEAVE_MANAGE: 'doctors.leave.manage',

  EMPLOYEES_VIEW: 'employees.view',
  EMPLOYEES_CREATE: 'employees.create',
  EMPLOYEES_UPDATE: 'employees.update',

  SALARIES_VIEW: 'salaries.view',
  SALARIES_MANAGE: 'salaries.manage',

  FINANCE_VIEW: 'finance.view',
  FINANCE_MANAGE: 'finance.manage',
  FINANCE_REPORTS: 'finance.reports',
  EXPENSES_VIEW: 'expenses.view',
  EXPENSES_CREATE: 'expenses.create',
  EXPENSES_MANAGE: 'expenses.manage',
  EXPENSES_DELETE: 'expenses.delete',
  QUEUE_VIEW: 'queue.view',
  VISITS_VIEW: 'visits.view',

  HOSPITAL_SETTINGS_MANAGE: 'hospital.settings.manage',
  DEPARTMENTS_MANAGE: 'departments.manage',
  SPECIALTIES_MANAGE: 'specialties.manage',
  BRANCHES_MANAGE: 'branches.manage',

  /* Billing domain — Service Catalog, Invoices, internal Payments */
  SERVICES_VIEW: 'services.view',
  SERVICES_MANAGE: 'services.manage',
  INVOICES_VIEW: 'invoices.view',
  INVOICES_CREATE: 'invoices.create',
  INVOICES_ISSUE: 'invoices.issue',
  INVOICES_CANCEL: 'invoices.cancel',
  /* Applying a discount above DISCOUNT_CAP_PERCENT needs this permission, so a
     receptionist can no longer zero a bill on their own. */
  INVOICES_DISCOUNT_OVERRIDE: 'invoices.discount_override',
  PAYMENTS_VIEW: 'payments.view',
  PAYMENTS_RECORD: 'payments.record',
  /* Controlled reversal of a recorded collection — accounting correction only */
  PAYMENTS_REVERSE: 'payments.reverse',

  /* Diagnostics domain — Laboratory & Radiology orders/results.
     Clinical roles never receive prices through these endpoints; billing
     stays on the invoice domain permissions. */
  DIAGNOSTICS_VIEW: 'diagnostics.view',
  DIAGNOSTICS_CREATE: 'diagnostics.create',
  DIAGNOSTICS_ACCEPT: 'diagnostics.accept',
  DIAGNOSTICS_PERFORM: 'diagnostics.perform',
  DIAGNOSTICS_RESULT: 'diagnostics.result',
  DIAGNOSTICS_REVIEW: 'diagnostics.review',
  DIAGNOSTICS_CANCEL: 'diagnostics.cancel',
  DIAGNOSTICS_AMEND: 'diagnostics.amend',

  AUDIT_VIEW: 'audit.view',
  USERS_MANAGE: 'users.manage',

  /* HR / workforce domain — Phase 8. Permission-based access only; no role-name
     checks inside services. Salary/payroll figures NEVER travel to actors
     lacking the dedicated financial permissions below. */
  HR_EMPLOYEES_VIEW: 'hr.employees.view',
  HR_EMPLOYEES_CREATE: 'hr.employees.create',
  HR_EMPLOYEES_UPDATE: 'hr.employees.update',
  HR_EMPLOYEES_STATUS: 'hr.employees.status',
  HR_POSITIONS_MANAGE: 'hr.positions.manage',
  HR_CONTRACTS_VIEW: 'hr.contracts.view',
  HR_CONTRACTS_MANAGE: 'hr.contracts.manage',
  HR_SCHEDULES_VIEW: 'hr.schedules.view',
  HR_SCHEDULES_MANAGE: 'hr.schedules.manage',
  HR_ATTENDANCE_VIEW: 'hr.attendance.view',
  HR_ATTENDANCE_CREATE: 'hr.attendance.create',
  HR_ATTENDANCE_CORRECT: 'hr.attendance.correct',
  HR_ATTENDANCE_APPROVE: 'hr.attendance.approve',
  HR_LEAVE_VIEW: 'hr.leave.view',
  HR_LEAVE_REQUEST: 'hr.leave.request',
  HR_LEAVE_APPROVE: 'hr.leave.approve',
  HR_PAYROLL_VIEW: 'hr.payroll.view',
  HR_PAYROLL_CALCULATE: 'hr.payroll.calculate',
  HR_PAYROLL_APPROVE: 'hr.payroll.approve',
  HR_PAYROLL_PAY: 'hr.payroll.pay',
  HR_REPORTS_VIEW: 'hr.reports.view',
  /* Phase 15 — Advanced HR, Attendance, Payroll & Workforce */
  HR_OVERTIME_VIEW: 'hr.overtime.view',
  HR_OVERTIME_REQUEST: 'hr.overtime.request',
  HR_OVERTIME_APPROVE: 'hr.overtime.approve',
  HR_ADVANCES_VIEW: 'hr.advances.view',
  HR_ADVANCES_REQUEST: 'hr.advances.request',
  HR_ADVANCES_APPROVE: 'hr.advances.approve',
  HR_PAYROLL_SETTINGS_VIEW: 'hr.payroll.settings.view',
  HR_PAYROLL_SETTINGS_MANAGE: 'hr.payroll.settings.manage',
  HR_PAYROLL_ADJUST: 'hr.payroll.adjust',
  HR_PAYROLL_POST: 'hr.payroll.post',
  HR_CONTRACTS_AMEND: 'hr.contracts.amend',
  HR_ANALYTICS_VIEW: 'hr.analytics.view',
  HR_ADVANCES_SETTLE: 'hr.advances.settle',

  /* Phase 16 — Inpatient / Hospitalization */
  INPATIENT_VIEW: 'inpatient.view',
  INPATIENT_ADMISSION_REQUEST: 'inpatient.admission.request',
  INPATIENT_ADMISSION_APPROVE: 'inpatient.admission.approve',
  INPATIENT_BED_VIEW: 'inpatient.bed.view',
  INPATIENT_BED_MANAGE: 'inpatient.bed.manage',
  INPATIENT_TRANSFER_REQUEST: 'inpatient.transfer.request',
  INPATIENT_TRANSFER_APPROVE: 'inpatient.transfer.approve',
  INPATIENT_DOCTOR_ASSIGN: 'inpatient.doctor.assign',
  INPATIENT_NURSE_ASSIGN: 'inpatient.nurse.assign',
  INPATIENT_CLINICAL_VIEW: 'inpatient.clinical.view',
  INPATIENT_CLINICAL_WRITE: 'inpatient.clinical.write',
  INPATIENT_VITALS_WRITE: 'inpatient.vitals.write',
  INPATIENT_MEDICATION_ADMIN: 'inpatient.medication.admin',
  INPATIENT_DISCHARGE: 'inpatient.discharge',
  INPATIENT_DISCHARGE_SUMMARY: 'inpatient.discharge.summary',
  INPATIENT_BILLING_VIEW: 'inpatient.billing.view',
  INPATIENT_ANALYTICS_VIEW: 'inpatient.analytics.view',

  /* Phase 9 — Inventory, Procurement & Stock Control */
  INVENTORY_VIEW: 'inventory.view',
  INVENTORY_CREATE: 'inventory.create',
  INVENTORY_ADJUST: 'inventory.adjust',
  INVENTORY_TRANSFER: 'inventory.transfer',
  INVENTORY_RECEIVE: 'inventory.receive',
  INVENTORY_MANAGE_ITEMS: 'inventory.manage_items',
  INVENTORY_MANAGE_WAREHOUSES: 'inventory.manage_warehouses',
  PROCUREMENT_VIEW: 'procurement.view',
  PROCUREMENT_CREATE_REQUEST: 'procurement.create_request',
  PROCUREMENT_APPROVE_REQUEST: 'procurement.approve_request',
  PROCUREMENT_CREATE_PO: 'procurement.create_po',
  PROCUREMENT_APPROVE_PO: 'procurement.approve_po',
  PROCUREMENT_RECEIVE: 'procurement.receive',
  PROCUREMENT_CANCEL: 'procurement.cancel',
  SUPPLIER_VIEW: 'supplier.view',
  SUPPLIER_MANAGE: 'supplier.manage',
  /* Phase 14 — Procurement expansion */
  PROCUREMENT_SUBMIT_REQUEST: 'procurement.submit_request',
  PROCUREMENT_REJECT_REQUEST: 'procurement.reject_request',
  PROCUREMENT_MANAGE_RFQ: 'procurement.manage_rfq',
  PROCUREMENT_ISSUE_RFQ: 'procurement.issue_rfq',
  PROCUREMENT_VIEW_QUOTATIONS: 'procurement.view_quotations',
  PROCUREMENT_CREATE_QUOTATION: 'procurement.create_quotation',
  PROCUREMENT_SELECT_QUOTATION: 'procurement.select_quotation',
  PROCUREMENT_REJECT_QUOTATION: 'procurement.reject_quotation',
  PROCUREMENT_SUBMIT_PO: 'procurement.submit_po',
  PROCUREMENT_SEND_PO: 'procurement.send_po',
  PROCUREMENT_CLOSE_PO: 'procurement.close_po',
  PROCUREMENT_CREATE_RETURN: 'procurement.create_return',
  PROCUREMENT_APPROVE_RETURN: 'procurement.approve_return',
  PROCUREMENT_PROCESS_RETURN: 'procurement.process_return',
  PROCUREMENT_CANCEL_RETURN: 'procurement.cancel_return',
  PROCUREMENT_VIEW_SUPPLIER_INVOICES: 'procurement.view_supplier_invoices',
  PROCUREMENT_CREATE_SUPPLIER_INVOICE: 'procurement.create_supplier_invoice',
  PROCUREMENT_MATCH_INVOICE: 'procurement.match_invoice',
  PROCUREMENT_APPROVE_INVOICE: 'procurement.approve_invoice',
  PROCUREMENT_POST_INVOICE: 'procurement.post_invoice',
  PROCUREMENT_CANCEL_INVOICE: 'procurement.cancel_invoice',
  PROCUREMENT_MANAGE_BUDGET: 'procurement.manage_budget',
  PROCUREMENT_VIEW_BUDGET: 'procurement.view_budget',
  PROCUREMENT_APPROVE_BUDGET: 'procurement.approve_budget',
  PROCUREMENT_EVALUATE_SUPPLIER: 'procurement.evaluate_supplier',
  PROCUREMENT_VIEW_SUPPLIER_PERFORMANCE: 'procurement.view_supplier_performance',
  PROCUREMENT_VIEW_ANALYTICS: 'procurement.view_analytics',
  PROCUREMENT_EXPORT: 'procurement.export',
  PROCUREMENT_OVERRIDE_BUDGET: 'procurement.override_budget',
  PROCUREMENT_OVERRIDE_VARIANCE: 'procurement.override_variance',
  FINANCE_PURCHASE_VIEW: 'finance.purchases.view',
  PHARMACY_STOCK_VIEW: 'pharmacy.stock.view',

  /* Phase 10 — Insurance & Claims */
  INSURANCE_VIEW: 'insurance.view',
  INSURANCE_MANAGE_COMPANIES: 'insurance.manage_companies',
  INSURANCE_MANAGE_PLANS: 'insurance.manage_plans',
  INSURANCE_MANAGE_POLICIES: 'insurance.manage_policies',
  INSURANCE_VERIFY_ELIGIBILITY: 'insurance.verify_eligibility',
  INSURANCE_CREATE_CLAIM: 'insurance.create_claim',
  INSURANCE_SUBMIT_CLAIM: 'insurance.submit_claim',
  INSURANCE_DECIDE_CLAIM: 'insurance.decide_claim',
  INSURANCE_CANCEL_CLAIM: 'insurance.cancel_claim',
  INSURANCE_VIEW_FINANCIALS: 'insurance.view_financials',

  /* Phase 11 — Accounting & GL */
  ACCOUNTING_VIEW: 'accounting.view',
  ACCOUNTING_MANAGE_ACCOUNTS: 'accounting.manage_accounts',
  ACCOUNTING_CREATE_JOURNAL: 'accounting.create_journal',
  ACCOUNTING_POST_JOURNAL: 'accounting.post_journal',
  ACCOUNTING_REVERSE_JOURNAL: 'accounting.reverse_journal',
  ACCOUNTING_CLOSE_PERIOD: 'accounting.close_period',
  ACCOUNTING_VIEW_GL: 'accounting.view_gl',
  ACCOUNTING_VIEW_TRIAL_BALANCE: 'accounting.view_trial_balance',
  ACCOUNTING_VIEW_PNL: 'accounting.view_pnl',
  ACCOUNTING_VIEW_BALANCE_SHEET: 'accounting.view_balance_sheet',
  ACCOUNTING_VIEW_AR: 'accounting.view_ar',
  ACCOUNTING_VIEW_AP: 'accounting.view_ap',
  /* Phase 12 — Treasury & Cash Management */
  TREASURY_VIEW: 'treasury.view',
  TREASURY_MANAGE_DRAWERS: 'treasury.manage_drawers',
  TREASURY_OPEN_SESSION: 'treasury.open_session',
  TREASURY_CLOSE_SESSION: 'treasury.close_session',
  TREASURY_RECONCILE: 'treasury.reconcile',
  TREASURY_RECORD_MOVEMENT: 'treasury.record_movement',
  TREASURY_CREATE_DEPOSIT: 'treasury.create_deposit',
  TREASURY_CONFIRM_DEPOSIT: 'treasury.confirm_deposit',
  TREASURY_MANAGE_ACCOUNTS: 'treasury.manage_accounts',
  TREASURY_CREATE_TRANSFER: 'treasury.create_transfer',
  TREASURY_APPROVE_TRANSFER: 'treasury.approve_transfer',
  TREASURY_COMPLETE_TRANSFER: 'treasury.complete_transfer',
  TREASURY_VIEW_REPORTS: 'treasury.view_reports',
  TREASURY_DAILY_CLOSE: 'treasury.daily_close',
  TREASURY_VIEW_AGEING: 'treasury.view_ageing',
  EXPENSES_VIEW_TREASURY: 'expenses.view_treasury',
  EXPENSES_SUBMIT: 'expenses.submit',
  EXPENSES_APPROVE: 'expenses.approve',
  EXPENSES_REJECT: 'expenses.reject',
  EXPENSES_PAY: 'expenses.pay',
  EXPENSES_REVERSE_TREASURY: 'expenses.reverse_treasury',
  EXPENSES_VIEW_DASHBOARD: 'expenses.view_dashboard',
  SETTLEMENTS_VIEW: 'settlements.view',
  SETTLEMENTS_CREATE: 'settlements.create',
  SETTLEMENTS_APPROVE: 'settlements.approve',
  SETTLEMENTS_PAY: 'settlements.pay',
  SETTLEMENTS_CANCEL: 'settlements.cancel',
  SETTLEMENTS_REVERSE: 'settlements.reverse',
  SETTLEMENTS_VIEW_AGING: 'settlements.view_aging',

  /* Phase 13 — Analytics & Reporting */
  ANALYTICS_VIEW: 'analytics.view',
  ANALYTICS_VIEW_EXECUTIVE: 'analytics.view_executive',
  ANALYTICS_VIEW_CLINICAL: 'analytics.view_clinical',
  ANALYTICS_VIEW_FINANCIAL: 'analytics.view_financial',
  ANALYTICS_VIEW_INSURANCE: 'analytics.view_insurance',
  ANALYTICS_VIEW_TREASURY: 'analytics.view_treasury',
  ANALYTICS_VIEW_INVENTORY: 'analytics.view_inventory',
  ANALYTICS_VIEW_OPERATIONS: 'analytics.view_operations',
  ANALYTICS_VIEW_DOCTORS: 'analytics.view_doctors',
  ANALYTICS_VIEW_BRANCHES: 'analytics.view_branches',
  ANALYTICS_EXPORT: 'analytics.export',

  /* Phase 17 — capability gaps found in the permission audit.
     APPOINTMENTS_CONSULT: doctor starts/completes a consultation on their own
     appointment. PRESCRIPTIONS_CANCEL: the prescriber withdraws an issued
     prescription. HOSPITAL_STRUCTURE_VIEW: read-only departments/specialties/
     branches for staff screens (the public /hospital/public/* routes stay open). */
  APPOINTMENTS_CONSULT: 'appointments.consult',
  PRESCRIPTIONS_CANCEL: 'prescriptions.cancel',
  HOSPITAL_STRUCTURE_VIEW: 'hospital.structure.view',

  /* Phase 17 — Patient portal. Self-scoped capabilities only: every one of
     these resolves the caller's own Patient document inside the controller.
     Patients must NEVER receive a staff permission such as patients.view or
     invoices.view, because those guard endpoints that return every patient's
     data. */
  PORTAL_APPOINTMENTS: 'portal.appointments',
  PORTAL_RECORDS: 'portal.records',
  PORTAL_PRESCRIPTIONS: 'portal.prescriptions',
  PORTAL_RESULTS: 'portal.results',
  PORTAL_BILLING: 'portal.billing',
  PORTAL_INSURANCE: 'portal.insurance',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);

/* HR bundles — composed per role. Self-service roles (doctor, nurse,
   technicians, pharmacist, receptionist) may request leave and view their OWN
   attendance; the controller hard-scopes /me routes to the caller's linked
   employee so these grants never expose colleagues' data, let alone money. */
const hrSelfService: Permission[] = [
  PERMISSIONS.HR_LEAVE_REQUEST,
  PERMISSIONS.HR_OVERTIME_REQUEST,
  PERMISSIONS.HR_OVERTIME_VIEW,
  PERMISSIONS.HR_ADVANCES_REQUEST,
  PERMISSIONS.HR_ADVANCES_VIEW,
];

const hrFinance: Permission[] = [
  PERMISSIONS.HR_EMPLOYEES_VIEW,
  PERMISSIONS.HR_CONTRACTS_VIEW,
  PERMISSIONS.HR_ATTENDANCE_VIEW,
  PERMISSIONS.HR_LEAVE_VIEW,
  PERMISSIONS.HR_PAYROLL_VIEW,
  PERMISSIONS.HR_PAYROLL_CALCULATE,
  PERMISSIONS.HR_PAYROLL_APPROVE,
  PERMISSIONS.HR_PAYROLL_PAY,
  PERMISSIONS.HR_PAYROLL_POST,
  PERMISSIONS.HR_PAYROLL_ADJUST,
  PERMISSIONS.HR_PAYROLL_SETTINGS_VIEW,
  PERMISSIONS.HR_PAYROLL_SETTINGS_MANAGE,
  PERMISSIONS.HR_OVERTIME_VIEW,
  PERMISSIONS.HR_OVERTIME_APPROVE,
  PERMISSIONS.HR_ADVANCES_VIEW,
  PERMISSIONS.HR_ADVANCES_APPROVE,
  PERMISSIONS.HR_ADVANCES_SETTLE,
  PERMISSIONS.HR_CONTRACTS_AMEND,
  PERMISSIONS.HR_ANALYTICS_VIEW,
  PERMISSIONS.HR_REPORTS_VIEW,
];

const hrFull: Permission[] = [
  ...hrFinance,
  PERMISSIONS.HR_EMPLOYEES_CREATE,
  PERMISSIONS.HR_EMPLOYEES_UPDATE,
  PERMISSIONS.HR_EMPLOYEES_STATUS,
  PERMISSIONS.HR_POSITIONS_MANAGE,
  PERMISSIONS.HR_CONTRACTS_MANAGE,
  PERMISSIONS.HR_SCHEDULES_VIEW,
  PERMISSIONS.HR_SCHEDULES_MANAGE,
  PERMISSIONS.HR_ATTENDANCE_CREATE,
  PERMISSIONS.HR_ATTENDANCE_CORRECT,
  PERMISSIONS.HR_ATTENDANCE_APPROVE,
  PERMISSIONS.HR_LEAVE_REQUEST,
  PERMISSIONS.HR_LEAVE_APPROVE,
];

const hrFrontDesk: Permission[] = [
  PERMISSIONS.HR_EMPLOYEES_VIEW,
  PERMISSIONS.HR_SCHEDULES_VIEW,
  PERMISSIONS.HR_ATTENDANCE_VIEW,
  PERMISSIONS.HR_ATTENDANCE_CREATE,
];

/* Phase 16 — Inpatient permission composites.
   Nurses/doctors NEVER receive financial (INPATIENT_BILLING_VIEW) permissions:
   the service layer strips money fields via the actor unless the caller holds
   a dedicated financial permission (mirrors the HR canSeeMoney pattern). */
const inpatientViewOnly: Permission[] = [
  PERMISSIONS.INPATIENT_VIEW,
  PERMISSIONS.INPATIENT_BED_VIEW,
];
const inpatientClinical: Permission[] = [
  PERMISSIONS.INPATIENT_VIEW,
  PERMISSIONS.INPATIENT_BED_VIEW,
  PERMISSIONS.INPATIENT_CLINICAL_VIEW,
  PERMISSIONS.INPATIENT_CLINICAL_WRITE,
  PERMISSIONS.INPATIENT_DISCHARGE_SUMMARY,
];
const inpatientNurse: Permission[] = [
  PERMISSIONS.INPATIENT_VIEW,
  PERMISSIONS.INPATIENT_BED_VIEW,
  PERMISSIONS.INPATIENT_CLINICAL_VIEW,
  PERMISSIONS.INPATIENT_VITALS_WRITE,
  PERMISSIONS.INPATIENT_NURSE_ASSIGN,
  PERMISSIONS.INPATIENT_MEDICATION_ADMIN,
  PERMISSIONS.INPATIENT_ADMISSION_REQUEST,
  PERMISSIONS.INPATIENT_TRANSFER_REQUEST,
];
const inpatientFull: Permission[] = [
  PERMISSIONS.INPATIENT_VIEW,
  PERMISSIONS.INPATIENT_ADMISSION_REQUEST,
  PERMISSIONS.INPATIENT_ADMISSION_APPROVE,
  PERMISSIONS.INPATIENT_BED_VIEW,
  PERMISSIONS.INPATIENT_BED_MANAGE,
  PERMISSIONS.INPATIENT_TRANSFER_REQUEST,
  PERMISSIONS.INPATIENT_TRANSFER_APPROVE,
  PERMISSIONS.INPATIENT_DOCTOR_ASSIGN,
  PERMISSIONS.INPATIENT_NURSE_ASSIGN,
  PERMISSIONS.INPATIENT_CLINICAL_VIEW,
  PERMISSIONS.INPATIENT_CLINICAL_WRITE,
  PERMISSIONS.INPATIENT_VITALS_WRITE,
  PERMISSIONS.INPATIENT_MEDICATION_ADMIN,
  PERMISSIONS.INPATIENT_DISCHARGE,
  PERMISSIONS.INPATIENT_DISCHARGE_SUMMARY,
  PERMISSIONS.INPATIENT_BILLING_VIEW,
  PERMISSIONS.INPATIENT_ANALYTICS_VIEW,
];
const inpatientFinancial: Permission[] = [
  PERMISSIONS.INPATIENT_VIEW,
  PERMISSIONS.INPATIENT_BILLING_VIEW,
  PERMISSIONS.INPATIENT_ANALYTICS_VIEW,
];

const receptionistPermissions: Permission[] = [
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  PERMISSIONS.APPOINTMENTS_VIEW,
  PERMISSIONS.APPOINTMENTS_CREATE,
  PERMISSIONS.APPOINTMENTS_UPDATE,
  PERMISSIONS.APPOINTMENTS_APPROVE,
  PERMISSIONS.APPOINTMENTS_REJECT,
  PERMISSIONS.APPOINTMENTS_CANCEL,
  PERMISSIONS.APPOINTMENTS_RESCHEDULE,
  PERMISSIONS.APPOINTMENTS_CHECKIN,
  PERMISSIONS.APPOINTMENTS_NOSHOW,
  PERMISSIONS.PATIENTS_VIEW,
  PERMISSIONS.PATIENTS_SEARCH,
  PERMISSIONS.PATIENTS_CREATE,
  PERMISSIONS.PATIENTS_UPDATE,
  PERMISSIONS.DOCTORS_VIEW,
  PERMISSIONS.MEDICAL_RECORDS_VIEW,
  /* Reception sees clinical state (completed visit, performed service names)
     purely to drive billing — never to edit documentation */
  PERMISSIONS.VISITS_VIEW,
  PERMISSIONS.PRESCRIPTIONS_VIEW,
  /* Cashier duties: catalog lookup + invoice lifecycle + recording money received */
  PERMISSIONS.SERVICES_VIEW,
  PERMISSIONS.INVOICES_VIEW,
  PERMISSIONS.INVOICES_CREATE,
  PERMISSIONS.INVOICES_ISSUE,
  PERMISSIONS.PAYMENTS_VIEW,
  PERMISSIONS.PAYMENTS_RECORD,
  /* Front desk: operational roster visibility + attendance marking — never money */
  ...hrFrontDesk,
  /* Receptionists are staff too — they may request their own leave */
  ...hrSelfService,
  /* Phase 10: receptionist insurance access */
  PERMISSIONS.INSURANCE_VIEW,
  PERMISSIONS.INSURANCE_MANAGE_POLICIES,
  PERMISSIONS.INSURANCE_VERIFY_ELIGIBILITY,
  PERMISSIONS.INSURANCE_CREATE_CLAIM,
  /* Phase 12: cashier treasury duties */
  PERMISSIONS.TREASURY_VIEW,
  PERMISSIONS.TREASURY_OPEN_SESSION,
  PERMISSIONS.TREASURY_CLOSE_SESSION,
  PERMISSIONS.TREASURY_RECORD_MOVEMENT,
  PERMISSIONS.TREASURY_CREATE_DEPOSIT,
  /* Phase 13: Receptionist analytics */
  PERMISSIONS.ANALYTICS_VIEW,
  PERMISSIONS.ANALYTICS_VIEW_OPERATIONS,
  /* Phase 16: Reception creates admission requests + views bed availability — never clinical writing */
  ...inpatientViewOnly,
  PERMISSIONS.INPATIENT_ADMISSION_REQUEST,
  PERMISSIONS.INPATIENT_TRANSFER_REQUEST,
];

const doctorPermissions: Permission[] = [
  PERMISSIONS.APPOINTMENTS_VIEW,
  PERMISSIONS.PATIENTS_VIEW,
  PERMISSIONS.PATIENTS_SEARCH,
  PERMISSIONS.MEDICAL_RECORDS_VIEW,
  PERMISSIONS.MEDICAL_RECORDS_CREATE,
  PERMISSIONS.MEDICAL_RECORDS_UPDATE,
  PERMISSIONS.PRESCRIPTIONS_VIEW,
  PERMISSIONS.PRESCRIPTIONS_CREATE,
  /* Doctors need the medication catalog to prescribe — read-only, price-free DTOs */
  PERMISSIONS.MEDICATIONS_VIEW,
  PERMISSIONS.DOCTORS_VIEW,
  /* Diagnostics: order tests, review results — never prices, never editing technician output */
  PERMISSIONS.DIAGNOSTICS_VIEW,
  PERMISSIONS.DIAGNOSTICS_CREATE,
  PERMISSIONS.DIAGNOSTICS_REVIEW,
  /* Doctors: own attendance/leave self-service — NEVER salary/payroll */
  ...hrSelfService,
  /* Phase 13: Doctor analytics */
  PERMISSIONS.ANALYTICS_VIEW,
  PERMISSIONS.ANALYTICS_VIEW_CLINICAL,
  PERMISSIONS.ANALYTICS_VIEW_DOCTORS,
  /* Phase 16: Doctors manage assigned inpatients + clinical chart; never financial */
  ...inpatientClinical,
  PERMISSIONS.INPATIENT_DOCTOR_ASSIGN,
  PERMISSIONS.INPATIENT_DISCHARGE,
  PERMISSIONS.INPATIENT_TRANSFER_REQUEST,
  /* Phase 17: the doctor's own consultation queue was guarded by a permission
     no role held, so GET /visits/queue returned 403 for every doctor. */
  PERMISSIONS.QUEUE_VIEW,
  PERMISSIONS.APPOINTMENTS_CONSULT,
  PERMISSIONS.PRESCRIPTIONS_CANCEL,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
];

/* Laboratory / Radiology technicians: full departmental workflow on their own
   domain only (enforced again in the service layer), zero financial access. */
const labTechnicianPermissions: Permission[] = [
  PERMISSIONS.DIAGNOSTICS_VIEW,
  PERMISSIONS.DIAGNOSTICS_ACCEPT,
  PERMISSIONS.DIAGNOSTICS_PERFORM,
  PERMISSIONS.DIAGNOSTICS_RESULT,
  PERMISSIONS.DIAGNOSTICS_AMEND,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  ...hrSelfService,
];

const radiologyTechnicianPermissions: Permission[] = [
  PERMISSIONS.DIAGNOSTICS_VIEW,
  PERMISSIONS.DIAGNOSTICS_ACCEPT,
  PERMISSIONS.DIAGNOSTICS_PERFORM,
  PERMISSIONS.DIAGNOSTICS_RESULT,
  PERMISSIONS.DIAGNOSTICS_AMEND,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  ...hrSelfService,
];

const pharmacistPermissions: Permission[] = [
  /* Reads prescriptions solely to fulfil them — never writes clinical content */
  PERMISSIONS.PRESCRIPTIONS_VIEW,
  PERMISSIONS.PATIENTS_VIEW,
  PERMISSIONS.PATIENTS_SEARCH,
  PERMISSIONS.MEDICATIONS_VIEW,
  PERMISSIONS.PHARMACY_VIEW,
  PERMISSIONS.PHARMACY_DISPENSE,
  PERMISSIONS.PHARMACY_CANCEL_DISPENSE,
  /* Phase 9: stock visibility + receiving into pharmacy warehouse */
  PERMISSIONS.PHARMACY_STOCK_VIEW,
  PERMISSIONS.INVENTORY_RECEIVE,
  /* The pharmacy receiving screen (/admin/procurement/receipts) is open to the
     pharmacist, and it lists purchase orders and goods receipts to receive
     against; both endpoints are guarded by procurement.view. Read-only: the
     pharmacist still cannot create a PO, approve one, or receive without
     procurement.receive. */
  PERMISSIONS.PROCUREMENT_VIEW,
  /* Phase 17: the pharmacy stock and low-stock screens read /inventory/*
     endpoints guarded by inventory.view */
  PERMISSIONS.INVENTORY_VIEW,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  ...hrSelfService,
  /* Phase 13: Pharmacy analytics */
  PERMISSIONS.ANALYTICS_VIEW,
  PERMISSIONS.ANALYTICS_VIEW_INVENTORY,
  /* Phase 16: Pharmacist sees inpatient medication orders/charts (clinical view) + records/verifies
     administration — never financial and never non-medication clinical writing */
  ...inpatientViewOnly,
  PERMISSIONS.INPATIENT_CLINICAL_VIEW,
  PERMISSIONS.INPATIENT_MEDICATION_ADMIN,
];

const accountantPermissions: Permission[] = [
  PERMISSIONS.FINANCE_VIEW,
  PERMISSIONS.FINANCE_MANAGE,
  PERMISSIONS.FINANCE_REPORTS,
  PERMISSIONS.EXPENSES_VIEW,
  PERMISSIONS.EXPENSES_CREATE,
  PERMISSIONS.EXPENSES_MANAGE,
  PERMISSIONS.EXPENSES_DELETE,
  PERMISSIONS.SALARIES_VIEW,
  PERMISSIONS.SALARIES_MANAGE,
  PERMISSIONS.EMPLOYEES_VIEW,
  PERMISSIONS.DOCTORS_VIEW,
  PERMISSIONS.PATIENTS_VIEW,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  /* Accountants are employees too: own leave/overtime/advance self-service
     (hrFinance above already carries the *view* permissions) */
  PERMISSIONS.HR_LEAVE_REQUEST,
  PERMISSIONS.HR_OVERTIME_REQUEST,
  PERMISSIONS.HR_ADVANCES_REQUEST,
  /* Read-only visibility of the purchasing money trail */
  PERMISSIONS.PROCUREMENT_VIEW_QUOTATIONS,
  PERMISSIONS.PROCUREMENT_VIEW_BUDGET,
  PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_INVOICES,
  PERMISSIONS.PROCUREMENT_VIEW_ANALYTICS,
  /* Full financial oversight: invoice lifecycle + collections + corrections */
  PERMISSIONS.SERVICES_VIEW,
  PERMISSIONS.INVOICES_VIEW,
  PERMISSIONS.INVOICES_ISSUE,
  PERMISSIONS.INVOICES_CANCEL,
  PERMISSIONS.PAYMENTS_VIEW,
  PERMISSIONS.PAYMENTS_RECORD,
  PERMISSIONS.PAYMENTS_REVERSE,
  /* Phase 9: purchase accounting visibility */
  PERMISSIONS.FINANCE_PURCHASE_VIEW,
  PERMISSIONS.PROCUREMENT_VIEW,
  PERMISSIONS.SUPPLIER_VIEW,
  /* Accountant: payroll + financial data — no employee identity management */
  ...hrFinance,
  /* Phase 10: insurance financial oversight */
  PERMISSIONS.INSURANCE_VIEW,
  PERMISSIONS.INSURANCE_VIEW_FINANCIALS,
  /* Phase 11: full accounting access */
  PERMISSIONS.ACCOUNTING_VIEW,
  PERMISSIONS.ACCOUNTING_MANAGE_ACCOUNTS,
  PERMISSIONS.ACCOUNTING_CREATE_JOURNAL,
  PERMISSIONS.ACCOUNTING_POST_JOURNAL,
  PERMISSIONS.ACCOUNTING_REVERSE_JOURNAL,
  PERMISSIONS.ACCOUNTING_CLOSE_PERIOD,
  PERMISSIONS.ACCOUNTING_VIEW_GL,
  PERMISSIONS.ACCOUNTING_VIEW_TRIAL_BALANCE,
  PERMISSIONS.ACCOUNTING_VIEW_PNL,
  PERMISSIONS.ACCOUNTING_VIEW_BALANCE_SHEET,
  PERMISSIONS.ACCOUNTING_VIEW_AR,
  PERMISSIONS.ACCOUNTING_VIEW_AP,
  /* Phase 12: full treasury + expense + settlement access */
  PERMISSIONS.TREASURY_VIEW,
  PERMISSIONS.TREASURY_MANAGE_DRAWERS,
  PERMISSIONS.TREASURY_OPEN_SESSION,
  PERMISSIONS.TREASURY_CLOSE_SESSION,
  PERMISSIONS.TREASURY_RECONCILE,
  PERMISSIONS.TREASURY_RECORD_MOVEMENT,
  PERMISSIONS.TREASURY_CREATE_DEPOSIT,
  PERMISSIONS.TREASURY_CONFIRM_DEPOSIT,
  PERMISSIONS.TREASURY_MANAGE_ACCOUNTS,
  PERMISSIONS.TREASURY_CREATE_TRANSFER,
  PERMISSIONS.TREASURY_APPROVE_TRANSFER,
  PERMISSIONS.TREASURY_COMPLETE_TRANSFER,
  PERMISSIONS.TREASURY_VIEW_REPORTS,
  PERMISSIONS.TREASURY_DAILY_CLOSE,
  PERMISSIONS.TREASURY_VIEW_AGEING,
  PERMISSIONS.EXPENSES_VIEW_TREASURY,
  PERMISSIONS.EXPENSES_SUBMIT,
  PERMISSIONS.EXPENSES_APPROVE,
  PERMISSIONS.EXPENSES_REJECT,
  PERMISSIONS.EXPENSES_PAY,
  PERMISSIONS.EXPENSES_REVERSE_TREASURY,
  PERMISSIONS.EXPENSES_VIEW_DASHBOARD,
  PERMISSIONS.SETTLEMENTS_VIEW,
  PERMISSIONS.SETTLEMENTS_CREATE,
  PERMISSIONS.SETTLEMENTS_APPROVE,
  PERMISSIONS.SETTLEMENTS_PAY,
  PERMISSIONS.SETTLEMENTS_CANCEL,
  PERMISSIONS.SETTLEMENTS_REVERSE,
  PERMISSIONS.SETTLEMENTS_VIEW_AGING,
  /* Phase 13: Accountant analytics */
  PERMISSIONS.ANALYTICS_VIEW,
  PERMISSIONS.ANALYTICS_VIEW_EXECUTIVE,
  PERMISSIONS.ANALYTICS_VIEW_FINANCIAL,
  PERMISSIONS.ANALYTICS_VIEW_INSURANCE,
  PERMISSIONS.ANALYTICS_VIEW_TREASURY,
  PERMISSIONS.ANALYTICS_VIEW_OPERATIONS,
  /* Branch and doctor performance are revenue reports; the accountant's own
     analytics pages for them were already allowed, and the endpoints refused
     the role, so the pages rendered empty. Grant what the pages promise. */
  PERMISSIONS.ANALYTICS_VIEW_BRANCHES,
  PERMISSIONS.ANALYTICS_VIEW_DOCTORS,
  /* Inventory analytics is stock value and consumption - the same numbers the
     accountant already reads on the procurement dashboard - and the page was
     visible while the endpoint refused the role, so it rendered zeros. */
  PERMISSIONS.ANALYTICS_VIEW_INVENTORY,
  PERMISSIONS.ANALYTICS_EXPORT,
  /* Phase 16: Accountant sees inpatient financials + analytics — never clinical writing */
  ...inpatientFinancial,
];

const insuranceOfficerPerms: Permission[] = [
  PERMISSIONS.INSURANCE_VIEW, PERMISSIONS.INSURANCE_MANAGE_COMPANIES,
  PERMISSIONS.INSURANCE_MANAGE_PLANS, PERMISSIONS.INSURANCE_MANAGE_POLICIES,
  PERMISSIONS.INSURANCE_VERIFY_ELIGIBILITY, PERMISSIONS.INSURANCE_CREATE_CLAIM,
  PERMISSIONS.INSURANCE_SUBMIT_CLAIM, PERMISSIONS.INSURANCE_DECIDE_CLAIM,
  PERMISSIONS.INSURANCE_CANCEL_CLAIM,   PERMISSIONS.INSURANCE_VIEW_FINANCIALS,
  /* Phase 17: opening a patient file is required to work a claim */
  PERMISSIONS.PATIENTS_VIEW,
  PERMISSIONS.PATIENTS_SEARCH,
  /* A claim is built from the billable service catalog: the officer needs the
     service names and default prices to add claim lines. Read-only. */
  PERMISSIONS.SERVICES_VIEW,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  /* Phase 13: Insurance analytics */
  PERMISSIONS.ANALYTICS_VIEW,
  PERMISSIONS.ANALYTICS_VIEW_INSURANCE,
  PERMISSIONS.ANALYTICS_VIEW_OPERATIONS,
  /* Phase 16: Insurance officer verifies inpatient insurance/claim context — view only */
  ...inpatientViewOnly,
];

const hospitalAdminPermissions: Permission[] = [
  ...receptionistPermissions,
  ...doctorPermissions.filter((p) => p !== PERMISSIONS.PRESCRIPTIONS_CREATE && p !== PERMISSIONS.MEDICAL_RECORDS_UPDATE),
  /* Full diagnostics management */
  PERMISSIONS.DIAGNOSTICS_ACCEPT,
  PERMISSIONS.DIAGNOSTICS_PERFORM,
  PERMISSIONS.DIAGNOSTICS_RESULT,
  PERMISSIONS.DIAGNOSTICS_CANCEL,
  PERMISSIONS.DIAGNOSTICS_AMEND,
  PERMISSIONS.DOCTORS_CREATE,
  PERMISSIONS.DOCTORS_UPDATE,
  PERMISSIONS.DOCTORS_DEACTIVATE,
  PERMISSIONS.DOCTORS_SCHEDULE_MANAGE,
  PERMISSIONS.DOCTORS_LEAVE_MANAGE,
  PERMISSIONS.EMPLOYEES_CREATE,
  PERMISSIONS.EMPLOYEES_UPDATE,
  /* Admin manages staff — must be able to see the roster too */
  PERMISSIONS.EMPLOYEES_VIEW,
  PERMISSIONS.HOSPITAL_SETTINGS_MANAGE,
  PERMISSIONS.DEPARTMENTS_MANAGE,
  PERMISSIONS.SPECIALTIES_MANAGE,
  PERMISSIONS.BRANCHES_MANAGE,
  PERMISSIONS.USERS_MANAGE,
  /* Tenant owner inspects own deployment's audit trail */
  PERMISSIONS.AUDIT_VIEW,
  PERMISSIONS.FINANCE_VIEW,
  PERMISSIONS.FINANCE_REPORTS,
  PERMISSIONS.EXPENSES_VIEW,
  PERMISSIONS.EXPENSES_CREATE,
  PERMISSIONS.EXPENSES_MANAGE,
  PERMISSIONS.EXPENSES_DELETE,
  /* Hospital Admin is the highest operational role — full salary management */
  PERMISSIONS.SALARIES_VIEW,
  PERMISSIONS.SALARIES_MANAGE,
  /* Full HR/workforce ownership */
  ...hrFull,
  /* Billing: owns the catalog (incl. cancellation of invoices) */
  PERMISSIONS.SERVICES_MANAGE,
  PERMISSIONS.INVOICES_CANCEL,
  PERMISSIONS.INVOICES_DISCOUNT_OVERRIDE,
  PERMISSIONS.PAYMENTS_REVERSE,
  PERMISSIONS.VISITS_VIEW,
  /* Pharmacy oversight + medication catalog ownership */
  PERMISSIONS.MEDICATIONS_CREATE,
  PERMISSIONS.MEDICATIONS_UPDATE,
  PERMISSIONS.MEDICATIONS_ARCHIVE,
  PERMISSIONS.PHARMACY_VIEW,
  /* Phase 9: full inventory + procurement + supplier ownership */
  PERMISSIONS.INVENTORY_VIEW, PERMISSIONS.INVENTORY_CREATE, PERMISSIONS.INVENTORY_ADJUST,
  PERMISSIONS.INVENTORY_TRANSFER, PERMISSIONS.INVENTORY_RECEIVE,
  PERMISSIONS.INVENTORY_MANAGE_ITEMS, PERMISSIONS.INVENTORY_MANAGE_WAREHOUSES,
  PERMISSIONS.PROCUREMENT_VIEW, PERMISSIONS.PROCUREMENT_CREATE_REQUEST,
  PERMISSIONS.PROCUREMENT_APPROVE_REQUEST, PERMISSIONS.PROCUREMENT_CREATE_PO,
  PERMISSIONS.PROCUREMENT_APPROVE_PO, PERMISSIONS.PROCUREMENT_RECEIVE,
  PERMISSIONS.PROCUREMENT_CANCEL,
  PERMISSIONS.SUPPLIER_VIEW, PERMISSIONS.SUPPLIER_MANAGE,
  PERMISSIONS.FINANCE_PURCHASE_VIEW,
  PERMISSIONS.PHARMACY_STOCK_VIEW,
  /* Phase 10: full insurance ownership */
  ...insuranceOfficerPerms,
  /* Phase 11: full accounting access */
  PERMISSIONS.ACCOUNTING_VIEW,
  PERMISSIONS.ACCOUNTING_MANAGE_ACCOUNTS,
  PERMISSIONS.ACCOUNTING_CREATE_JOURNAL,
  PERMISSIONS.ACCOUNTING_POST_JOURNAL,
  PERMISSIONS.ACCOUNTING_REVERSE_JOURNAL,
  PERMISSIONS.ACCOUNTING_CLOSE_PERIOD,
  PERMISSIONS.ACCOUNTING_VIEW_GL,
  PERMISSIONS.ACCOUNTING_VIEW_TRIAL_BALANCE,
  PERMISSIONS.ACCOUNTING_VIEW_PNL,
  PERMISSIONS.ACCOUNTING_VIEW_BALANCE_SHEET,
  PERMISSIONS.ACCOUNTING_VIEW_AR,
  PERMISSIONS.ACCOUNTING_VIEW_AP,
  /* Phase 12: full treasury + expense + settlement ownership */
  PERMISSIONS.TREASURY_VIEW,
  PERMISSIONS.TREASURY_MANAGE_DRAWERS,
  PERMISSIONS.TREASURY_OPEN_SESSION,
  PERMISSIONS.TREASURY_CLOSE_SESSION,
  PERMISSIONS.TREASURY_RECONCILE,
  PERMISSIONS.TREASURY_RECORD_MOVEMENT,
  PERMISSIONS.TREASURY_CREATE_DEPOSIT,
  PERMISSIONS.TREASURY_CONFIRM_DEPOSIT,
  PERMISSIONS.TREASURY_MANAGE_ACCOUNTS,
  PERMISSIONS.TREASURY_CREATE_TRANSFER,
  PERMISSIONS.TREASURY_APPROVE_TRANSFER,
  PERMISSIONS.TREASURY_COMPLETE_TRANSFER,
  PERMISSIONS.TREASURY_VIEW_REPORTS,
  PERMISSIONS.TREASURY_DAILY_CLOSE,
  PERMISSIONS.TREASURY_VIEW_AGEING,
  PERMISSIONS.EXPENSES_VIEW_TREASURY,
  PERMISSIONS.EXPENSES_SUBMIT,
  PERMISSIONS.EXPENSES_APPROVE,
  PERMISSIONS.EXPENSES_REJECT,
  PERMISSIONS.EXPENSES_PAY,
  PERMISSIONS.EXPENSES_REVERSE_TREASURY,
  PERMISSIONS.EXPENSES_VIEW_DASHBOARD,
  PERMISSIONS.SETTLEMENTS_VIEW,
  PERMISSIONS.SETTLEMENTS_CREATE,
  PERMISSIONS.SETTLEMENTS_APPROVE,
  PERMISSIONS.SETTLEMENTS_PAY,
  PERMISSIONS.SETTLEMENTS_CANCEL,
  PERMISSIONS.SETTLEMENTS_REVERSE,
  PERMISSIONS.SETTLEMENTS_VIEW_AGING,
  /* Phase 14: Full procurement permissions */
  PERMISSIONS.PROCUREMENT_SUBMIT_REQUEST,
  PERMISSIONS.PROCUREMENT_REJECT_REQUEST,
  PERMISSIONS.PROCUREMENT_MANAGE_RFQ,
  PERMISSIONS.PROCUREMENT_ISSUE_RFQ,
  PERMISSIONS.PROCUREMENT_VIEW_QUOTATIONS,
  PERMISSIONS.PROCUREMENT_CREATE_QUOTATION,
  PERMISSIONS.PROCUREMENT_SELECT_QUOTATION,
  PERMISSIONS.PROCUREMENT_REJECT_QUOTATION,
  PERMISSIONS.PROCUREMENT_SUBMIT_PO,
  PERMISSIONS.PROCUREMENT_SEND_PO,
  PERMISSIONS.PROCUREMENT_CLOSE_PO,
  PERMISSIONS.PROCUREMENT_CREATE_RETURN,
  PERMISSIONS.PROCUREMENT_APPROVE_RETURN,
  PERMISSIONS.PROCUREMENT_PROCESS_RETURN,
  PERMISSIONS.PROCUREMENT_CANCEL_RETURN,
  PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_INVOICES,
  PERMISSIONS.PROCUREMENT_CREATE_SUPPLIER_INVOICE,
  PERMISSIONS.PROCUREMENT_MATCH_INVOICE,
  PERMISSIONS.PROCUREMENT_APPROVE_INVOICE,
  PERMISSIONS.PROCUREMENT_POST_INVOICE,
  PERMISSIONS.PROCUREMENT_CANCEL_INVOICE,
  PERMISSIONS.PROCUREMENT_MANAGE_BUDGET,
  PERMISSIONS.PROCUREMENT_VIEW_BUDGET,
  PERMISSIONS.PROCUREMENT_APPROVE_BUDGET,
  PERMISSIONS.PROCUREMENT_EVALUATE_SUPPLIER,
  PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_PERFORMANCE,
  PERMISSIONS.PROCUREMENT_VIEW_ANALYTICS,
  PERMISSIONS.PROCUREMENT_EXPORT,
  PERMISSIONS.PROCUREMENT_OVERRIDE_BUDGET,
  PERMISSIONS.PROCUREMENT_OVERRIDE_VARIANCE,
  /* Phase 13: All analytics permissions */
  PERMISSIONS.ANALYTICS_VIEW,
  PERMISSIONS.ANALYTICS_VIEW_EXECUTIVE,
  PERMISSIONS.ANALYTICS_VIEW_CLINICAL,
  PERMISSIONS.ANALYTICS_VIEW_FINANCIAL,
  PERMISSIONS.ANALYTICS_VIEW_INSURANCE,
  PERMISSIONS.ANALYTICS_VIEW_TREASURY,
  PERMISSIONS.ANALYTICS_VIEW_INVENTORY,
  PERMISSIONS.ANALYTICS_VIEW_OPERATIONS,
  PERMISSIONS.ANALYTICS_VIEW_DOCTORS,
  PERMISSIONS.ANALYTICS_VIEW_BRANCHES,
  PERMISSIONS.ANALYTICS_EXPORT,
  /* Phase 16: Hospital Admin owns the full inpatient workflow.
     Phase 17: appointments.consult and prescriptions.cancel arrive with the
     doctorPermissions spread above; the clinical write permissions stay
     filtered out on purpose. */
  ...inpatientFull,
];

/* Phase 9: Inventory / Procurement specialist roles */
const inventoryManagerPermissions: Permission[] = [
  PERMISSIONS.INVENTORY_VIEW, PERMISSIONS.INVENTORY_CREATE, PERMISSIONS.INVENTORY_ADJUST,
  PERMISSIONS.INVENTORY_TRANSFER, PERMISSIONS.INVENTORY_RECEIVE,
  PERMISSIONS.INVENTORY_MANAGE_ITEMS, PERMISSIONS.INVENTORY_MANAGE_WAREHOUSES,
  PERMISSIONS.SUPPLIER_VIEW,
  PERMISSIONS.PHARMACY_STOCK_VIEW,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  ...hrSelfService,
];

const procurementOfficerPermissions: Permission[] = [
  PERMISSIONS.PROCUREMENT_VIEW, PERMISSIONS.PROCUREMENT_CREATE_REQUEST,
  PERMISSIONS.PROCUREMENT_SUBMIT_REQUEST, PERMISSIONS.PROCUREMENT_APPROVE_REQUEST,
  PERMISSIONS.PROCUREMENT_REJECT_REQUEST,
  PERMISSIONS.PROCUREMENT_CREATE_PO, PERMISSIONS.PROCUREMENT_SUBMIT_PO,
  PERMISSIONS.PROCUREMENT_APPROVE_PO, PERMISSIONS.PROCUREMENT_SEND_PO,
  PERMISSIONS.PROCUREMENT_RECEIVE, PERMISSIONS.PROCUREMENT_CANCEL,
  PERMISSIONS.PROCUREMENT_CLOSE_PO,
  PERMISSIONS.PROCUREMENT_MANAGE_RFQ, PERMISSIONS.PROCUREMENT_ISSUE_RFQ,
  PERMISSIONS.PROCUREMENT_VIEW_QUOTATIONS, PERMISSIONS.PROCUREMENT_CREATE_QUOTATION,
  PERMISSIONS.PROCUREMENT_SELECT_QUOTATION, PERMISSIONS.PROCUREMENT_REJECT_QUOTATION,
  PERMISSIONS.PROCUREMENT_CREATE_RETURN, PERMISSIONS.PROCUREMENT_APPROVE_RETURN,
  PERMISSIONS.PROCUREMENT_PROCESS_RETURN, PERMISSIONS.PROCUREMENT_CANCEL_RETURN,
  PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_INVOICES, PERMISSIONS.PROCUREMENT_CREATE_SUPPLIER_INVOICE,
  PERMISSIONS.PROCUREMENT_MATCH_INVOICE, PERMISSIONS.PROCUREMENT_APPROVE_INVOICE,
  PERMISSIONS.PROCUREMENT_POST_INVOICE, PERMISSIONS.PROCUREMENT_CANCEL_INVOICE,
  PERMISSIONS.PROCUREMENT_VIEW_BUDGET, PERMISSIONS.PROCUREMENT_MANAGE_BUDGET,
  PERMISSIONS.PROCUREMENT_APPROVE_BUDGET,
  PERMISSIONS.PROCUREMENT_EVALUATE_SUPPLIER, PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_PERFORMANCE,
  PERMISSIONS.PROCUREMENT_VIEW_ANALYTICS, PERMISSIONS.PROCUREMENT_EXPORT,
  PERMISSIONS.SUPPLIER_VIEW, PERMISSIONS.SUPPLIER_MANAGE,
  PERMISSIONS.FINANCE_PURCHASE_VIEW,
  PERMISSIONS.INVENTORY_VIEW, PERMISSIONS.INVENTORY_RECEIVE,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  ...hrSelfService,
];

/* Phase 12: Cashier role — receives payment + cashier duties */
const cashierPermissions: Permission[] = [
  PERMISSIONS.APPOINTMENTS_VIEW,
  PERMISSIONS.PATIENTS_VIEW,
  PERMISSIONS.PATIENTS_SEARCH,
  PERMISSIONS.PRESCRIPTIONS_VIEW,
  PERMISSIONS.SERVICES_VIEW,
  PERMISSIONS.INVOICES_VIEW,
  PERMISSIONS.INVOICES_CREATE,
  PERMISSIONS.INVOICES_ISSUE,
  PERMISSIONS.PAYMENTS_VIEW,
  PERMISSIONS.PAYMENTS_RECORD,
  /* Cashier treasury duties */
  PERMISSIONS.TREASURY_VIEW,
  PERMISSIONS.TREASURY_OPEN_SESSION,
  PERMISSIONS.TREASURY_CLOSE_SESSION,
  PERMISSIONS.TREASURY_RECORD_MOVEMENT,
  PERMISSIONS.TREASURY_CREATE_DEPOSIT,
  PERMISSIONS.EXPENSES_VIEW_TREASURY,
  PERMISSIONS.EXPENSES_SUBMIT,
  PERMISSIONS.SETTLEMENTS_VIEW,
  /* Phase 17: the cashier's treasury dashboard reads /treasury/dashboard */
  PERMISSIONS.TREASURY_VIEW_REPORTS,
  PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
  ...hrSelfService,
  /* Phase 13: Cashier analytics */
  PERMISSIONS.ANALYTICS_VIEW,
  PERMISSIONS.ANALYTICS_VIEW_TREASURY,
];

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  hospital_admin: [...hospitalAdminPermissions],
  accountant: [...accountantPermissions],
  receptionist: [...receptionistPermissions],
  pharmacist: [...pharmacistPermissions],
  nurse: [
    PERMISSIONS.APPOINTMENTS_VIEW,
    PERMISSIONS.APPOINTMENTS_CHECKIN,
    PERMISSIONS.PATIENTS_VIEW,
    PERMISSIONS.PATIENTS_SEARCH,
    PERMISSIONS.DOCTORS_VIEW,
    PERMISSIONS.MEDICAL_RECORDS_VIEW,
    PERMISSIONS.VISITS_VIEW,
    /* Nurses see operational diagnostic status — never result editing */
    PERMISSIONS.DIAGNOSTICS_VIEW,
    /* Phase 16: Nurses own vitals, medication administration + nursing assignments; never financial */
    ...inpatientNurse,
    /* Phase 17: ward/bed operations are nursing work; approval, discharge
       signing and clinical notes stay with the doctor/admin. */
    PERMISSIONS.INPATIENT_BED_MANAGE,
    PERMISSIONS.HOSPITAL_STRUCTURE_VIEW,
    ...hrSelfService,
  ],
  doctor: [...doctorPermissions],
  lab_technician: [...labTechnicianPermissions],
  radiology_technician: [...radiologyTechnicianPermissions],
  insurance_officer: [...insuranceOfficerPerms, ...hrSelfService],
  inventory_manager: [...inventoryManagerPermissions],
  procurement_officer: [...procurementOfficerPermissions],
  cashier: [...cashierPermissions],
  patient: [
    PERMISSIONS.PORTAL_APPOINTMENTS,
    PERMISSIONS.PORTAL_RECORDS,
    PERMISSIONS.PORTAL_PRESCRIPTIONS,
    PERMISSIONS.PORTAL_RESULTS,
    PERMISSIONS.PORTAL_BILLING,
    PERMISSIONS.PORTAL_INSURANCE,
  ],
};

export function getPermissionsForRole(role: string): Permission[] {
  return ROLE_PERMISSIONS[role] || [];
}

export const ROLES = {
  HOSPITAL_ADMIN: 'hospital_admin',
  ACCOUNTANT: 'accountant',
  RECEPTIONIST: 'receptionist',
  NURSE: 'nurse',
  PHARMACIST: 'pharmacist',
  DOCTOR: 'doctor',
  LAB_TECHNICIAN: 'lab_technician',
  RADIOLOGY_TECHNICIAN: 'radiology_technician',
  PATIENT: 'patient',
  INSURANCE_OFFICER: 'insurance_officer',
  INVENTORY_MANAGER: 'inventory_manager',
  PROCUREMENT_OFFICER: 'procurement_officer',
  CASHIER: 'cashier',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ASSIGNABLE_ROLES: Role[] = [
  ROLES.RECEPTIONIST,
  ROLES.NURSE,
  ROLES.ACCOUNTANT,
  ROLES.PHARMACIST,
  ROLES.LAB_TECHNICIAN,
  ROLES.RADIOLOGY_TECHNICIAN,
  ROLES.INVENTORY_MANAGER,
  ROLES.PROCUREMENT_OFFICER,
  ROLES.INSURANCE_OFFICER,
  ROLES.CASHIER,
];
