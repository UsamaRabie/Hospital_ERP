/* Response serialisation: decimal money and populated documents.
 *
 * Why this exists: the response boundary converts Decimal128 money fields to
 * plain numbers. Its first version walked objects blindly, so a payload holding
 * populated mongoose documents recursed through the document's internal state
 * until the stack overflowed, and every ObjectId came out as its raw buffer.
 * GET /api/doctors-admin answered 500 for every role because of it, and no
 * status-code matrix could see it: the crash was in the serialiser, after the
 * handler had already succeeded.
 *
 * These checks run the real converter over real populated documents. Keep them
 * whenever the serialiser, the money fields or a populated response changes.
 *
 * Usage (from backend/):
 *   npm i -D mongodb-memory-server   # once, or export MONGODB_URI
 *   npm run test:decimal
 */
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import User from '../src/models/User';
import Doctor from '../src/models/Doctor';
import Department from '../src/models/Department';
import { toPlainNumbers } from '../src/models/plugins/decimalJson';

let pass = 0;
let fail = 0;

function check(name: string, ok: boolean, detail = '') {
  if (ok) {
    pass += 1;
    console.log(`  ok   ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function hasInternalKeys(value: unknown): boolean {
  const json = JSON.stringify(value);
  return json.includes('"$__"') || json.includes('"$isNew"') || json.includes('$numberDecimal') || json.includes('"buffer"');
}

async function main() {
  const mem = await MongoMemoryServer.create();
  await mongoose.connect(mem.getUri('hospital_erp'));

  const user = await User.create({
    name: 'Dr Populated',
    email: `pop-${Date.now()}@example.test`,
    password: 'Passw0rd!23',
    role: 'doctor',
    isActive: true,
  });
  const department = await Department.create({ name: 'Cardiology', nameAr: 'القلب', code: 'CARD' });
  const doctor = await Doctor.create({
    user: user._id,
    name: 'Dr Populated',
    department: department._id,
    isApproved: true,
    totalEarnings: 350.5,
  });

  const populated = await Doctor.findById(doctor._id)
    .populate('user', 'name email avatar phone isActive createdAt')
    .populate('department', 'name');

  console.log('== populated doctor documents');
  let payload: any;
  let threw = '';
  try {
    payload = toPlainNumbers({ success: true, doctors: [populated], pagination: { page: 1, total: 1 } });
  } catch (err) {
    threw = (err as Error).message;
  }
  check('converting a populated document does not throw', threw === '', threw);
  if (threw === '') {
    const json = JSON.parse(JSON.stringify(payload));
    check('doctor id survives as a hex string', typeof json.doctors[0]._id === 'string' && /^[0-9a-f]{24}$/.test(json.doctors[0]._id), JSON.stringify(json.doctors[0]._id));
    check('populated user is an object with its name', json.doctors[0].user?.name === 'Dr Populated', JSON.stringify(json.doctors[0].user));
    check('populated user id survives', typeof json.doctors[0].user?._id === 'string' && /^[0-9a-f]{24}$/.test(json.doctors[0].user._id), JSON.stringify(json.doctors[0].user?._id));
    check('populated department name survives', json.doctors[0].department?.name === 'Cardiology', JSON.stringify(json.doctors[0].department));
    check('money field is a plain number', json.doctors[0].totalEarnings === 350.5, JSON.stringify(json.doctors[0].totalEarnings));
    check('no internal or buffer keys leak', !hasInternalKeys(payload));
  }

  console.log('== lean documents with populated children');
  const lean = await Doctor.findById(doctor._id).populate('user', 'name email').lean();
  let leanThrew = '';
  try {
    const out: any = toPlainNumbers({ doctors: [lean] });
    const json = JSON.parse(JSON.stringify(out));
    check('lean populated payload keeps the id', typeof json.doctors[0]._id === 'string', JSON.stringify(json.doctors[0]._id));
    check('lean populated payload keeps the user name', json.doctors[0].user?.name === 'Dr Populated', JSON.stringify(json.doctors[0].user));
    check('lean money field is a number', json.doctors[0].totalEarnings === 350.5, JSON.stringify(json.doctors[0].totalEarnings));
  } catch (err) {
    leanThrew = (err as Error).message;
  }
  check('lean payload does not throw', leanThrew === '', leanThrew);

  console.log('== plain values');
  check('ObjectId serialises as its hex string', JSON.parse(JSON.stringify(toPlainNumbers({ id: new mongoose.Types.ObjectId('65f000000000000000000001') }))).id === '65f000000000000000000001');
  check('Decimal128 becomes a number', toPlainNumbers({ amount: mongoose.Types.Decimal128.fromString('12.35') }).amount === 12.35);
  check('a self-referencing object terminates', (() => {
    const a: any = { name: 'a' };
    a.self = a;
    const out = toPlainNumbers(a) as any;
    return out.name === 'a';
  })());
  check('the same object in two rows is kept in both', (() => {
    const shared = { name: 'x' };
    const out = toPlainNumbers({ rows: [{ patient: shared }, { patient: shared }] }) as any;
    return out.rows[0].patient?.name === 'x' && out.rows[1].patient?.name === 'x';
  })());
  check('dates stay dates', toPlainNumbers({ at: new Date('2026-01-02T00:00:00Z') }).at instanceof Date);

  await mongoose.disconnect();
  await mem.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
