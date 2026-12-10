/* Patient online-booking flow, end to end against the real controller.
 *
 * Why this exists: the availability query spread a bare { $nin } into the
 * find() document, which Mongo rejects at runtime while TypeScript is perfectly
 * happy. Every booking path answered 500 and nothing but an actual call showed
 * it. Keep this running whenever the engine, the price lookup or the booking
 * controller changes.
 *
 * Usage (from backend/):
 *   npm i -D mongodb-memory-server   # once, or export MONGODB_URI
 *   npm run test:booking
 */
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import User from '../src/models/User';
import Doctor from '../src/models/Doctor';
import Patient from '../src/models/Patient';
import DoctorSchedule from '../src/models/DoctorSchedule';
import ScheduleException from '../src/models/ScheduleException';
import Service from '../src/models/Service';
import HospitalSettings from '../src/models/HospitalSettings';
import Appointment from '../src/models/Appointment';
import {
  bookAppointment,
  getConsultationPriceHandler,
} from '../src/controllers/appointmentController';
import { getDayAvailability, normalizeDate } from '../src/services/appointmentEngine';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) {
    pass += 1;
    console.log(`  ok   ${name}${detail ? ' — ' + detail : ''}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
}

interface Res {
  statusCode: number;
  body: any;
  status(c: number): Res;
  json(b: any): Res;
}
function makeRes(): Res {
  const r: any = {
    statusCode: 200,
    body: null,
    status(c: number) {
      r.statusCode = c;
      return r;
    },
    json(b: any) {
      r.body = b;
      return r;
    },
  };
  return r as Res;
}

async function call(
  handler: any,
  userId: string | null,
  body: any
): Promise<{ status: number; body: any; nextError?: any }> {
  const req: any = { user: userId ? { id: userId } : undefined, body, query: {} };
  const res = makeRes();
  let nextError: any;
  await handler(req, res, (e: any) => {
    nextError = e;
  });
  return { status: res.statusCode, body: res.body, nextError };
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([
    User.syncIndexes(),
    Doctor.syncIndexes(),
    Patient.syncIndexes(),
    Appointment.syncIndexes(),
    DoctorSchedule.syncIndexes(),
  ]);

  // Catalog: the one consultation price
  const svc = await Service.create({
    code: 'CONSULTATION',
    name: 'كشف عيادة خارجية',
    category: 'consultation',
    defaultPrice: 350,
    currency: 'EGP',
    active: true,
  });

  // Hospital works every day
  const settings = await HospitalSettings.getSingleton();
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  settings.workingHours = days.map((d) => ({
    day: d,
    isWorking: d !== 'friday',
    open: '09:00',
    close: '17:00',
  })) as any;
  await settings.save();

  const patientUser = await User.create({
    name: 'مريض اختبار',
    email: 'patient@test.local',
    role: 'patient',
  });
  const patient = await Patient.create({ user: patientUser._id, source: 'self_registration' });

  const doctorUser = await User.create({
    name: 'د. اختبار',
    email: 'doctor@test.local',
    role: 'doctor',
  });
  const doctor = await Doctor.create({
    user: doctorUser._id,
    specialty: 'باطنة',
    gender: 'male',
    qualifications: [],
    certifications: [],
    experience: 5,
    bio: '',
    clinicLocation: 'الدور الأول',
    slotDuration: 30,
    employmentStatus: 'active',
    isApproved: true,
    totalPatients: 0,
    totalAppointments: 0,
  });
  await DoctorSchedule.create({
    doctor: doctor._id,
    isActive: true,
    slotDuration: 30,
    days: days.map((d) => ({
      day: d,
      isWorking: d !== 'friday',
      periods: d !== 'friday' ? [{ start: '09:00', end: '17:00' }] : [],
      breaks: d !== 'friday' ? [{ start: '13:00', end: '14:00' }] : [],
    })),
  });

  // A Monday and a Friday, computed in UTC so the calendar day matches the
  // date string the API receives
  const today = new Date();
  const monday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1));
  while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
  const friday = new Date(monday);
  friday.setUTCDate(friday.getUTCDate() + 4);
  const dayOf = (d: Date) => d.toISOString().slice(0, 10);

  console.log('\n== 1. the price comes from the catalog');
  const priceRes = makeRes();
  await getConsultationPriceHandler({} as any, priceRes as any, () => {});
  check('GET /appointments/consultation-price = 350', priceRes.body?.price === 350, `got ${priceRes.body?.price}`);

  console.log('\n== 2. availability for a working day');
  const avail = await getDayAvailability(doctor._id.toString(), monday);
  const free = avail.slots.filter((s) => s.available);
  check('is a working day', avail.isWorkingDay === true);
  check('has free slots', free.length > 0, `${free.length} free of ${avail.slots.length}`);
  const breakSlot = avail.slots.find((s) => s.startTime === '13:00');
  check(
    'the 13:00-14:00 break is offered as unavailable',
    breakSlot?.available === false && (breakSlot as any)?.conflictReason === 'break',
    JSON.stringify(breakSlot)
  );
  const target = free[0];

  console.log('\n== 3. a patient books online through the portal path');
  const booked = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(monday),
    startTime: target.startTime,
    reason: 'صداع مستمر',
  });
  check('201 created', booked.status === 201, `status ${booked.status} ${JSON.stringify(booked.body)?.slice(0, 120)}`);
  const appt = booked.body?.appointment;
  check('amount is the catalog price 350', appt?.amount === 350, `got ${appt?.amount}`);
  check('source is online', appt?.source === 'online');
  check('status is pending (not auto-confirmed)', appt?.status === 'pending');
  check('patient is the logged-in patient', String(appt?.patient) === patient._id.toString());
  check('endTime is start + 30 min', appt?.endTime === addMin(target.startTime, 30), `${target.startTime} -> ${appt?.endTime}`);
  check('queue number assigned', typeof appt?.queueNumber === 'number', `queue ${appt?.queueNumber}`);

  console.log('\n== 4. the same slot cannot be booked twice');
  const dup = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(monday),
    startTime: target.startTime,
    reason: 'محاولة ثانية',
  });
  check('409 conflict', dup.status === 409, `status ${dup.status} msg ${dup.body?.message}`);
  const after = await getDayAvailability(doctor._id.toString(), monday);
  check(
    'the slot now shows as unavailable',
    after.slots.find((s) => s.startTime === target.startTime)?.available === false
  );
  check(
    'only one appointment exists for that doctor, day and time',
    (await Appointment.countDocuments({
      doctor: doctor._id,
      date: normalizeDate(dayOf(monday)),
      startTime: target.startTime,
    })) === 1
  );

  console.log('\n== 5. a time outside the working hours is rejected');
  const late = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(monday),
    startTime: '20:00',
  });
  check('409 rejected', late.status === 409, `status ${late.status} msg ${late.body?.message}`);

  console.log('\n== 6. a non-working day is rejected');
  const fri = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(friday),
    startTime: '10:00',
  });
  check('409 rejected on the doctor day off', fri.status === 409, `status ${fri.status} msg ${fri.body?.message}`);

  console.log('\n== 7. a leave exception blocks the day');
  const leaveDay = new Date(monday);
  leaveDay.setUTCDate(leaveDay.getUTCDate() + 7);
  await ScheduleException.create({
    doctor: doctor._id,
    type: 'leave',
    startDate: normalizeDate(dayOf(leaveDay)),
    endDate: normalizeDate(dayOf(leaveDay)),
    reason: 'إجازة',
    createdBy: doctorUser._id,
  });
  const onLeave = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(leaveDay),
    startTime: '10:00',
  });
  check('409 rejected while on leave', onLeave.status === 409, `status ${onLeave.status} msg ${onLeave.body?.message}`);

  console.log('\n== 8. a doctor who is not available is rejected');
  await Doctor.updateOne({ _id: doctor._id }, { employmentStatus: 'suspended' });
  const suspended = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(monday),
    startTime: free[1].startTime,
  });
  check('404 doctor not available', suspended.status === 404, `status ${suspended.status} msg ${suspended.body?.message}`);
  await Doctor.updateOne({ _id: doctor._id }, { employmentStatus: 'active' });

  const unapprovedUser = await User.create({ name: 'د. غير معتمد', email: 'd2@test.local', role: 'doctor' });
  const unapproved = await Doctor.create({
    user: unapprovedUser._id,
    specialty: 'أطفال',
    gender: 'female',
    qualifications: [],
    certifications: [],
    experience: 3,
    bio: '',
    clinicLocation: 'الدور الثاني',
    slotDuration: 30,
    employmentStatus: 'active',
    isApproved: false,
    totalPatients: 0,
    totalAppointments: 0,
  });
  await DoctorSchedule.create({
    doctor: unapproved._id,
    isActive: true,
    slotDuration: 30,
    days: days.map((d) => ({ day: d, isWorking: true, periods: [{ start: '09:00', end: '17:00' }], breaks: [] })),
  });
  const notApproved = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: unapproved._id.toString(),
    date: dayOf(monday),
    startTime: '10:00',
  });
  check('404 unapproved doctor rejected', notApproved.status === 404, `status ${notApproved.status} msg ${notApproved.body?.message}`);

  console.log('\n== 9. bad input and missing patient profile');
  const missing = await call(bookAppointment, patientUser._id.toString(), { doctorId: doctor._id.toString() });
  check('400 missing date and time', missing.status === 400, `status ${missing.status} msg ${missing.body?.message}`);

  const strangerUser = await User.create({ name: 'بلا ملف', email: 'noprofile@test.local', role: 'patient' });
  const noProfile = await call(bookAppointment, strangerUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(monday),
    startTime: free[2].startTime,
  });
  check('404 no patient profile', noProfile.status === 404, `status ${noProfile.status} msg ${noProfile.body?.message}`);

  console.log('\n== 10. changing the catalog price moves the next booking');
  await Service.updateOne({ _id: svc._id }, { defaultPrice: 400 });
  const priceRes2 = makeRes();
  await getConsultationPriceHandler({} as any, priceRes2 as any, () => {});
  check('price endpoint now 400', priceRes2.body?.price === 400, `got ${priceRes2.body?.price}`);
  const second = await call(bookAppointment, patientUser._id.toString(), {
    doctorId: doctor._id.toString(),
    date: dayOf(monday),
    startTime: free[1].startTime,
    reason: 'متابعة',
  });
  check('new booking carries 400', second.body?.appointment?.amount === 400, `got ${second.body?.appointment?.amount}`);
  check('the earlier booking keeps its 350', (await Appointment.findById(appt._id))?.amount === 350);

  console.log(`\n${pass} passed, ${fail} failed`);
  await mongoose.disconnect();
  await mongod.stop();
  process.exit(fail === 0 ? 0 : 1);
}

function addMin(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + mins;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

main().catch((e) => {
  console.error('SMOKE CRASHED', e);
  process.exit(1);
});
