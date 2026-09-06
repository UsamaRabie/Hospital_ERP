import mongoose from 'mongoose';
import Ward, { WardType, IWardDocument } from '../models/Ward';
import Room, { RoomType, RoomStatus, IRoomDocument } from '../models/Room';
import Bed, { BedStatus, BedType, IBedDocument } from '../models/Bed';
import Branch from '../models/Branch';
import InpatientAdmission from '../models/InpatientAdmission';
import { AppError } from './invoiceService';
import { logAudit } from './auditService';
import { parsePagination, paginationMeta } from '../utils/pagination';
import { ActorContext } from './inpatientDto';
import type { AuthRequest } from '../types';

/* ============================================================
 * Phase 16 — Ward / Room / Bed catalogue + bed availability.
 *
 * Cross-tenant integrity: a Bed's branch must equal its Room's branch,
 * which must equal the Ward's branch. The service enforces this on every
 * cascade create/update so a bed can never straddle tenants even if a
 * client passes mismatched refs.
 * ============================================================ */

const WARD_TYPES: WardType[] = ['general', 'surgical', 'medical', 'icu', 'ccu', 'pediatric', 'maternity', 'isolation', 'emergency', 'other'];
const ROOM_TYPES: RoomType[] = ['private', 'semi_private', 'double', 'multiple', 'icu', 'isolation', 'suite', 'other'];
const ROOM_STATUSES: RoomStatus[] = ['available', 'occupied', 'maintenance', 'blocked', 'inactive'];
const BED_STATUSES: BedStatus[] = ['available', 'reserved', 'occupied', 'maintenance', 'blocked', 'inactive'];
const BED_TYPES: BedType[] = ['standard', 'icu', 'isolation', 'pediatric', 'maternity', 'bariatric', 'other'];

function isValidId(v: unknown): v is string {
  return typeof v === 'string' && mongoose.isValidObjectId(v);
}

async function requireBranch(id: string) {
  const branch = await Branch.findById(id).lean();
  if (!branch) throw new AppError(400, 'الفرع غير موجود', 'BRANCH_NOT_FOUND');
  if (branch.isActive === false) throw new AppError(400, 'الفرع غير نشط', 'BRANCH_INACTIVE');
  return branch;
}

/* ---------------------- WARD ---------------------- */

export interface CreateWardPayload {
  wardCode: string;
  name: string;
  nameAr?: string;
  branch: string;
  department?: string;
  wardType?: WardType;
  floor?: number;
  genderPolicy?: 'mixed' | 'male' | 'female';
  active?: boolean;
  notes?: string;
}

export async function createWard(req: AuthRequest, actor: ActorContext, payload: CreateWardPayload) {
  await requireBranch(String(payload.branch));
  const wardCode = String(payload.wardCode || '').trim().toUpperCase();
  if (!wardCode) throw new AppError(400, 'رمز الجناح مطلوب', 'WARD_CODE_REQUIRED');
  if (!String(payload.name || '').trim()) throw new AppError(400, 'اسم الجناح مطلوب', 'WARD_NAME_REQUIRED');
  if (payload.department && !isValidId(payload.department)) throw new AppError(400, 'معرف القسم غير صالح', 'INVALID_DEPARTMENT');

  const exist = await Ward.findOne({ branch: payload.branch, wardCode }).lean();
  if (exist) throw new AppError(409, 'رمز الجناح مستخدم مسبقاً في هذا الفرع', 'WARD_CODE_EXISTS');

  const doc = await Ward.create({
    wardCode,
    name: String(payload.name).trim(),
    nameAr: payload.nameAr,
    branch: payload.branch,
    department: payload.department && isValidId(payload.department) ? payload.department : undefined,
    wardType: payload.wardType && WARD_TYPES.includes(payload.wardType) ? payload.wardType : 'general',
    floor: payload.floor,
    genderPolicy: payload.genderPolicy ?? 'mixed',
    active: payload.active !== false,
    notes: payload.notes,
    createdBy: actor.id,
  });
  await logAudit(req, { action: 'inpatient.ward.created', resource: 'Ward', resourceId: String(doc._id), metadata: { wardCode, branch: String(payload.branch) } });
  return doc;
}

export async function updateWard(req: AuthRequest, actor: ActorContext, id: string, payload: Record<string, unknown>) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const ward = await Ward.findById(id);
  if (!ward) throw new AppError(404, 'الجناح غير موجود', 'WARD_NOT_FOUND');
  const set: Record<string, unknown> = { updatedBy: actor.id };
  if (payload.name && String(payload.name).trim()) set.name = String(payload.name).trim();
  if (payload.nameAr !== undefined) set.nameAr = payload.nameAr;
  if (payload.wardType && WARD_TYPES.includes(payload.wardType as WardType)) set.wardType = payload.wardType;
  if (payload.floor !== undefined) set.floor = payload.floor;
  if (payload.genderPolicy !== undefined) set.genderPolicy = payload.genderPolicy;
  if (payload.department !== undefined) {
    if (payload.department === '' || payload.department === null) set.department = null;
    else if (isValidId(payload.department)) set.department = payload.department;
  }
  if (payload.notes !== undefined) set.notes = payload.notes;
  const updated = await Ward.findByIdAndUpdate(id, { $set: set }, { new: true });
  await logAudit(req, { action: 'inpatient.ward.updated', resource: 'Ward', resourceId: id, metadata: { wardCode: ward.wardCode } });
  return updated;
}

export async function setWardActive(req: AuthRequest, actor: ActorContext, id: string, active: boolean) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const ward = await Ward.findById(id);
  if (!ward) throw new AppError(404, 'الجناح غير موجود', 'WARD_NOT_FOUND');
  const roomCnt = await Room.countDocuments({ ward: id, active: true });
  if (!active && roomCnt > 0) throw new AppError(409, 'لا يمكن إلغاء تفعيل جناح يحتوي غرفاً نشطة', 'WARD_HAS_ACTIVE_ROOMS');
  const updated = await Ward.findByIdAndUpdate(id, { $set: { active, updatedBy: actor.id } }, { new: true });
  await logAudit(req, { action: 'inpatient.ward.status', resource: 'Ward', resourceId: id, metadata: { active } });
  return updated;
}

export async function listWards(query: Record<string, unknown>, filters: { branch?: string; active?: string; wardType?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.branch && isValidId(filters.branch)) filter.branch = filters.branch;
  if (filters.active !== undefined) filter.active = filters.active === 'true';
  if (filters.wardType && WARD_TYPES.includes(filters.wardType as WardType)) filter.wardType = filters.wardType;
  const [docs, total] = await Promise.all([
    Ward.find(filter).sort({ branch: 1, wardCode: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Ward.countDocuments(filter),
  ]);
  const populated: Array<Record<string, unknown>> = await Promise.all(
    docs.map(async (w): Promise<Record<string, unknown>> => {
      const roomCount = await Room.countDocuments({ ward: w._id });
      const activeRoomCount = await Room.countDocuments({ ward: w._id, active: true });
      return { ...(w as unknown as Record<string, unknown>), stats: { roomCount, activeRoomCount } };
    })
  );
  return { items: populated, pagination: paginationMeta(pagination, total) };
}

export async function getWard(id: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const ward = await Ward.findById(id).populate('branch', 'name').populate('department', 'name').lean();
  if (!ward) throw new AppError(404, 'الجناح غير موجود', 'WARD_NOT_FOUND');
  const [roomCount, activeRoomCount] = await Promise.all([
    Room.countDocuments({ ward: id }),
    Room.countDocuments({ ward: id, active: true }),
  ]);
  return { ...(ward as unknown as Record<string, unknown>), stats: { roomCount, activeRoomCount } };
}

/* ---------------------- ROOM ---------------------- */

export interface CreateRoomPayload {
  roomNumber: string;
  name?: string;
  ward: string;
  floor?: number;
  roomType?: RoomType;
  capacity: number;
  genderPolicy?: 'mixed' | 'male' | 'female';
  status?: RoomStatus;
  active?: boolean;
  notes?: string;
}

export async function createRoom(req: AuthRequest, actor: ActorContext, payload: CreateRoomPayload) {
  const ward = await Ward.findById(String(payload.ward));
  if (!ward) throw new AppError(400, 'الجناح غير موجود', 'WARD_NOT_FOUND');
  const roomNumber = String(payload.roomNumber || '').trim().toUpperCase();
  if (!roomNumber) throw new AppError(400, 'رقم الغرفة مطلوب', 'ROOM_NUMBER_REQUIRED');
  if (!Number.isFinite(payload.capacity) || payload.capacity < 1 || payload.capacity > 200) {
    throw new AppError(400, 'سعة الغرفة بين 1 و 200', 'ROOM_CAPACITY_OUT_OF_RANGE');
  }
  const exist = await Room.findOne({ ward: payload.ward, roomNumber }).lean();
  if (exist) throw new AppError(409, 'رقم الغرفة مستخدم مسبقاً في هذا الجناح', 'ROOM_NUMBER_EXISTS');

  const doc = await Room.create({
    roomNumber,
    name: payload.name,
    ward: ward._id,
    branch: ward.branch,
    floor: payload.floor,
    roomType: payload.roomType && ROOM_TYPES.includes(payload.roomType) ? payload.roomType : 'multiple',
    capacity: payload.capacity,
    genderPolicy: payload.genderPolicy ?? ward.genderPolicy ?? 'mixed',
    status: payload.status && ROOM_STATUSES.includes(payload.status) ? payload.status : 'available',
    active: payload.active !== false,
    notes: payload.notes,
    createdBy: actor.id,
  });
  await logAudit(req, { action: 'inpatient.room.created', resource: 'Room', resourceId: String(doc._id), metadata: { roomNumber, ward: String(ward._id) } });
  return doc;
}

export async function updateRoom(req: AuthRequest, actor: ActorContext, id: string, payload: Record<string, unknown>) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const room = await Room.findById(id);
  if (!room) throw new AppError(404, 'الغرفة غير موجودة', 'ROOM_NOT_FOUND');
  const set: Record<string, unknown> = { updatedBy: actor.id };
  if (payload.name !== undefined) set.name = payload.name;
  if (payload.floor !== undefined) set.floor = payload.floor;
  if (payload.roomType && ROOM_TYPES.includes(payload.roomType as RoomType)) set.roomType = payload.roomType;
  if (payload.capacity !== undefined) {
    const c = Number(payload.capacity);
    if (!Number.isFinite(c) || c < 1 || c > 200) throw new AppError(400, 'سعة الغرفة بين 1 و 200', 'ROOM_CAPACITY_OUT_OF_RANGE');
    const bedCnt = await Bed.countDocuments({ room: id, active: true });
    if (c < bedCnt) throw new AppError(409, 'لا يمكن تقليص السعة دون عدد الأسرّة النشطة', 'ROOM_CAPACITY_TOO_LOW');
    set.capacity = c;
  }
  if (payload.genderPolicy !== undefined) set.genderPolicy = payload.genderPolicy;
  if (payload.notes !== undefined) set.notes = payload.notes;
  const updated = await Room.findByIdAndUpdate(id, { $set: set }, { new: true });
  await logAudit(req, { action: 'inpatient.room.updated', resource: 'Room', resourceId: id, metadata: { roomNumber: room.roomNumber } });
  return updated;
}

export async function setRoomStatus(req: AuthRequest, actor: ActorContext, id: string, status: RoomStatus) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  if (!ROOM_STATUSES.includes(status)) throw new AppError(400, 'حالة غرفة غير صحيحة', 'INVALID_ROOM_STATUS');
  const room = await Room.findById(id);
  if (!room) throw new AppError(404, 'الغرفة غير موجودة', 'ROOM_NOT_FOUND');
  if (status === 'maintenance' || status === 'blocked' || status === 'inactive') {
    const occupiedBed = await Bed.countDocuments({ room: id, currentAdmission: { $ne: null } });
    if (occupiedBed > 0) throw new AppError(409, 'لا يمكن تعطيل غرفة بها سرير مخصص', 'ROOM_HAS_OCCUPIED_BED');
  }
  const updated = await Room.findByIdAndUpdate(id, { $set: { status, updatedBy: actor.id } }, { new: true });
  await logAudit(req, { action: 'inpatient.room.status', resource: 'Room', resourceId: id, metadata: { status } });
  return updated;
}

export async function listRooms(query: Record<string, unknown>, filters: { ward?: string; branch?: string; status?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.ward && isValidId(filters.ward)) filter.ward = filters.ward;
  if (filters.branch && isValidId(filters.branch)) filter.branch = filters.branch;
  if (filters.status && ROOM_STATUSES.includes(filters.status as RoomStatus)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    Room.find(filter).populate('ward', 'wardCode name').sort({ ward: 1, roomNumber: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Room.countDocuments(filter),
  ]);
  const populated: Array<Record<string, unknown>> = await Promise.all(
    docs.map(async (r): Promise<Record<string, unknown>> => ({
      ...(r as unknown as Record<string, unknown>),
      stats: {
        bedCount: await Bed.countDocuments({ room: r._id }),
        occupiedBeds: await Bed.countDocuments({ room: r._id, currentAdmission: { $ne: null } }),
      },
    }))
  );
  return { items: populated, pagination: paginationMeta(pagination, total) };
}

/* ---------------------- BED ---------------------- */

export interface CreateBedPayload {
  bedNumber: string;
  room: string;
  bedType?: BedType;
  status?: BedStatus;
  active?: boolean;
  maintenanceReason?: string;
  notes?: string;
}

export async function createBed(req: AuthRequest, actor: ActorContext, payload: CreateBedPayload) {
  const room = await Room.findById(String(payload.room));
  if (!room) throw new AppError(400, 'الغرفة غير موجودة', 'ROOM_NOT_FOUND');
  const bedNumber = String(payload.bedNumber || '').trim().toUpperCase();
  if (!bedNumber) throw new AppError(400, 'رقم السرير مطلوب', 'BED_NUMBER_REQUIRED');
  const exist = await Bed.findOne({ room: payload.room, bedNumber }).lean();
  if (exist) throw new AppError(409, 'رقم السرير مستخدم مسبقاً في هذه الغرفة', 'BED_NUMBER_EXISTS');

  const bedCnt = await Bed.countDocuments({ room: payload.room, active: true });
  if (bedCnt >= room.capacity) throw new AppError(409, 'اكتملت سعة الغرفة', 'ROOM_CAPACITY_EXCEEDED');
  const status = payload.status && BED_STATUSES.includes(payload.status) ? payload.status : 'available';
  if ((status === 'occupied' || status === 'reserved') && !payload.active) {
    throw new AppError(400, 'لا يمكن إنشاء سرير محجوز/مشغول بحالة غير نشطة', 'INVALID_BED_STATE');
  }

  const doc = await Bed.create({
    bedNumber,
    room: room._id,
    ward: room.ward,
    branch: room.branch,
    bedType: payload.bedType && BED_TYPES.includes(payload.bedType) ? payload.bedType : 'standard',
    status,
    active: payload.active !== false,
    maintenanceReason: payload.maintenanceReason,
    notes: payload.notes,
    createdBy: actor.id,
  });
  await logAudit(req, { action: 'inpatient.bed.created', resource: 'Bed', resourceId: String(doc._id), metadata: { bedNumber, room: String(room._id) } });
  return doc;
}

export async function updateBed(req: AuthRequest, actor: ActorContext, id: string, payload: Record<string, unknown>) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  const bed = await Bed.findById(id);
  if (!bed) throw new AppError(404, 'السرير غير موجود', 'BED_NOT_FOUND');
  const set: Record<string, unknown> = { updatedBy: actor.id };
  if (payload.bedType && BED_TYPES.includes(payload.bedType as BedType)) set.bedType = payload.bedType;
  if (payload.notes !== undefined) set.notes = payload.notes;
  if (payload.maintenanceReason !== undefined) set.maintenanceReason = payload.maintenanceReason;
  const updated = await Bed.findByIdAndUpdate(id, { $set: set }, { new: true });
  await logAudit(req, { action: 'inpatient.bed.updated', resource: 'Bed', resourceId: id, metadata: { bedNumber: bed.bedNumber } });
  return updated;
}

export async function setBedStatus(req: AuthRequest, actor: ActorContext, id: string, status: BedStatus, maintenanceReason?: string) {
  if (!isValidId(id)) throw new AppError(400, 'معرف غير صالح', 'INVALID_ID');
  if (!BED_STATUSES.includes(status)) throw new AppError(400, 'حالة سرير غير صحيحة', 'INVALID_BED_STATUS');
  const bed = await Bed.findById(id);
  if (!bed) throw new AppError(404, 'السرير غير موجود', 'BED_NOT_FOUND');
  if (['occupied', 'reserved', 'maintenance', 'blocked', 'inactive'].includes(status) && bed.currentAdmission) {
    throw new AppError(409, 'لا يمكن تغيير حالة سرير عليه مريض مخصص', 'BED_HAS_ACTIVE_ADMISSION');
  }
  if (status === 'inactive' && bed.currentAdmission) {
    throw new AppError(409, 'لا يمكن إلغاء تفعيل سرير مخصص', 'BED_HAS_ACTIVE_ADMISSION');
  }
  const set: Record<string, unknown> = { status, updatedBy: actor.id };
  if (status === 'maintenance') set.maintenanceReason = String(maintenanceReason || '').trim() || 'صيانة';
  else if (status === 'available') set.maintenanceReason = null;
  const updated = await Bed.findByIdAndUpdate(id, { $set: set }, { new: true });
  await logAudit(req, { action: 'inpatient.bed.status', resource: 'Bed', resourceId: id, metadata: { status } });
  return updated;
}

export async function listBeds(query: Record<string, unknown>, filters: { room?: string; ward?: string; branch?: string; status?: string }) {
  const pagination = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (filters.room && isValidId(filters.room)) filter.room = filters.room;
  if (filters.ward && isValidId(filters.ward)) filter.ward = filters.ward;
  if (filters.branch && isValidId(filters.branch)) filter.branch = filters.branch;
  if (filters.status && BED_STATUSES.includes(filters.status as BedStatus)) filter.status = filters.status;
  const [docs, total] = await Promise.all([
    Bed.find(filter).populate('room', 'roomNumber roomType capacity').populate('ward', 'wardCode name').sort({ ward: 1, room: 1, bedNumber: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
    Bed.countDocuments(filter),
  ]);
  return { items: docs, pagination: paginationMeta(pagination, total) };
}

/* ---------------------- BED AVAILABILITY BOARD ---------------------- */

/**
 * Availability bundle per ward: total/occupied/available/maintenance beds and
 * the free-beds rollup required by the front-end occupancy board. Always
 * treats beds with an active admission as occupied regardless of status field.
 */
export async function bedAvailabilityBoard(filters: { branch?: string; ward?: string; bedType?: string }) {
  const wardFilter: Record<string, unknown> = {};
  if (filters.branch && isValidId(filters.branch)) wardFilter.branch = filters.branch;
  if (filters.ward && isValidId(filters.ward)) wardFilter._id = filters.ward;

  const wards = await Ward.find(wardFilter).lean();
  const board: Array<Record<string, unknown>> = [];

  for (const ward of wards) {
    const roomFilter: Record<string, unknown> = { ward: ward._id, active: true };
    const rooms = await Room.find(roomFilter).sort({ roomNumber: 1 }).lean();
    let totalBeds = 0;
    let availableBeds = 0;
    let occupiedBeds = 0;
    let maintenanceBeds = 0;
    const roomsDetail = [];

    for (const room of rooms) {
      const bedFilter: Record<string, unknown> = { room: room._id, active: true };
      if (filters.bedType && BED_TYPES.includes(filters.bedType as BedType)) bedFilter.bedType = filters.bedType;
      const beds = await Bed.find(bedFilter).sort({ bedNumber: 1 }).lean();
      totalBeds += beds.length;
      let roomOcc = 0;
      const bedRows = beds.map((b) => {
        const isOccupied = !!b.currentAdmission || b.status === 'occupied';
        occupiedBeds += isOccupied ? 1 : 0;
        roomOcc += isOccupied ? 1 : 0;
        if (!isOccupied && (b.status === 'maintenance' || b.status === 'blocked' || b.status === 'inactive')) maintenanceBeds += 1;
        else if (!isOccupied) availableBeds += 1;
        return { id: b._id, bedNumber: b.bedNumber, bedType: b.bedType, status: isOccupied ? 'occupied' : b.status, currentAdmission: b.currentAdmission };
      });
      roomsDetail.push({ id: room._id, roomNumber: room.roomNumber, roomType: room.roomType, capacity: room.capacity, beds: bedRows, occupied: roomOcc });
    }
    board.push({
      id: ward._id,
      wardCode: ward.wardCode,
      name: ward.name,
      nameAr: ward.nameAr,
      wardType: ward.wardType,
      floor: ward.floor,
      genderPolicy: ward.genderPolicy,
      active: ward.active,
      stats: { totalBeds, availableBeds, occupiedBeds, maintenanceBeds },
      rooms: roomsDetail,
    });
  }
  return board;
}

export { isValidId };
