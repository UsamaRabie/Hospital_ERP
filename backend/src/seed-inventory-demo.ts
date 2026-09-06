/**
 * Inventory Demo Seed Script (idempotent — safe to run repeatedly)
 * ----------------------------------------------------------
 *  1. Uses existing admin/super_admin user or creates a demo pharmacist.
 *  2. Seeds demo suppliers.
 *  3. Seeds demo warehouses.
 *  4. Seeds demo inventory items.
 *  5. Seeds a demo purchase request (draft).
 *
 * All operations use $setOnInsert with upsert for idempotency.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

import User from './models/User';
import Warehouse from './models/Warehouse';
import Supplier from './models/Supplier';
import InventoryItem from './models/InventoryItem';
import PurchaseRequest from './models/PurchaseRequest';

async function getSeedUser(): Promise<mongoose.Types.ObjectId> {
  const adminEmail = process.env.SUPER_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
  let user = adminEmail ? await User.findOne({ email: adminEmail }) : null;
  if (!user) {
    user = await User.findOne({ role: 'super_admin' }) || await User.findOne({ role: 'hospital_admin' });
  }
  if (!user) {
    const email = 'pharmacist@drzone.com';
    user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        name: 'صيدلي تجريبي',
        email,
        password: '123456',
        role: 'pharmacist',
        isVerified: true,
        isActive: true,
      });
      console.log(`✅ [user] تم إنشاء مستخدم تجريبي: ${email}`);
    }
  } else {
    console.log(`ℹ️  [user] استخدام المستخدم الموجود: ${user.email}`);
  }
  return user._id;
}

async function seedWarehouses(): Promise<Map<string, mongoose.Types.ObjectId>> {
  const warehouses = [
    { code: 'WH-001', name: 'المستودع الرئيسي', type: 'pharmacy' as const, isActive: true },
    { code: 'WH-002', name: 'مستودع الجراحة', type: 'storage' as const, isActive: true },
  ];

  const map = new Map<string, mongoose.Types.ObjectId>();
  let created = 0;

  for (const wh of warehouses) {
    const doc = await Warehouse.findOneAndUpdate(
      { code: wh.code },
      { $setOnInsert: wh },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    map.set(wh.code, doc._id);
    if (doc.createdAt.getTime() === doc.updatedAt.getTime()) {
      created++;
      console.log(`✅ [warehouse] تم إنشاء: ${wh.name} (${wh.code})`);
    } else {
      console.log(`ℹ️  [warehouse] موجود مسبقاً: ${wh.name} (${wh.code})`);
    }
  }
  console.log(`✅ [warehouses] ${created} مستودع جديد (${await Warehouse.countDocuments()} إجمالي)`);
  return map;
}

async function seedSuppliers(): Promise<Map<string, mongoose.Types.ObjectId>> {
  const suppliers = [
    { code: 'SUP-001', name: 'شركة الأدوية المتحدة', email: 'info@united-pharma.com', phone: '+966501234567', isActive: true },
    { code: 'SUP-002', name: 'مؤسسة النخبة الطبية', email: 'info@elite-med.com', phone: '+966509876543', isActive: true },
    { code: 'SUP-003', name: 'شركة التقني الصيدلي', email: 'info@pharma-tech.com', phone: '+966501122334', isActive: true },
    { code: 'SUP-004', name: 'شركة الرعاية الصحية', email: 'info@healthcare-supply.com', phone: '+966503344556', isActive: true },
    { code: 'SUP-005', name: 'مؤسسة الحياة الطبية', email: 'info@life-med.com', phone: '+966506677889', isActive: true },
    { code: 'SUP-006', name: 'شركة المستلزمات الطبية', email: 'info@med-supplies.com', phone: '+966509988776', isActive: true },
  ];

  const map = new Map<string, mongoose.Types.ObjectId>();
  let created = 0;

  for (const sup of suppliers) {
    const doc = await Supplier.findOneAndUpdate(
      { code: sup.code },
      { $setOnInsert: sup },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    map.set(sup.code, doc._id);
    if (doc.createdAt.getTime() === doc.updatedAt.getTime()) {
      created++;
      console.log(`✅ [supplier] تم إنشاء: ${sup.name} (${sup.code})`);
    } else {
      console.log(`ℹ️  [supplier] موجود مسبقاً: ${sup.name} (${sup.code})`);
    }
  }
  console.log(`✅ [suppliers] ${created} مورد جديد (${await Supplier.countDocuments()} إجمالي)`);
  return map;
}

async function seedInventoryItems(userId: mongoose.Types.ObjectId, supplierMap: Map<string, mongoose.Types.ObjectId>): Promise<Map<string, mongoose.Types.ObjectId>> {
  const items = [
    {
      code: 'PARACETAMOL-500',
      name: 'باراسيتامول 500 مجم',
      category: 'medication' as const,
      unit: 'قرص',
      reorderLevel: 100,
      reorderQuantity: 500,
      requiresBatch: true,
      isActive: true,
      preferredSupplier: supplierMap.get('SUP-001'),
      defaultUnitCost: 0.5,
    },
    {
      code: 'AMOXICILLIN-250',
      name: 'أموكسيسيلين 250 مجم',
      category: 'medication' as const,
      unit: 'كبسولة',
      reorderLevel: 50,
      reorderQuantity: 200,
      requiresBatch: true,
      isActive: true,
      preferredSupplier: supplierMap.get('SUP-001'),
      defaultUnitCost: 1.2,
    },
    {
      code: 'BRUFEN-400',
      name: 'بروفين 400 مجم',
      category: 'medication' as const,
      unit: 'قرص',
      reorderLevel: 80,
      reorderQuantity: 300,
      requiresBatch: true,
      isActive: true,
      preferredSupplier: supplierMap.get('SUP-003'),
      defaultUnitCost: 0.8,
    },
    {
      code: 'IV-SET-01',
      name: 'مجموعة محلول وريدي',
      category: 'medical_supply' as const,
      unit: 'مجموعة',
      reorderLevel: 30,
      reorderQuantity: 100,
      requiresBatch: false,
      isActive: true,
      preferredSupplier: supplierMap.get('SUP-002'),
      defaultUnitCost: 5.0,
    },
    {
      code: 'SURGICAL-GLOVES-M',
      name: 'قفازات جراحية مقاس متوسط',
      category: 'medical_supply' as const,
      unit: 'زوج',
      reorderLevel: 200,
      reorderQuantity: 1000,
      requiresBatch: false,
      isActive: true,
      preferredSupplier: supplierMap.get('SUP-004'),
      defaultUnitCost: 0.3,
    },
    {
      code: 'ORALOL-GARGLE',
      name: 'أورالول غرغر',
      category: 'general_supply' as const,
      unit: 'مل',
      reorderLevel: 50,
      reorderQuantity: 200,
      requiresBatch: true,
      isActive: true,
      preferredSupplier: supplierMap.get('SUP-005'),
      defaultUnitCost: 2.5,
    },
  ];

  const map = new Map<string, mongoose.Types.ObjectId>();
  let created = 0;

  for (const item of items) {
    const doc = await InventoryItem.findOneAndUpdate(
      { code: item.code },
      { $setOnInsert: { ...item, createdBy: userId } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    map.set(item.code, doc._id);
    if (doc.createdAt.getTime() === doc.updatedAt.getTime()) {
      created++;
      console.log(`✅ [item] تم إنشاء: ${item.name} (${item.code})`);
    } else {
      console.log(`ℹ️  [item] موجود مسبقاً: ${item.name} (${item.code})`);
    }
  }
  console.log(`✅ [items] ${created} صنف جديد (${await InventoryItem.countDocuments()} إجمالي)`);
  return map;
}

async function seedPurchaseRequest(
  userId: mongoose.Types.ObjectId,
  warehouseId: mongoose.Types.ObjectId,
  itemMap: Map<string, mongoose.Types.ObjectId>
): Promise<void> {
  const requestNumber = 'PRQ-2026-000001';
  const existing = await PurchaseRequest.findOne({ requestNumber });
  if (existing) {
    console.log(`ℹ️  [prq] طلب الشراء موجود مسبقاً: ${requestNumber}`);
    return;
  }

  const items = [
    { inventoryItem: itemMap.get('PARACETAMOL-500')!, requestedQuantity: 500 },
    { inventoryItem: itemMap.get('AMOXICILLIN-250')!, requestedQuantity: 200 },
    { inventoryItem: itemMap.get('IV-SET-01')!, requestedQuantity: 50 },
  ].filter((it) => it.inventoryItem);

  if (items.length === 0) {
    console.warn('⚠️  [prq] لا توجد أصناف كافية لإنشاء طلب شراء');
    return;
  }

  await PurchaseRequest.create({
    requestNumber,
    requestedBy: userId,
    warehouse: warehouseId,
    items,
    reason: 'طلب تجريبي — تعبئة المخزون الأساسي',
    status: 'draft',
  });
  console.log(`✅ [prq] تم إنشاء طلب شراء: ${requestNumber} (${items.length} صنف)`);
}

async function run() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || '');
    console.log('📦 متصل بقاعدة البيانات\n');

    const userId = await getSeedUser();
    const warehouseMap = await seedWarehouses();
    const supplierMap = await seedSuppliers();
    const itemMap = await seedInventoryItems(userId, supplierMap);

    const mainWarehouseId = warehouseMap.get('WH-001');
    if (mainWarehouseId) {
      await seedPurchaseRequest(userId, mainWarehouseId, itemMap);
    }

    console.log('\n🎉 اكتمل تعبئة البيانات التجريبية للمخزون بنجاح');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ فشل تعبئة البيانات التجريبية:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

run();
