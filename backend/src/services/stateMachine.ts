import { AppointmentStatus } from '../types';
import { PERMISSIONS } from '../constants/permissions';
import { AuthRequest } from '../types';

/**
 * Allowed transitions per target status, with the permission(s) required
 * and which source statuses permit the move.
 */
export const TRANSITIONS: Record<
  string,
  { from: AppointmentStatus[]; permission: string; actorNote?: string }
> = {
  [AppointmentStatus.CONFIRMED]: {
    from: [AppointmentStatus.PENDING],
    permission: PERMISSIONS.APPOINTMENTS_APPROVE,
  },
  [AppointmentStatus.REJECTED]: {
    from: [AppointmentStatus.PENDING],
    permission: PERMISSIONS.APPOINTMENTS_REJECT,
  },
  [AppointmentStatus.CANCELLED]: {
    from: [
      AppointmentStatus.PENDING,
      AppointmentStatus.CONFIRMED,
      AppointmentStatus.RESCHEDULED,
      AppointmentStatus.CHECKED_IN,
    ],
    permission: PERMISSIONS.APPOINTMENTS_CANCEL,
  },
  [AppointmentStatus.CHECKED_IN]: {
    from: [AppointmentStatus.CONFIRMED, AppointmentStatus.PENDING],
    permission: PERMISSIONS.APPOINTMENTS_CHECKIN,
  },
  [AppointmentStatus.NO_SHOW]: {
    /* Pending included so a staff no-show matches what the daily sweep does to
       an appointment that passed unattended (pending -> no_show). */
    from: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN],
    permission: PERMISSIONS.APPOINTMENTS_NOSHOW,
  },
  [AppointmentStatus.IN_CONSULTATION]: {
    from: [AppointmentStatus.CHECKED_IN],
    permission: PERMISSIONS.MEDICAL_RECORDS_CREATE,
  },
  [AppointmentStatus.COMPLETED]: {
    from: [AppointmentStatus.IN_CONSULTATION],
    permission: PERMISSIONS.MEDICAL_RECORDS_CREATE,
  },
};

export class TransitionError extends Error {
  statusCode = 400;
}

/**
 * Validates whether the current user can move the appointment to `target`.
 * Doctors can NEVER approve/reject/cancel/check-in — they only own the
 * clinical path (checked_in -> in_consultation -> completed) because only
 * they hold MEDICAL_RECORDS_CREATE.
 */
export function assertTransition(
  req: AuthRequest,
  currentStatus: string,
  target: AppointmentStatus
): void {
  const rule = TRANSITIONS[target];
  if (!rule) {
    throw new TransitionError(`حالة الموعد "${target}" غير معروفة في نظام انتقال الحالات`);
  }
  if (!rule.from.includes(currentStatus as AppointmentStatus)) {
    throw new TransitionError(
      `لا يمكن تغيير حالة الموعد من "${currentStatus}" إلى "${target}"`
    );
  }
  const permissions = req.user?.permissions || [];
  if (!permissions.includes(rule.permission as any)) {
    throw new TransitionError('ليس لديك الصلاحية لتنفيذ هذا الانتقال على الموعد');
  }
}

export function canTransition(
  req: AuthRequest,
  currentStatus: string,
  target: AppointmentStatus
): boolean {
  try {
    assertTransition(req, currentStatus, target);
    return true;
  } catch {
    return false;
  }
}
