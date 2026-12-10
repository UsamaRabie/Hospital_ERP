import Patient from '../models/Patient';

/* Patient documents carry no name of their own: the name lives on the linked
   User. Populating `patient` with 'name mrn' therefore returns an object
   without a name. This fills `name` on every populated patient object. */
export async function attachPatientNames<T extends { patient?: unknown }>(rows: T[]): Promise<T[]> {
  const ids = new Set<string>();
  for (const r of rows) {
    const p = r?.patient as { _id?: unknown } | undefined;
    if (p && typeof p === 'object' && p._id) ids.add(String(p._id));
  }
  if (!ids.size) return rows;
  const patients = await Patient.find({ _id: { $in: [...ids] } }).select('user').populate('user', 'name').lean();
  const names = new Map<string, string>();
  for (const p of patients as Array<{ _id: unknown; user?: { name?: string } }>) {
    if (p.user?.name) names.set(String(p._id), p.user.name);
  }
  for (const r of rows) {
    const p = r?.patient as { _id?: unknown; name?: string } | undefined;
    if (p && typeof p === 'object' && p._id && !p.name) p.name = names.get(String(p._id));
  }
  return rows;
}
