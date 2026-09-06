import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { ROLE_PERMISSIONS } from '../constants/permissions';
import { UserRole } from '../types';

dotenv.config();

const PASSWORD = 'DrZoneAudit!2026';
const TEST_TAG = 'production-audit';
const roles = Object.keys(ROLE_PERMISSIONS) as UserRole[];

const roleNames: Record<string, string> = {
  patient: 'Audit Patient',
  doctor: 'Audit Doctor',
  admin: 'Audit Legacy Admin',
  staff: 'Audit Legacy Staff',
  super_admin: 'Audit Super Admin',
  hospital_admin: 'Audit Hospital Admin',
  accountant: 'Audit Accountant',
  receptionist: 'Audit Receptionist',
  nurse: 'Audit Nurse',
  pharmacist: 'Audit Pharmacist',
  lab_technician: 'Audit Lab Technician',
  radiology_technician: 'Audit Radiology Technician',
  inventory_manager: 'Audit Inventory Manager',
  procurement_officer: 'Audit Procurement Officer',
  insurance_officer: 'Audit Insurance Officer',
  cashier: 'Audit Cashier',
};

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  if (process.env.ALLOW_PRODUCTION_RESET !== 'true') {
    throw new Error('Refusing destructive reset. Set ALLOW_PRODUCTION_RESET=true explicitly.');
  }

  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection has no database');

  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const collection of collections) {
    await db.collection(collection.name).deleteMany({});
  }

  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const users = roles.map((role) => ({
    name: roleNames[role] || `Audit ${role}`,
    email: `${TEST_TAG}.${role}@test.invalid`,
    password: passwordHash,
    role,
    isVerified: true,
    isActive: true,
  }));
  const createdUsers = await User.insertMany(users, { ordered: true });

  const patientUser = createdUsers.find((user) => user.role === 'patient');
  if (patientUser) {
    await Patient.create({ user: patientUser._id, source: 'system', mrn: 'AUDIT-0001' });
  }

  for (const role of ['doctor']) {
    const doctorUser = createdUsers.find((user) => user.role === role);
    if (doctorUser) {
      await Doctor.create({
        user: doctorUser._id,
        specialty: 'Production Audit',
        gender: 'male',
        qualifications: [],
        certifications: [],
        experience: 0,
        bio: '',
        clinicLocation: '',
        consultationFee: 0,
        slotDuration: 30,
        employmentStatus: 'active',
        isApproved: true,
      });
    }
  }

  const userCount = await User.countDocuments();
  const patientCount = await Patient.countDocuments();
  const doctorCount = await Doctor.countDocuments();
  if (userCount !== roles.length || patientCount !== 1 || doctorCount !== 1) {
    throw new Error(`Unexpected final fixture counts: users=${userCount}, patients=${patientCount}, doctors=${doctorCount}`);
  }

  console.log(JSON.stringify({
    database: mongoose.connection.name,
    roles,
    password: PASSWORD,
    users: createdUsers.map((user) => ({ role: user.role, email: user.email, id: String(user._id) })),
    supportingData: { patients: patientCount, doctors: doctorCount },
  }, null, 2));

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
