import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { calculatePeriod } from './services/hrPayrollService';
import { getPermissionsForRole } from './constants/permissions';
dotenv.config();
(async () => {
  await mongoose.connect(process.env.MONGODB_URI as string);
  const period = await mongoose.model('PayrollPeriod').findOne({}).sort({ createdAt: -1 });
  const actor = { id: String((await mongoose.model('User').findOne({ role: 'hospital_admin' }))!._id), role: 'hospital_admin', permissions: getPermissionsForRole('hospital_admin') as unknown as string[] };
  const req = { user: { id: actor.id, role: 'hospital_admin' }, ip: '127.0.0.1', headers: {}, get: () => 'x' } as any;
  try {
    const res: any = await calculatePeriod(req, actor, String((period as any)._id));
    console.log('RESULT records=', res.records, 'status=', res.period?.status);
  } catch (e: any) {
    console.log('THREW', e.message, e.code);
  }
  await mongoose.disconnect();
})();
