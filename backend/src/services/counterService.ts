import Counter from '../models/Counter';

/* Atomic, gap-tolerant sequence numbering backed by the counters collection.
   findOneAndUpdate + $inc is a single atomic server operation, so concurrent
   invoice/payment creation can never collide on a number. */

const YEAR = new Date().getFullYear();

export async function nextSequence(key: string): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean<{ seq: number } | null>();
  return doc?.seq ?? 1;
}

export async function nextInvoiceNumber(): Promise<string> {
  const seq = await nextSequence(`invoice_${YEAR}`);
  return `INV-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextPaymentNumber(): Promise<string> {
  const seq = await nextSequence(`payment_${YEAR}`);
  return `PAY-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextReceiptNumber(): Promise<string> {
  const seq = await nextSequence(`receipt_${YEAR}`);
  return `RCPT-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextInsuranceCompanyCode(): Promise<string> {
  const seq = await nextSequence(`insurance_company_${YEAR}`);
  return `INS-${String(seq).padStart(6, '0')}`;
}

export async function nextPrescriptionNumber(): Promise<string> {
  const seq = await nextSequence(`prescription_${YEAR}`);
  return `RX-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* Diagnostics — Laboratory & Radiology order codes + specimen accession */
export async function nextLabOrderNumber(): Promise<string> {
  const seq = await nextSequence(`lab_order_${YEAR}`);
  return `LAB-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextRadiologyOrderNumber(): Promise<string> {
  const seq = await nextSequence(`radiology_order_${YEAR}`);
  return `RAD-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextAccessionNumber(): Promise<string> {
  const seq = await nextSequence(`accession_${YEAR}`);
  return `ACC-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* Count-based MRN generation reissued numbers after any deletion and broke
   under concurrent walk-ins — MRNs must come from the same atomic,
   monotonic sequence as every other system-generated code. */
export async function nextMrnCode(): Promise<string> {
  const seq = await nextSequence(`mrn_${YEAR}`);
  return `MRN-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* ============ HR / workforce codes (Phase 8) ============ */

export async function nextEmployeeNumber(): Promise<string> {
  const seq = await nextSequence(`employee_${YEAR}`);
  return `EMP-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextContractNumber(): Promise<string> {
  const seq = await nextSequence(`contract_${YEAR}`);
  return `CON-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextPayrollPeriodNumber(): Promise<string> {
  const seq = await nextSequence(`payroll_${YEAR}`);
  return `PAYROLL-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* ============ HR / payroll extras (Phase 15) ============ */

export async function nextContractAmendmentNumber(): Promise<string> {
  const seq = await nextSequence(`contract_amendment_${YEAR}`);
  return `AMND-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextOvertimeNumber(): Promise<string> {
  const seq = await nextSequence(`overtime_${YEAR}`);
  return `OT-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextAdvanceNumber(): Promise<string> {
  const seq = await nextSequence(`advance_${YEAR}`);
  return `ADV-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextPayrollAdjustmentNumber(): Promise<string> {
  const seq = await nextSequence(`adj_${YEAR}`);
  return `ADJ-${YEAR}-${String(seq).padStart(6, '0')}`;
}


/* ============ Inventory / Procurement codes (Phase 9) ============ */

export async function nextMovementNumber(): Promise<string> {
  const seq = await nextSequence(`stk_movement_${YEAR}`);
  return `STK-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextTransferNumber(): Promise<string> {
  const seq = await nextSequence(`trf_${YEAR}`);
  return `TRF-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextPRNumber(): Promise<string> {
  const seq = await nextSequence(`prq_${YEAR}`);
  return `PRQ-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextPONumber(): Promise<string> {
  const seq = await nextSequence(`po_${YEAR}`);
  return `PO-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextGRNNumber(): Promise<string> {
  const seq = await nextSequence(`grn_${YEAR}`);
  return `GRN-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* ============ Insurance & Claims (Phase 10) ============ */

export async function nextClaimNumber(): Promise<string> {
  const seq = await nextSequence(`clm_${YEAR}`);
  return `CLM-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* ============ Accounting (Phase 11) ============ */

export async function nextJournalNumber(): Promise<string> {
  const seq = await nextSequence(`je_${YEAR}`);
  return `JE-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* ============ Treasury & Cash Management (Phase 12) ============ */

export async function nextSessionNumber(): Promise<string> {
  const seq = await nextSequence(`cs_${YEAR}`);
  return `CS-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextCashMovementNumber(): Promise<string> {
  const seq = await nextSequence(`cm_${YEAR}`);
  return `CM-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextDepositNumber(): Promise<string> {
  const seq = await nextSequence(`dep_${YEAR}`);
  return `DEP-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextExpenseNumber(): Promise<string> {
  const seq = await nextSequence(`exp_${YEAR}`);
  return `EXP-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextSettlementNumber(): Promise<string> {
  const seq = await nextSequence(`set_${YEAR}`);
  return `SET-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* Phase 14 — Procurement counters */
export async function nextRFQNumber(): Promise<string> {
  const seq = await nextSequence(`rfq_${YEAR}`);
  return `RFQ-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextQuotationNumber(): Promise<string> {
  const seq = await nextSequence(`quo_${YEAR}`);
  return `QUO-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextReturnNumber(): Promise<string> {
  const seq = await nextSequence(`ret_${YEAR}`);
  return `RET-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextSupplierInvoiceNumber(): Promise<string> {
  const seq = await nextSequence(`sinv_${YEAR}`);
  return `SINV-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextBudgetNumber(): Promise<string> {
  const seq = await nextSequence(`pb_${YEAR}`);
  return `PB-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextEvaluationNumber(): Promise<string> {
  const seq = await nextSequence(`sev_${YEAR}`);
  return `SEV-${YEAR}-${String(seq).padStart(6, '0')}`;
}

/* ============ Inpatient counters (Phase 16) ============ */

export async function nextAdmissionNumber(): Promise<string> {
  const seq = await nextSequence(`admission_${YEAR}`);
  return `ADM-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextAdmissionRequestNumber(): Promise<string> {
  const seq = await nextSequence(`admission_request_${YEAR}`);
  return `ARQ-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextInpatientTransferNumber(): Promise<string> {
  const seq = await nextSequence(`bed_transfer_${YEAR}`);
  return `BT-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextDischargeSummaryNumber(): Promise<string> {
  const seq = await nextSequence(`discharge_summary_${YEAR}`);
  return `DSUM-${YEAR}-${String(seq).padStart(6, '0')}`;
}

export async function nextInpatientEncounterNumber(): Promise<string> {
  const seq = await nextSequence(`inpatient_encounter_${YEAR}`);
  return `ENC-${YEAR}-${String(seq).padStart(6, '0')}`;
}
