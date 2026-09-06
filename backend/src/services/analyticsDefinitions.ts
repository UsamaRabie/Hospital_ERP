/**
 * Analytics KPI Definitions — Phase 13
 * =====================================
 * Each KPI explicitly documents:
 *   - Source collection(s)
 *   - Calculation logic
 *   - Edge cases / zero-division handling
 *
 * Analytics must NOT create a competing accounting engine.
 * Where accountingService provides a metric, analytics reuses it.
 */

export interface KpiDefinition {
  id: string;
  name: string;
  nameAr: string;
  source: string;
  calculation: string;
  divisionHandling: 'null' | 'zero' | '100';
}

export const KPI_DEFINITIONS: Record<string, KpiDefinition> = {
  /* ═══════════════════════════════════════════════════════════════
     EXECUTIVE KPIs
     ═══════════════════════════════════════════════════════════════ */

  totalPatients: {
    id: 'totalPatients',
    name: 'Total Patients',
    nameAr: 'إجمالي المرضى',
    source: 'patients',
    calculation: 'Patient.countDocuments({}). Distinct patient records regardless of activity status.',
    divisionHandling: 'zero',
  },

  newPatients: {
    id: 'newPatients',
    name: 'New Patients',
    nameAr: 'المرضى الجدد',
    source: 'patients',
    calculation: 'Patient.countDocuments({ createdAt: { $gte: periodStart, $lte: periodEnd } }). Patients whose record was created within the reporting period.',
    divisionHandling: 'zero',
  },

  totalAppointments: {
    id: 'totalAppointments',
    name: 'Total Appointments',
    nameAr: 'إجمالي المواعيد',
    source: 'appointments',
    calculation: 'Appointment.countDocuments({ date: { $gte: periodStart, $lte: periodEnd } }). All appointments scheduled in the period regardless of status.',
    divisionHandling: 'zero',
  },

  completedVisits: {
    id: 'completedVisits',
    name: 'Completed Visits',
    nameAr: 'الزيارات المكتملة',
    source: 'visits',
    calculation: 'Visit.countDocuments({ status: "completed", visitDate: { $gte: periodStart, $lte: periodEnd } }). Only visits that reached terminal "completed" status.',
    divisionHandling: 'zero',
  },

  cancelledAppointments: {
    id: 'cancelledAppointments',
    name: 'Cancelled Appointments',
    nameAr: 'المواعيد الملغاة',
    source: 'appointments',
    calculation: 'Appointment.countDocuments({ status: "cancelled", date: { $gte: periodStart, $lte: periodEnd } }).',
    divisionHandling: 'zero',
  },

  noShowAppointments: {
    id: 'noShowAppointments',
    name: 'No-Show Appointments',
    nameAr: 'المواعيد الغائبة',
    source: 'appointments',
    calculation: 'Appointment.countDocuments({ status: "no_show", date: { $gte: periodStart, $lte: periodEnd } }). Patients who did not attend their scheduled appointment.',
    divisionHandling: 'zero',
  },

  grossRevenue: {
    id: 'grossRevenue',
    name: 'Gross Revenue',
    nameAr: 'الإيراد الإجمالي',
    source: 'invoices',
    calculation: 'Invoice.aggregate([{ $match: { status: { $in: ["issued","partially_paid","paid"] }, createdAt: { $gte: periodStart, $lte: periodEnd } } }, { $group: { _id: null, total: { $sum: "$total" } } }]). Sum of invoice.total for all non-cancelled, non-draft invoices created in the period.',
    divisionHandling: 'zero',
  },

  collectedAmount: {
    id: 'collectedAmount',
    name: 'Collected Amount',
    nameAr: 'المبلغ المحصّل',
    source: 'payments',
    calculation: 'Payment.aggregate([{ $match: { status: "completed", receivedAt: { $gte: periodStart, $lte: periodEnd } } }, { $group: { _id: null, total: { $sum: "$amount" } } }]). Sum of confirmed payment amounts received in the period. Excludes reversed payments.',
    divisionHandling: 'zero',
  },

  outstandingReceivables: {
    id: 'outstandingReceivables',
    name: 'Outstanding Receivables',
    nameAr: 'المستحقات المدينة',
    source: 'invoices',
    calculation: 'Invoice.aggregate([{ $match: { status: { $in: ["issued","partially_paid"] }, balance: { $gt: 0 } } }, { $group: { _id: null, total: { $sum: "$balance" } } }]). Sum of remaining balance on all open invoices (issued or partially paid) regardless of date.',
    divisionHandling: 'zero',
  },

  insuranceReceivable: {
    id: 'insuranceReceivable',
    name: 'Insurance Receivable',
    nameAr: 'مستحقات التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([{ $match: { status: { $in: ["approved","partially_approved"] } } }, { $group: { _id: null, total: { $sum: "$totals.insurerResponsibility" } } }]). Sum of insurerResponsibility from all approved/partially-approved claims. Represents the amount owed by insurance companies.',
    divisionHandling: 'zero',
  },

  totalExpenses: {
    id: 'totalExpenses',
    name: 'Total Expenses',
    nameAr: 'إجمالي المصروفات',
    source: 'expenses',
    calculation: 'Expense.aggregate([{ $match: { status: { $in: ["approved","paid"] }, createdAt: { $gte: periodStart, $lte: periodEnd } } }, { $group: { _id: null, total: { $sum: "$totalAmount" } } }]). Sum of totalAmount for approved or paid expenses in the period. Includes both pending payment and already paid.',
    divisionHandling: 'zero',
  },

  netIncome: {
    id: 'netIncome',
    name: 'Net Income',
    nameAr: 'صافي الدخل',
    source: 'journalEntries (via accountingService.getProfitAndLoss)',
    calculation: 'accountingService.getProfitAndLoss({ dateFrom, dateTo }).netIncome. Revenue accounts (credit − debit) minus expense accounts (debit − credit) from posted journal entries. This is the authoritative P&L; analytics must not recompute.',
    divisionHandling: 'zero',
  },

  insuranceClaimsTotal: {
    id: 'insuranceClaimsTotal',
    name: 'Insurance Claims Total',
    nameAr: 'إجمالي مطالبات التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.countDocuments({ status: { $nin: ["draft","cancelled"] }, createdAt: { $gte: periodStart, $lte: periodEnd } }). Count of claims that entered the submission pipeline (ready, submitted, or decided) in the period.',
    divisionHandling: 'zero',
  },

  approvedClaims: {
    id: 'approvedClaims',
    name: 'Approved Claims',
    nameAr: 'المطالبات المعتمدة',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.countDocuments({ status: { $in: ["approved","partially_approved"] }, decidedAt: { $gte: periodStart, $lte: periodEnd } }). Claims that received an approval or partial-approval decision in the period.',
    divisionHandling: 'zero',
  },

  rejectedClaims: {
    id: 'rejectedClaims',
    name: 'Rejected Claims',
    nameAr: 'المطالبات المرفوضة',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.countDocuments({ status: "rejected", decidedAt: { $gte: periodStart, $lte: periodEnd } }). Claims that received a rejection decision in the period.',
    divisionHandling: 'zero',
  },

  pendingClaims: {
    id: 'pendingClaims',
    name: 'Pending Claims',
    nameAr: 'المطالبات المعلقة',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.countDocuments({ status: { $in: ["ready","submitted"] } }). Claims awaiting decision — currently in "ready" (awaiting submission) or "submitted" (awaiting insurer response). Point-in-time snapshot.',
    divisionHandling: 'zero',
  },

  inventoryValue: {
    id: 'inventoryValue',
    name: 'Inventory Value',
    nameAr: 'قيمة المخزون',
    source: 'stockBatches',
    calculation: 'StockBatch.aggregate([{ $match: { status: "active" } }, { $group: { _id: null, total: { $sum: { $multiply: ["$availableQuantity", "$unitCost"] } } } }]). Sum of (availableQuantity × unitCost) across all active batches with available stock.',
    divisionHandling: 'zero',
  },

  lowStockItems: {
    id: 'lowStockItems',
    name: 'Low Stock Items',
    nameAr: 'الأصناف منخفضة المخزون',
    source: 'stockBatches + inventoryItems',
    calculation: 'inventoryService.getLowStockItems(). Items where total available quantity (summed across active batches for a given item×warehouse) ≤ item.reorderLevel, and reorderLevel > 0. Returns a paginated list; the KPI value is the count of such item×warehouse combinations.',
    divisionHandling: 'zero',
  },

  /* ═══════════════════════════════════════════════════════════════
     FINANCIAL KPIs
     ═══════════════════════════════════════════════════════════════ */

  revenue: {
    id: 'revenue',
    name: 'Revenue (GL)',
    nameAr: 'الإيراد (دفتر الأستاذ العام)',
    source: 'journalEntries (via accountingService.getProfitAndLoss)',
    calculation: 'accountingService.getProfitAndLoss({ dateFrom, dateTo }).revenue.total. Sum of net credit balances on all revenue-type accounts (Account.type = "revenue") from posted journal entries. Credit-normal: totalCredit − totalDebit per account, summed across all revenue accounts.',
    divisionHandling: 'zero',
  },

  revenueByCategory: {
    id: 'revenueByCategory',
    name: 'Revenue by Category',
    nameAr: 'الإيراد حسب الفئة',
    source: 'invoices + services',
    calculation: 'Invoice.aggregate([ { $match: { status: { $in: ["issued","partially_paid","paid"] }, createdAt: { $gte: periodStart, $lte: periodEnd } } }, { $unwind: "$items" }, { $lookup: { from: "services", localField: "items.service", foreignField: "_id", as: "svc" } }, { $unwind: "$svc" }, { $group: { _id: "$svc.category", total: { $sum: "$items.total" }, count: { $sum: 1 } } } ]). Groups invoiced line totals by Service.category.',
    divisionHandling: 'zero',
  },

  expensesByCategory: {
    id: 'expensesByCategory',
    name: 'Expenses by Category',
    nameAr: 'المصروفات حسب الفئة',
    source: 'expenses',
    calculation: 'Expense.aggregate([ { $match: { status: { $in: ["approved","paid","reversed"] }, createdAt: { $gte: periodStart, $lte: periodEnd } } }, { $group: { _id: "$category", total: { $sum: "$totalAmount" }, count: { $sum: 1 } } }, { $sort: { total: -1 } } ]). Groups expense totalAmount by Expense.category (operational, salary, procurement, utilities, maintenance, marketing, insurance, tax, other).',
    divisionHandling: 'zero',
  },

  collections: {
    id: 'collections',
    name: 'Collections (Payment Total)',
    nameAr: 'التحصيلات',
    source: 'payments',
    calculation: 'Payment.aggregate([ { $match: { status: "completed", receivedAt: { $gte: periodStart, $lte: periodEnd } } }, { $group: { _id: "$method", total: { $sum: "$amount" }, count: { $sum: 1 } } } ]). Aggregates completed (non-reversed) payments grouped by method (cash, card, bank_transfer, other). Grand total is sum of all groups.',
    divisionHandling: 'zero',
  },

  accountsReceivable: {
    id: 'accountsReceivable',
    name: 'Accounts Receivable',
    nameAr: 'الحسابات المدينة',
    source: 'invoices',
    calculation: 'accountingService.getAccountsReceivable().totalOutstanding. Sum of Invoice.balance for all invoices with status in ["issued", "partially_paid"] where balance > 0. This is the patient-facing receivable. Insurance component (approved but unpaid claims) is added separately.',
    divisionHandling: 'zero',
  },

  accountsPayable: {
    id: 'accountsPayable',
    name: 'Accounts Payable',
    nameAr: 'الحسابات دائنة',
    source: 'goodsReceipts',
    calculation: 'accountingService.getAccountsPayable().totalPayable. Aggregates GoodsReceipt.totalAmount for all received/completed goods receipts grouped by supplier. Represents what the clinic owes suppliers for procured inventory.',
    divisionHandling: 'zero',
  },

  cashPosition: {
    id: 'cashPosition',
    name: 'Cash Position',
    nameAr: 'الوضع النقدي',
    source: 'treasuryAccounts',
    calculation: 'TreasuryAccount.aggregate([ { $match: { isActive: true } }, { $group: { _id: null, total: { $sum: "$balance" } } } ]). Sum of balance across all active treasury accounts. This is the clinic\'s total cash/bank balance.',
    divisionHandling: 'zero',
  },

  /* ═══════════════════════════════════════════════════════════════
     CLINICAL KPIs
     ═══════════════════════════════════════════════════════════════ */

  appointmentCompletionRate: {
    id: 'appointmentCompletionRate',
    name: 'Appointment Completion Rate',
    nameAr: 'نسبة إكمال المواعيد',
    source: 'appointments',
    calculation: '(completedCount / totalCount) × 100 where completedCount = Appointment.countDocuments({ status: "completed", date: { $gte: periodStart, $lte: periodEnd } }) and totalCount = Appointment.countDocuments({ date: { $gte: periodStart, $lte: periodEnd }, status: { $nin: ["cancelled"] } }). Excludes cancelled appointments from the denominator since they are intentional removals, not failures.',
    divisionHandling: 'null',
  },

  cancellationRate: {
    id: 'cancellationRate',
    name: 'Cancellation Rate',
    nameAr: 'نسبة الإلغاء',
    source: 'appointments',
    calculation: '(cancelledCount / totalCount) × 100 where cancelledCount = Appointment.countDocuments({ status: "cancelled", date: { $gte: periodStart, $lte: periodEnd } }) and totalCount = Appointment.countDocuments({ date: { $gte: periodStart, $lte: periodEnd } }). Includes all statuses in denominator to show cancellations relative to all scheduled appointments.',
    divisionHandling: 'null',
  },

  noShowRate: {
    id: 'noShowRate',
    name: 'No-Show Rate',
    nameAr: 'نسبة الغياب',
    source: 'appointments',
    calculation: '(noShowCount / totalCount) × 100 where noShowCount = Appointment.countDocuments({ status: "no_show", date: { $gte: periodStart, $lte: periodEnd } }) and totalCount = Appointment.countDocuments({ date: { $gte: periodStart, $lte: periodEnd }, status: { $nin: ["cancelled"] } }). Excludes cancelled appointments from the denominator.',
    divisionHandling: 'null',
  },

  averageAppointmentsPerDay: {
    id: 'averageAppointmentsPerDay',
    name: 'Average Appointments per Day',
    nameAr: 'متوسط المواعيد اليومية',
    source: 'appointments',
    calculation: 'totalAppointments / numberOfDays where totalAppointments = Appointment.countDocuments({ date: { $gte: periodStart, $lte: periodEnd } }) and numberOfDays = number of calendar days in the reporting period. If period has 0 days, returns 0.',
    divisionHandling: 'zero',
  },

  averageVisitsPerDay: {
    id: 'averageVisitsPerDay',
    name: 'Average Visits per Day',
    nameAr: 'متوسط الزيارات اليومية',
    source: 'visits',
    calculation: 'completedVisits / numberOfDays where completedVisits = Visit.countDocuments({ status: "completed", visitDate: { $gte: periodStart, $lte: periodEnd } }) and numberOfDays = number of calendar days in the reporting period.',
    divisionHandling: 'zero',
  },

  newVsReturningPatients: {
    id: 'newVsReturningPatients',
    name: 'New vs Returning Patients',
    nameAr: 'المرضى الجدد مقابل العائدين',
    source: 'patients + appointments',
    calculation: 'newCount = Patient.countDocuments({ createdAt: { $gte: periodStart, $lte: periodEnd } }). returningCount = count of distinct patients with appointments in the period whose Patient.createdAt < periodStart (i.e., existing patients who booked again). Ratio is presented as { new: number, returning: number, newPercent: (new/(new+returning))*100 }.',
    divisionHandling: 'null',
  },

  /* ═══════════════════════════════════════════════════════════════
     INSURANCE KPIs
     ═══════════════════════════════════════════════════════════════ */

  approvalRate: {
    id: 'approvalRate',
    name: 'Insurance Approval Rate',
    nameAr: 'نسبة موافقة التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([ { $match: { status: { $nin: ["draft","cancelled"] } } }, { $group: { _id: null, totalBilled: { $sum: "$totals.totalBilled" }, totalApproved: { $sum: "$totals.totalApproved" } } } ]). approvalRate = (totalApproved / totalBilled) × 100. Uses aggregate amounts (not count) because a single approved claim can be worth more than ten partial approvals. Matches insuranceService.getClaimSummary logic.',
    divisionHandling: 'null',
  },

  rejectionRate: {
    id: 'rejectionRate',
    name: 'Insurance Rejection Rate',
    nameAr: 'نسبة رفض التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([ { $match: { status: { $nin: ["draft","cancelled"] } } }, { $group: { _id: null, totalBilled: { $sum: "$totals.totalBilled" }, totalRejected: { $sum: "$totals.totalRejected" } } } ]). rejectionRate = (totalRejected / totalBilled) × 100. Based on rejected amounts from all decided claims.',
    divisionHandling: 'null',
  },

  pendingAmount: {
    id: 'pendingAmount',
    name: 'Pending Insurance Amount',
    nameAr: 'المبلغ المعلق من التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([ { $match: { status: { $in: ["ready","submitted"] } } }, { $group: { _id: null, total: { $sum: "$totals.totalBilled" } } } ]). Sum of totalBilled from claims awaiting insurer decision. Point-in-time snapshot.',
    divisionHandling: 'zero',
  },

  approvedAmount: {
    id: 'approvedAmount',
    name: 'Approved Insurance Amount',
    nameAr: 'المبلغ المعتمد من التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([ { $match: { status: { $in: ["approved","partially_approved"] } } }, { $group: { _id: null, total: { $sum: "$totals.totalApproved" } } } ]). Sum of totalApproved from all approved/partially-approved claims. This is the amount the insurer has agreed to pay.',
    divisionHandling: 'zero',
  },

  rejectedAmount: {
    id: 'rejectedAmount',
    name: 'Rejected Insurance Amount',
    nameAr: 'المبلغ المرفوض من التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([ { $match: { status: { $in: ["approved","partially_approved","rejected"] } } }, { $group: { _id: null, total: { $sum: "$totals.totalRejected" } } } ]). Sum of totalRejected from all decided claims. Represents amounts the insurer refused to cover.',
    divisionHandling: 'zero',
  },

  patientResponsibility: {
    id: 'patientResponsibility',
    name: 'Patient Insurance Responsibility',
    nameAr: 'مسؤولية المريض التأمينية',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([ { $match: { status: { $in: ["approved","partially_approved","rejected"] } } }, { $group: { _id: null, total: { $sum: "$totals.patientResponsibility" } } } ]). Sum of patientResponsibility across all decided claims. This is the portion the patient must pay after the insurer decision (rejected amounts + copay).',
    divisionHandling: 'zero',
  },

  insurerResponsibility: {
    id: 'insurerResponsibility',
    name: 'Insurer Responsibility',
    nameAr: 'مسؤولية شركة التأمين',
    source: 'insuranceClaims',
    calculation: 'InsuranceClaim.aggregate([ { $match: { status: { $in: ["approved","partially_approved"] } } }, { $group: { _id: null, total: { $sum: "$totals.insurerResponsibility" } } } ]). Sum of insurerResponsibility from approved/partially-approved claims. This is what the insurer owes the clinic.',
    divisionHandling: 'zero',
  },

  /* ═══════════════════════════════════════════════════════════════
     TREASURY KPIs
     ═══════════════════════════════════════════════════════════════ */

  totalCashPosition: {
    id: 'totalCashPosition',
    name: 'Total Cash Position (Treasury)',
    nameAr: 'إجمالي الوضع النقدي (الخزينة)',
    source: 'treasuryAccounts',
    calculation: 'TreasuryAccount.aggregate([ { $match: { isActive: true } }, { $group: { _id: null, total: { $sum: "$balance" } } } ]). Same as cashPosition — sum of balance across all active TreasuryAccount documents. Alias kept for treasury dashboard context.',
    divisionHandling: 'zero',
  },

  openSessions: {
    id: 'openSessions',
    name: 'Open Cashier Sessions',
    nameAr: 'الجلسات المفتوحة',
    source: 'cashierSessions',
    calculation: 'CashierSession.countDocuments({ status: "open" }). Point-in-time count of cashier sessions that have been opened but not yet closed. Indicates active cash drawers currently in use.',
    divisionHandling: 'zero',
  },

  dailyCollections: {
    id: 'dailyCollections',
    name: 'Today\'s Collections',
    nameAr: 'تحصيلات اليوم',
    source: 'cashMovements',
    calculation: 'CashMovement.aggregate([ { $match: { movementType: "collection", createdAt: { $gte: todayStart, $lte: todayEnd } } }, { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } } ]). Sum of cash movements of type "collection" recorded today. Scoped to today (00:00–23:59).',
    divisionHandling: 'zero',
  },

  pendingDeposits: {
    id: 'pendingDeposits',
    name: 'Pending Deposits',
    nameAr: 'الإيداعات المعلقة',
    source: 'cashDeposits',
    calculation: 'CashDeposit.countDocuments({ status: "pending" }). Count of deposit records that have been created but not yet confirmed or rejected by a supervisor.',
    divisionHandling: 'zero',
  },

  pendingTransfers: {
    id: 'pendingTransfers',
    name: 'Pending Treasury Transfers',
    nameAr: 'التحويلات الخزنية المعلقة',
    source: 'treasuryTransfers',
    calculation: 'TreasuryTransfer.countDocuments({ status: "pending" }). Count of inter-account transfer requests awaiting approval.',
    divisionHandling: 'zero',
  },
};

/**
 * Retrieve a single KPI definition by its id.
 */
export function getKpiDefinition(id: string): KpiDefinition | undefined {
  return KPI_DEFINITIONS[id];
}

/**
 * Retrieve all KPI definitions as a flat array.
 */
export function getAllKpiDefinitions(): KpiDefinition[] {
  return Object.values(KPI_DEFINITIONS);
}
