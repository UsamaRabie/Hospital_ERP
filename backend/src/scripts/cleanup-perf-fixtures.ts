/* One-off cleanup of legacy perf fixtures (pre-cleanup-script runs) */
import mongoose from 'mongoose';
import User from '../models/User';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Appointment from '../models/Appointment';
import Visit from '../models/Visit';
import Invoice from '../models/Invoice';
import FinancialTransaction from '../models/FinancialTransaction';

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/doctors-zone');
  const perfUsers = await User.find({ email: /^perf-/ }).select('_id').lean<{ _id: mongoose.Types.ObjectId }[]>();
  const userIds = perfUsers.map((u) => u._id);
  const docs = await Doctor.find({ user: { $in: userIds } }).select('_id').lean<{ _id: mongoose.Types.ObjectId }[]>();
  const docIds = docs.map((d) => d._id);
  const appts = await Appointment.find({ doctor: { $in: docIds } }).select('_id').lean<{ _id: mongoose.Types.ObjectId }[]>();
  const apptIds = appts.map((a) => a._id);
  const visits = await Visit.find({ appointment: { $in: apptIds.map(String) } }).select('_id').lean<{ _id: mongoose.Types.ObjectId }[]>();
  const vIds = visits.map((v) => v._id);
  if (vIds.length) {
    console.log('invoices', (await Invoice.deleteMany({ visit: { $in: vIds } })).deletedCount);
    console.log('visits', (await Visit.deleteMany({ _id: { $in: vIds } })).deletedCount);
  }
  console.log('tx', (await FinancialTransaction.deleteMany({ appointment: { $in: apptIds } })).deletedCount);
  console.log('appts', (await Appointment.deleteMany({ _id: { $in: apptIds } })).deletedCount);
  console.log('doctors', (await Doctor.deleteMany({ user: { $in: userIds } })).deletedCount);
  console.log('patients', (await Patient.deleteMany({ user: { $in: userIds } })).deletedCount);
  console.log('users', (await User.deleteMany({ email: /^perf-/ })).deletedCount);
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
