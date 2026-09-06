import { describe, it, expect } from 'vitest';
import { TRANSITIONS, assertTransition, canTransition, TransitionError } from '../stateMachine';
import { AppointmentStatus, AuthRequest } from '../../types';
import { PERMISSIONS } from '../../constants/permissions';

const makeReq = (permissions: string[]): AuthRequest =>
  ({ user: { id: 'user-1', role: 'hospital_admin', permissions } }) as unknown as AuthRequest;

describe('appointment state machine', () => {
  it('defines every known status as a transition target', () => {
    const targets = Object.keys(TRANSITIONS);
    expect(targets).toContain(AppointmentStatus.CONFIRMED);
    expect(targets).toContain(AppointmentStatus.REJECTED);
    expect(targets).toContain(AppointmentStatus.CANCELLED);
    expect(targets).toContain(AppointmentStatus.CHECKED_IN);
    expect(targets).toContain(AppointmentStatus.NO_SHOW);
    expect(targets).toContain(AppointmentStatus.IN_CONSULTATION);
    expect(targets).toContain(AppointmentStatus.COMPLETED);
  });

  it('doctors can NEVER reach approve/reject/cancel/checkin/no-show', () => {
    // Doctors hold only clinical permissions by design
    const doctorPerms = [PERMISSIONS.MEDICAL_RECORDS_CREATE];
    const req = makeReq(doctorPerms);

    expect(canTransition(req, AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED)).toBe(false);
    expect(canTransition(req, AppointmentStatus.PENDING, AppointmentStatus.REJECTED)).toBe(false);
    expect(canTransition(req, AppointmentStatus.CONFIRMED, AppointmentStatus.CANCELLED)).toBe(false);
    expect(canTransition(req, AppointmentStatus.PENDING, AppointmentStatus.CHECKED_IN)).toBe(false);
    expect(canTransition(req, AppointmentStatus.CONFIRMED, AppointmentStatus.NO_SHOW)).toBe(false);

    // ...but CAN drive the clinical path
    expect(canTransition(req, AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_CONSULTATION)).toBe(true);
    expect(canTransition(req, AppointmentStatus.IN_CONSULTATION, AppointmentStatus.COMPLETED)).toBe(true);
  });

  it('reception with scheduling permissions can approve and check in', () => {
    const req = makeReq([
      PERMISSIONS.APPOINTMENTS_APPROVE,
      PERMISSIONS.APPOINTMENTS_CHECKIN,
      PERMISSIONS.APPOINTMENTS_CANCEL,
    ]);

    expect(canTransition(req, AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED)).toBe(true);
    expect(canTransition(req, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN)).toBe(true);
    expect(canTransition(req, AppointmentStatus.PENDING, AppointmentStatus.CANCELLED)).toBe(true);

    // but not the clinical path
    expect(canTransition(req, AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_CONSULTATION)).toBe(false);
  });

  it('rejects invalid source statuses', () => {
    const req = makeReq([PERMISSIONS.APPOINTMENTS_APPROVE]);
    // Cannot complete directly without consultation
    expect(() => assertTransition(req, AppointmentStatus.PENDING, AppointmentStatus.COMPLETED)).toThrow(TransitionError);
    // Terminal states have no outgoing transitions
    expect(() => assertTransition(req, AppointmentStatus.COMPLETED, AppointmentStatus.CHECKED_IN)).toThrow(TransitionError);
  });

  it('rejects unknown targets', () => {
    const req = makeReq(Object.values(PERMISSIONS) as string[]);
    expect(() => assertTransition(req, AppointmentStatus.PENDING, 'teleported' as AppointmentStatus)).toThrow(
      TransitionError
    );
  });

  it('rejects users without the required permission', () => {
    const req = makeReq([]);
    expect(() => assertTransition(req, AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED)).toThrow(TransitionError);
  });
});
