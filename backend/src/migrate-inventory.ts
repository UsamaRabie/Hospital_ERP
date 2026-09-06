/**
 * Inventory Migration Script (idempotent — safe to run repeatedly)
 * ----------------------------------------------------------
 *  1. Creates the main pharmacy warehouse.
 *  2. Creates the surgical warehouse.
 *
 * NEVER deletes or mutates existing data destructively.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

import Warehouse from './models/Warehouse';

async function createWarehouses() {
  const warehouses = [
    {
      code: 'WH-001',
      name: 'المستودع الرئيسي',
      type: 'pharmacy' as const,
      isActive: true,
    },
    {
      code: 'WH-002',
      name: 'مستودع الجراحة',
      type: 'storage' as const,
      isActive: true,
    },
  ];

  let created = 0;
  for (const wh of warehouses) {
    const doc = await Warehouse.findOneAndUpdate(
      { code: wh.code },
      { $setOnInsert: wh },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    if (doc.createdAt.getTime() === doc.updatedAt.getTime()) {
      created++;
      console.log(`✅ [warehouse] تم إنشاء مستودع: ${wh.name} (${wh.code})`);
    } else {
      console.log(`ℹ️  [warehouse] المستودع موجود مسبقاً: ${wh.name} (${wh.code})`);
    }
  }

  console.log(`✅ [warehouses] ${created} مستودع جديد (${await Warehouse.countDocuments()} إجمالي)`);
}

async function run() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || '');
    console.log('📦 متصل بقاعدة البيانات\n');

    await createWarehouses();

    console.log('\n🎉 اكتمل ترحيل المخزون بنجاح');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ فشل ترحيل المخزون:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

run();
