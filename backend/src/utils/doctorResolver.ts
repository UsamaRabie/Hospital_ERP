import Doctor, { IDoctorDocument } from '../models/Doctor';
import { AuthRequest } from '../types';

export async function resolveDoctorForUser(req: AuthRequest): Promise<IDoctorDocument | null> {
  const userId = req.user?.id;
  if (!userId) return null;
  if (req.user?.role !== 'doctor') return null;
  return Doctor.findOne({ user: userId });
}
