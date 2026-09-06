import { Types } from 'mongoose';
import Dispensing, { IDispensingDocument } from '../models/Dispensing';
import Prescription, { IPrescriptionDocument } from '../models/Prescription';
import { AppError } from './invoiceService';
import { statusAfterDispense, statusAfterRestore } from './prescriptionStateMachine';
import { deductStock, receiveStock } from './inventoryService';
import Warehouse from '../models/Warehouse';
import InventoryItem from '../models/InventoryItem';

/* Atomic dispensing core (see PHARMACY-ARCHITECTURE.md → Concurrency).
   Every quantity mutation on a prescription item happens inside ONE guarded
   findAndModify-style operation; MongoDB serializes these per document, so
   over-dispense and lost updates are structurally impossible. */

interface DispenseLine {
  itemId: string;
  quantity: number;
}

export interface DispenseInput {
  prescriptionId: string;
  pharmacistUserId: string;
  branchId?: string;
  lines: DispenseLine[];
  idempotencyKey?: string;
  notes?: string;
}

function toOid(id: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'معرّف غير صالح', 'INVALID_ID');
  }
  return new Types.ObjectId(id);
}

/**
 * Atomically decrements one item's remainingQuantity by qty and re-derives the
 * prescription status. The elemMatch guard guarantees remaining >= qty at write
 * time. Returns the post-update item remaining, or null when the guard lost
 * (state moved / insufficient units). Exported for unit tests + integrity tooling.
 */
export async function atomicDecrementItem(
  rxId: Types.ObjectId,
  itemId: Types.ObjectId,
  qty: number,
  expectedStatuses: string[]
): Promise<number | null> {
  const updated = await Prescription.collection.findOneAndUpdate(
    {
      _id: rxId,
      status: { $in: expectedStatuses },
      items: { $elemMatch: { _id: itemId, remainingQuantity: { $gte: qty } } },
    },
    [
      {
        $set: {
          items: {
            $map: {
              input: '$items',
              as: 'it',
              in: {
                $cond: [
                  { $eq: ['$$it._id', itemId] },
                  {
                    $mergeObjects: [
                      '$$it',
                      { remainingQuantity: { $subtract: ['$$it.remainingQuantity', qty] } },
                    ],
                  },
                  '$$it',
                ],
              },
            },
          },
        },
      },
      {
        $set: {
          status: {
            $cond: [
              {
                $eq: [
                  0,
                  {
                    $size: {
                      $filter: {
                        input: '$items',
                        as: 'x',
                        cond: { $gt: ['$$x.remainingQuantity', 0] },
                      },
                    },
                  },
                ],
              },
              'dispensed',
              'partially_dispensed',
            ],
          },
        },
      },
    ],
    { returnDocument: 'after' } as any
  );
  if (!updated) return null;
  const doc = updated as unknown as {
    items: Array<{ _id: Types.ObjectId; remainingQuantity: number }>;
  };
  const item = (doc.items || []).find((i) => String(i._id) === String(itemId));
  return item ? item.remainingQuantity : null;
}

/** Atomically restores dispensed quantities back onto prescription items. */
async function atomicRestoreItems(
  rxId: Types.ObjectId,
  restorations: Array<{ itemId: Types.ObjectId; quantity: number }>
): Promise<void> {
  for (const r of restorations) {
    await Prescription.collection.findOneAndUpdate(
      {
        _id: rxId,
        items: { $elemMatch: { _id: r.itemId, remainingQuantity: { $gte: 0 } } },
      },
      [
        {
          $set: {
            items: {
              $map: {
                input: '$items',
                as: 'it',
                in: {
                  $cond: [
                    { $eq: ['$$it._id', r.itemId] },
                    {
                      $mergeObjects: [
                        '$$it',
                        {
                          remainingQuantity: {
                            $min: [
                              { $add: ['$$it.remainingQuantity', r.quantity] },
                              '$$it.quantity',
                            ],
                          },
                        },
                      ],
                    },
                    '$$it',
                  ],
                },
              },
            },
          },
        },
      ],
      { returnDocument: 'after' } as any
    );
  }
}

/** Re-derives prescription status from current item counters after restore. */
async function rederiveStatusAfterRestore(rxId: Types.ObjectId): Promise<IPrescriptionDocument | null> {
  const rx = await Prescription.findById(rxId).lean();
  if (!rx) return null;

  const quantities = (rx.items || []).map((i: any) => i.quantity as number);
  const remainings = (rx.items || []).map((i: any) => i.remainingQuantity as number);
  const nextStatus = statusAfterRestore(quantities, remainings);

  await Prescription.updateOne({ _id: rxId }, { $set: { status: nextStatus } });
  return Prescription.findById(rxId);
}

/* ============================== DISPENSE ============================== */

export async function dispensePrescription(input: DispenseInput): Promise<{
  dispensing: IDispensingDocument;
  duplicate: boolean;
}> {
  /* Idempotent retry safety */
  if (input.idempotencyKey) {
    const existing = await Dispensing.findOne({ idempotencyKey: input.idempotencyKey });
    if (existing) {
      return { dispensing: existing, duplicate: true };
    }
  }

  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new AppError(400, 'يجب إضافة صنف واحد على الأقل للصرف', 'DISPENSE_LINES_REQUIRED');
  }
  if (input.lines.length > 30) {
    throw new AppError(400, 'عملية الصرف يجب ألا تتجاوز 30 صنفًا', 'TOO_MANY_LINES');
  }

  for (const line of input.lines) {
    const raw = Number(line?.quantity);
    if (!Number.isFinite(raw) || !Number.isInteger(raw)) {
      throw new AppError(400, 'كمية الصرف يجب أن تكون رقمًا صحيحًا', 'INVALID_QUANTITY');
    }
    if (raw < 1 || raw > 1000) {
      throw new AppError(400, 'كمية الصرف يجب أن تكون بين 1 و 1000', 'INVALID_QUANTITY');
    }
  }

  const rx = await Prescription.findById(input.prescriptionId);
  if (!rx) throw new AppError(404, 'الوصفة غير موجودة', 'PRESCRIPTION_NOT_FOUND');
  if (rx.status === 'cancelled') {
    throw new AppError(409, 'لا يمكن صرف وصفة ملغاة', 'PRESCRIPTION_NOT_ACTIONABLE');
  }
  if (rx.status === 'draft') {
    throw new AppError(409, 'لا يمكن صرف وصفة لم يتم إصدارها بعد', 'PRESCRIPTION_NOT_ACTIONABLE');
  }
  if (rx.status === 'dispensed') {
    throw new AppError(409, 'تم صرف هذه الوصفة بالكامل بالفعل', 'PRESCRIPTION_NOT_ACTIONABLE');
  }

  /* Map requested lines onto prescription items + friendly pre-check
     (the atomic guard remains authoritative against races) */
  const itemById = new Map<string, any>();
  for (const it of rx.items || []) itemById.set(String(it._id), it);

  const planned = input.lines.map((line) => {
    const item = itemById.get(String(line.itemId));
    if (!item) {
      throw new AppError(400, 'أحد الأصناف المطلوب صرفها غير موجود في الوصفة', 'ITEM_NOT_IN_PRESCRIPTION');
    }
    const remaining = item.remainingQuantity ?? item.quantity;
    if (Number(line.quantity) > remaining) {
      throw new AppError(
        409,
        `الكمية المطلوبة من "${item.medication}" تتجاوز المتبقي (${remaining})`,
        'DISPENSE_QUANTITY_EXCEEDED'
      );
    }
    return { item, qty: Math.floor(Number(line.quantity)), itemId: toOid(String(item._id)) };
  });

  /* Duplicate itemId in one request would double-decrement — reject early */
  const seen = new Set<string>();
  for (const p of planned) {
    if (seen.has(String(p.itemId))) {
      throw new AppError(400, 'لا يمكن طلب نفس الصنف مرتين في عملية واحدة', 'DUPLICATE_LINE');
    }
    seen.add(String(p.itemId));
  }

  const rxId = toOid(String(rx._id));
  const appliedRestorations: Array<{ itemId: Types.ObjectId; quantity: number }> = [];
  let appliedIndex = -1;

  try {
    for (const p of planned) {
      appliedIndex += 1;
      const newRemaining = await atomicDecrementItem(
        rxId,
        p.itemId,
        p.qty,
        ['issued', 'partially_dispensed']
      );
      if (newRemaining === null) {
        throw new AppError(
          409,
          `تعارض في الصرف: الكمية المتاحة من "${p.item.medication}" تغيرت للتو`,
          'DISPENSING_CONFLICT'
        );
      }
      appliedRestorations.push({ itemId: p.itemId, quantity: p.qty });
    }
  } catch (err) {
    /* Compensating restore keeps the prescription consistent mid-order */
    if (appliedRestorations.length > 0) {
      await atomicRestoreItems(rxId, appliedRestorations);
      await rederiveStatusAfterRestore(rxId);
    }
    throw err;
  }

  /* Fresh read for accurate remainingAfter snapshots */
  const freshRx = (await Prescription.findById(rx._id).lean()) as any;
  const dispensingItems = planned.map((p) => {
    const freshItem = (freshRx.items || []).find(
      (i: any) => String(i._id) === String(p.itemId)
    );
    const remainingNow =
      freshItem?.remainingQuantity ?? p.item.remainingQuantity - p.qty;
    return {
      prescriptionItemId: p.itemId,
      ...(itemById.get(String(p.itemId)).medicationId
        ? { medicationId: itemById.get(String(p.itemId)).medicationId }
        : {}),
      snapshot: {
        medication: p.item.medication,
        ...(p.item.snapshot ? { ...p.item.snapshot } : {}),
      },
      prescribedQuantity: p.item.quantity,
      dispensedQuantity: p.qty,
      remainingAfter: remainingNow,
    };
  });

  const created = await Dispensing.create({
    prescriptionId: rx._id,
    patientId: rx.patient,
    ...(input.branchId ? { branch: input.branchId } : {}),
    items: dispensingItems,
    dispensedBy: input.pharmacistUserId,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    notes: input.notes ? String(input.notes).trim().slice(0, 1000) : undefined,
    status: 'completed',
    completedAt: new Date(),
  });

  /* Phase 9: Inventory integration — best-effort, never blocks dispensing */
  const stockAllocations: Array<{ batchId: Types.ObjectId; batchNumber: string; quantity: number; unitCost?: number }> = [];
  const mainWarehouse = await Warehouse.findOne({ type: 'pharmacy', isActive: true });

  if (mainWarehouse) {
    const deducted: Array<{ itemId: string; warehouseId: string; qty: number }> = [];

    try {
      for (const item of rx.items || []) {
        if (!(item as any).medicationId) continue;

        const invItem = await InventoryItem.findOne({ medicineRef: (item as any).medicationId, isActive: true });
        if (!invItem) continue;

        const line = dispensingItems.find(
          (d) => String(d.prescriptionItemId) === String(item._id)
        );
        const dispensedQty = line?.dispensedQuantity || 0;
        if (dispensedQty <= 0) continue;

        const result = await deductStock({
          type: 'DISPENSE',
          item: String(invItem._id),
          warehouse: String(mainWarehouse._id),
          quantity: dispensedQty,
          referenceType: 'Dispensing',
          referenceId: String(created._id),
          performedBy: input.pharmacistUserId,
        });

        deducted.push({
          itemId: String(invItem._id),
          warehouseId: String(mainWarehouse._id),
          qty: dispensedQty,
        });

        for (const alloc of result.batchAllocations) {
          stockAllocations.push({
            batchId: new Types.ObjectId(alloc.batchId),
            batchNumber: alloc.batchNumber,
            quantity: alloc.quantity,
            unitCost: alloc.unitCost,
          });
        }
      }

      if (stockAllocations.length > 0) {
        created.stockAllocations = stockAllocations as any;
        await created.save();
      }
    } catch (inventoryError) {
      for (const d of deducted) {
        try {
          await receiveStock({
            type: 'RETURN',
            item: d.itemId,
            warehouse: d.warehouseId,
            quantity: d.qty,
            unitCost: 0,
            referenceType: 'Dispensing',
            referenceId: String(created._id),
            reason: 'تعويض — فشل خصم المخزون',
            performedBy: input.pharmacistUserId,
          });
        } catch { /* best effort compensation */ }
      }
      console.error('[DISPENSING] Inventory deduction failed, compensated:', inventoryError);
    }
  }

  return { dispensing: created, duplicate: false };
}

/* ======================= CANCEL DISPENSING ============================ */

export async function cancelDispensing(input: {
  dispensingId: string;
  userId: string;
  reason?: string;
}): Promise<{ dispensing: IDispensingDocument; prescription: IPrescriptionDocument | null }> {
  const record = await Dispensing.findById(input.dispensingId);
  if (!record) throw new AppError(404, 'عملية الصرف غير موجودة', 'DISPENSING_NOT_FOUND');
  if (record.status === 'cancelled') {
    throw new AppError(409, 'تم إلغاء عملية الصرف هذه مسبقًا', 'DISPENSING_ALREADY_CANCELLED');
  }

  const rxId = toOid(String(record.prescriptionId));

  /* Guarded withdrawal: only while the prescription is still in an active
     state — once replaced/cancelled downstream, corrections stop here */
  const rxBefore = await Prescription.findById(record.prescriptionId);
  if (!rxBefore) throw new AppError(404, 'الوصفة المرتبطة غير موجودة', 'PRESCRIPTION_NOT_FOUND');
  if (rxBefore.status === 'cancelled') {
    throw new AppError(409, 'لا يمكن تعديل عملية صرف لوصفة ملغاة', 'PRESCRIPTION_NOT_ACTIONABLE');
  }
  if (rxBefore.status === 'draft') {
    throw new AppError(409, 'حالة الوصفة المرتبطة غير صالحة للتصحيح', 'PRESCRIPTION_NOT_ACTIONABLE');
  }

  const restorations = (record.items || []).map((i) => ({
    itemId: i.prescriptionItemId,
    quantity: i.dispensedQuantity,
  }));

  await atomicRestoreItems(rxId, restorations);
  const prescription = await rederiveStatusAfterRestore(rxId);

  record.status = 'cancelled';
  record.cancelledAt = new Date();
  record.cancelledBy = input.userId as any;
  if (input.reason && String(input.reason).trim()) {
    record.cancelReason = String(input.reason).trim().slice(0, 500);
  }
  await record.save();

  return { dispensing: record, prescription };
}

export default { dispensePrescription, cancelDispensing };
