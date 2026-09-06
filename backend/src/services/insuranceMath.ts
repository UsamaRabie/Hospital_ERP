import { round2 } from './billingMath';

export interface InsuranceSplitInput {
  grossAmount: number;
  coveragePercent: number;
  copay?: number;
  deductibleRemaining?: number;
  maxCap?: number;
}

export interface InsuranceSplitResult {
  insurerAmount: number;
  patientAmount: number;
  deductibleApplied: number;
  copayApplied: number;
  breakdown: string;
}

export function computeInsuranceSplit(params: InsuranceSplitInput): InsuranceSplitResult {
  const insurerBase = round2((params.grossAmount * params.coveragePercent) / 100);

  const deductibleApplied = Math.min(params.deductibleRemaining || 0, insurerBase);
  const insurerAfterDeductible = round2(insurerBase - deductibleApplied);

  const insurerAfterCap = params.maxCap
    ? Math.min(insurerAfterDeductible, params.maxCap)
    : insurerAfterDeductible;

  const copayApplied = params.copay || 0;
  const insurerAmount = insurerAfterCap;
  const patientAmount = round2(params.grossAmount - insurerAmount + copayApplied);

  if (patientAmount < 0) throw new Error('patientAmount is negative');
  if (insurerAmount < 0) throw new Error('insurerAmount is negative');

  const breakdown = [
    `grossAmount: ${params.grossAmount}`,
    `coverage: ${params.coveragePercent}% → insurerBase: ${insurerBase}`,
    `deductibleApplied: ${deductibleApplied}`,
    `copay: ${copayApplied}`,
    params.maxCap ? `maxCap: ${params.maxCap}` : null,
    `insurerAmount: ${insurerAmount}`,
    `patientAmount: ${patientAmount}`,
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    insurerAmount,
    patientAmount,
    deductibleApplied,
    copayApplied,
    breakdown,
  };
}

export interface ClaimLineInput {
  requestedAmount: number;
  approvedAmount?: number;
  rejectedAmount?: number;
  patientAmount?: number;
}

export interface ClaimTotalsResult {
  totalBilled: number;
  totalApproved: number;
  totalRejected: number;
  patientResponsibility: number;
  insurerResponsibility: number;
}

export function computeClaimTotals(lines: ClaimLineInput[]): ClaimTotalsResult {
  const totalBilled = round2(lines.reduce((sum, l) => sum + l.requestedAmount, 0));
  const totalApproved = round2(lines.reduce((sum, l) => sum + (l.approvedAmount || 0), 0));
  const totalRejected = round2(lines.reduce((sum, l) => sum + (l.rejectedAmount || 0), 0));
  const insurerResponsibility = totalApproved;
  const patientResponsibility = round2(totalBilled - totalApproved);

  return {
    totalBilled,
    totalApproved,
    totalRejected,
    patientResponsibility,
    insurerResponsibility,
  };
}

export interface DecisionValidation {
  valid: boolean;
  error?: string;
}

export function validateDecisionMath(lines: ClaimLineInput[]): DecisionValidation {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.requestedAmount < 0) {
      return { valid: false, error: `Line ${i + 1}: requestedAmount is negative` };
    }

    const approved = line.approvedAmount || 0;
    const rejected = line.rejectedAmount || 0;

    if (approved < 0) {
      return { valid: false, error: `Line ${i + 1}: approvedAmount is negative` };
    }

    if (rejected < 0) {
      return { valid: false, error: `Line ${i + 1}: rejectedAmount is negative` };
    }

    if (round2(approved + rejected) > line.requestedAmount) {
      return {
        valid: false,
        error: `Line ${i + 1}: approved (${approved}) + rejected (${rejected}) exceeds requested (${line.requestedAmount})`,
      };
    }

    if (line.patientAmount !== undefined && line.patientAmount < 0) {
      return { valid: false, error: `Line ${i + 1}: patientAmount is negative` };
    }
  }

  return { valid: true };
}

export interface PatientRespInput {
  grossAmount: number;
  insurerAmount: number;
  copay?: number;
  rejectedAmount?: number;
}

export function computePatientResponsibility(input: PatientRespInput): number {
  return round2(
    input.grossAmount - input.insurerAmount + (input.copay || 0) + (input.rejectedAmount || 0)
  );
}

export function isPolicyActive(policy: {
  status: string;
  effectiveFrom: Date | string;
  effectiveTo: Date | string;
}): boolean {
  if (policy.status !== 'active') return false;
  const now = new Date();
  const from = new Date(policy.effectiveFrom);
  const to = new Date(policy.effectiveTo);
  return now >= from && now <= to;
}
