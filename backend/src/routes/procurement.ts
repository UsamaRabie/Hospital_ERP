import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { PERMISSIONS } from '../constants/permissions';
import { protect, requireAnyPermission, requirePermission } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as procurementService from '../services/procurementService';

const router = Router();
router.use(protect);

const idParam = param('id').isMongoId().withMessage('معرف غير صالح');

/* ==================== SUPPLIERS ==================== */
router.post(
  '/suppliers',
  requirePermission(PERMISSIONS.SUPPLIER_MANAGE),
  validate([
    body('name').isString().trim().isLength({ min: 1, max: 120 }).withMessage('اسم المورد مطلوب'),
    body('contactPerson').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('بريد غير صالح'),
    body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
    body('address').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
    body('gstNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
    body('paymentTerms').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('rating').optional({ values: 'falsy' }).isFloat({ min: 1, max: 5 }).withMessage('التقييم بين 1 و 5'),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createSupplier(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/suppliers',
  requirePermission(PERMISSIONS.SUPPLIER_VIEW),
  validate([
    query('isActive').optional({ values: 'falsy' }).isBoolean().toBoolean(),
    query('search').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { isActive, search } = req.query;
    const result = await procurementService.listSuppliers({
      isActive: isActive !== undefined ? String(isActive) === 'true' : undefined,
      search: search as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/suppliers/:id',
  requirePermission(PERMISSIONS.SUPPLIER_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getSupplier(req.params.id);
    res.json({ data: result });
  }
);

router.put(
  '/suppliers/:id',
  requirePermission(PERMISSIONS.SUPPLIER_MANAGE),
  validate([
    idParam,
    body('name').optional({ values: 'falsy' }).isString().trim().isLength({ min: 1, max: 120 }),
    body('contactPerson').optional({ values: 'falsy' }).isString().trim().isLength({ max: 100 }),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('بريد غير صالح'),
    body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
    body('address').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
    body('gstNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 30 }),
    body('paymentTerms').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
    body('rating').optional({ values: 'falsy' }).isFloat({ min: 1, max: 5 }).withMessage('التقييم بين 1 و 5'),
    body('isActive').optional({ values: 'falsy' }).isBoolean(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.updateSupplier(req.params.id, req.body, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/suppliers/:id/toggle-active',
  requirePermission(PERMISSIONS.SUPPLIER_MANAGE),
  validate([idParam, body('isActive').isBoolean().withMessage('حالة التفعيل مطلوبة')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.toggleSupplierActive(
      req.params.id,
      req.body.isActive,
      req as any
    );
    res.json({ data: result });
  }
);

router.get(
  '/suppliers/:id/performance',
  requirePermission(PERMISSIONS.SUPPLIER_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getSupplierPerformance(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== PURCHASE REQUESTS ==================== */
router.post(
  '/purchase-requests',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_REQUEST),
  validate([
    body('lines').isArray({ min: 1 }).withMessage('يجب أن يحتوي على بنود واحدة على الأقل'),
    body('lines.*.item').isMongoId().withMessage('معرف العنصر غير صالح'),
    body('lines.*.quantity').isInt({ min: 1 }).withMessage('الكمية يجب أن تكون عددًا صحيحًا موجبًا').toInt(),
    body('lines.*.unitCost').isFloat({ min: 0 }).withMessage('السعر غير صالح').toFloat(),
    body('lines.*.urgency').optional({ values: 'falsy' }).isIn(['routine', 'urgent', 'critical']),
    body('lines.*.description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('lines.*.notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('warehouse').isMongoId().withMessage('معرف المستودع غير صالح'),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createPR(
      { lines: req.body.lines, requestedBy: (req as any).user.id, warehouse: req.body.warehouse, notes: req.body.notes },
      req as any
    );
    res.status(201).json({ data: result });
  }
);

router.patch(
  '/purchase-requests/:id/submit',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_REQUEST),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.submitPR(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-requests/:id/approve',
  requirePermission(PERMISSIONS.PROCUREMENT_APPROVE_REQUEST),
  validate([idParam, body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 })]),
  async (req: Request, res: Response) => {
    const result = await procurementService.approvePR(
      req.params.id,
      (req as any).user.id,
      req.body.notes,
      req as any
    );
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-requests/:id/reject',
  requirePermission(PERMISSIONS.PROCUREMENT_APPROVE_REQUEST),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الرفض مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.rejectPR(
      req.params.id,
      (req as any).user.id,
      req.body.reason,
      req as any
    );
    res.json({ data: result });
  }
);

router.get(
  '/purchase-requests',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('requestedBy').optional({ values: 'falsy' }).isMongoId(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { status, requestedBy } = req.query;
    const result = await procurementService.listPRs({
      status: status as string | undefined,
      requestedBy: requestedBy as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/purchase-requests/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getPR(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== PURCHASE ORDERS ==================== */
router.post(
  '/purchase-orders',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_PO),
  validate([
    body('supplierId').isMongoId().withMessage('معرف المورد غير صالح'),
    body('warehouse').isMongoId().withMessage('معرف المستودع غير صالح'),
    body('lines').isArray({ min: 1 }).withMessage('يجب أن يحتوي على بنود واحدة على الأقل'),
    body('lines.*.item').isMongoId().withMessage('معرف العنصر غير صالح'),
    body('lines.*.quantity').isInt({ min: 1 }).withMessage('الكمية يجب أن تكون عددًا صحيحًا موجبًا').toInt(),
    body('lines.*.unitCost').isFloat({ min: 0 }).withMessage('السعر غير صالح').toFloat(),
    body('lines.*.gst').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('ضريبة غير صالحة').toFloat(),
    body('lines.*.description').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('lines.*.notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
    body('expectedDeliveryDate').optional({ values: 'falsy' }).isISO8601(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createPO(
      {
        supplierId: req.body.supplierId,
        lines: req.body.lines,
        requestedBy: (req as any).user.id,
        warehouse: req.body.warehouse,
        notes: req.body.notes,
        expectedDeliveryDate: req.body.expectedDeliveryDate,
      },
      req as any
    );
    res.status(201).json({ data: result });
  }
);

router.patch(
  '/purchase-orders/:id/issue',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_PO),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.issuePO(req.params.id, (req as any).user.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-orders/:id/cancel',
  requirePermission(PERMISSIONS.PROCUREMENT_CANCEL),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.cancelPO(
      req.params.id,
      (req as any).user.id,
      req.body.reason,
      req as any
    );
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-orders/:id/close',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_PO),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.closePO(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.get(
  '/purchase-orders',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('supplierId').optional({ values: 'falsy' }).isMongoId(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { status, supplierId } = req.query;
    const result = await procurementService.listPOs({
      status: status as string | undefined,
      supplierId: supplierId as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/purchase-orders/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getPO(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== GOODS RECEIPTS ==================== */
router.post(
  '/goods-receipts',
  requirePermission(PERMISSIONS.PROCUREMENT_RECEIVE),
  validate([
    body('poId').isMongoId().withMessage('معرف أمر الشراء غير صالح'),
    body('lines').isArray({ min: 1 }).withMessage('يجب أن يحتوي على بنود واحدة على الأقل'),
    body('lines.*.poLineId').isString().trim().isLength({ min: 1 }).withMessage('معرف بند أمر الشراء مطلوب'),
    body('lines.*.batchNumber').optional({ values: 'falsy' }).isString().trim().isLength({ max: 50 }),
    body('lines.*.expiryDate').optional({ values: 'falsy' }).isISO8601(),
    body('lines.*.quantityReceived').isInt({ min: 0 }).withMessage('الكمية المستلمة مطلوبة').toInt(),
    body('lines.*.quantityAccepted').isInt({ min: 0 }).withMessage('الكمية المقبولة مطلوبة').toInt(),
    body('lines.*.quantityRejected').isInt({ min: 0 }).withMessage('الكمية المرفوضة مطلوبة').toInt(),
    body('lines.*.unitCost').isFloat({ min: 0 }).withMessage('السعر غير صالح').toFloat(),
    body('lines.*.inspectionStatus').optional({ values: 'falsy' }).isIn(['pending', 'accepted', 'rejected']),
    body('lines.*.notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
    body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createGRN(
      {
        poId: req.body.poId,
        lines: req.body.lines,
        receivedBy: (req as any).user.id,
        notes: req.body.notes,
      },
      req as any
    );
    res.status(201).json({ data: result });
  }
);

router.patch(
  '/goods-receipts/:id/post',
  requirePermission(PERMISSIONS.PROCUREMENT_RECEIVE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.postGRN(req.params.id, (req as any).user.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/goods-receipts/:id/cancel',
  requirePermission(PERMISSIONS.PROCUREMENT_RECEIVE),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.cancelGRN(
      req.params.id,
      (req as any).user.id,
      req.body.reason,
      req as any
    );
    res.json({ data: result });
  }
);

router.get(
  '/goods-receipts',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([
    query('poId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const { poId, status } = req.query;
    const result = await procurementService.listGRNs({
      poId: poId as string | undefined,
      status: status as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/goods-receipts/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getGRN(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== RFQs ==================== */
router.post(
  '/rfqs',
  requirePermission(PERMISSIONS.PROCUREMENT_MANAGE_RFQ),
  validate([
    body('title').isString().trim().isLength({ min: 1, max: 200 }).withMessage('عنوان طلب عرض الأسعار مطلوب'),
    body('responseDeadline').isISO8601().withMessage('موعد الاستجابة مطلوب'),
    body('items').isArray({ min: 1 }).withMessage('يجب أن يحتوي على بنود واحدة على الأقل'),
    body('items.*.inventoryItem').isMongoId().withMessage('معرف العنصر غير صالح'),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('الكمية مطلوبة').toInt(),
    body('items.*.targetPrice').optional({ values: 'falsy' }).isFloat({ min: 0 }).toFloat(),
    body('purchaseRequestIds').optional({ values: 'falsy' }).isArray(),
    body('supplierIds').optional({ values: 'falsy' }).isArray(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createRFQ(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/rfqs',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('branch').optional({ values: 'falsy' }).isMongoId(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.listRFQs({
      status: req.query.status as string | undefined,
      branch: req.query.branch as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/rfqs/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getRFQ(req.params.id);
    res.json({ data: result });
  }
);

router.patch(
  '/rfqs/:id/issue',
  requirePermission(PERMISSIONS.PROCUREMENT_ISSUE_RFQ),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.issueRFQ(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/rfqs/:id/cancel',
  requirePermission(PERMISSIONS.PROCUREMENT_MANAGE_RFQ),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.cancelRFQ(req.params.id, req.body.reason, req as any);
    res.json({ data: result });
  }
);

router.post(
  '/rfqs/:id/suppliers',
  requirePermission(PERMISSIONS.PROCUREMENT_MANAGE_RFQ),
  validate([idParam, body('supplierId').isMongoId().withMessage('معرف المورد غير صالح')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.addSupplierToRFQ(req.params.id, req.body.supplierId, req as any);
    res.json({ data: result });
  }
);

router.delete(
  '/rfqs/:id/suppliers/:supplierId',
  requirePermission(PERMISSIONS.PROCUREMENT_MANAGE_RFQ),
  validate([idParam, param('supplierId').isMongoId().withMessage('معرف المورد غير صالح')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.removeSupplierFromRFQ(req.params.id, req.params.supplierId, req as any);
    res.json({ data: result });
  }
);

router.get(
  '/rfqs/:id/compare',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_QUOTATIONS),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.compareSupplierQuotations(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== SUPPLIER QUOTATIONS ==================== */
router.post(
  '/quotations',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_QUOTATION),
  validate([
    body('rfqId').isMongoId().withMessage('معرف طلب عرض الأسعار غير صالح'),
    body('supplierId').isMongoId().withMessage('معرف المورد غير صالح'),
    body('validUntil').isISO8601().withMessage('تاريخ الصلاحية مطلوب'),
    body('items').isArray({ min: 1 }).withMessage('يجب أن يحتوي على بنود واحدة على الأقل'),
    body('items.*.inventoryItem').isMongoId().withMessage('معرف العنصر غير صالح'),
    body('items.*.quantity').isInt({ min: 1 }).toInt(),
    body('items.*.unitPrice').isFloat({ min: 0 }).withMessage('السعر غير صالح').toFloat(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createSupplierQuotation(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/quotations',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_QUOTATIONS),
  validate([
    query('rfqId').optional({ values: 'falsy' }).isMongoId(),
    query('supplierId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.listSupplierQuotations({
      rfqId: req.query.rfqId as string | undefined,
      supplierId: req.query.supplierId as string | undefined,
      status: req.query.status as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/quotations/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_QUOTATIONS),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getSupplierQuotation(req.params.id);
    res.json({ data: result });
  }
);

router.patch(
  '/quotations/:id/submit',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_QUOTATION),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.submitSupplierQuotation(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/quotations/:id/select',
  requirePermission(PERMISSIONS.PROCUREMENT_SELECT_QUOTATION),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.selectSupplierQuotation(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/quotations/:id/reject',
  requirePermission(PERMISSIONS.PROCUREMENT_REJECT_QUOTATION),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الرفض مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.rejectSupplierQuotation(req.params.id, req.body.reason, req as any);
    res.json({ data: result });
  }
);

/* ==================== PURCHASE RETURNS ==================== */
router.post(
  '/purchase-returns',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_RETURN),
  validate([
    body('purchaseOrderId').isMongoId().withMessage('معرف أمر الشراء غير صالح'),
    body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب المرتجع مطلوب'),
    body('items').isArray({ min: 1 }).withMessage('يجب أن يحتوي على بنود واحدة على الأقل'),
    body('items.*.inventoryItem').isMongoId().withMessage('معرف العنصر غير صالح'),
    body('items.*.quantity').isInt({ min: 1 }).toInt(),
    body('items.*.unitPrice').isFloat({ min: 0 }).toFloat(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createPurchaseReturn(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/purchase-returns',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('supplierId').optional({ values: 'falsy' }).isMongoId(),
    query('poId').optional({ values: 'falsy' }).isMongoId(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.listPurchaseReturns({
      status: req.query.status as string | undefined,
      supplierId: req.query.supplierId as string | undefined,
      poId: req.query.poId as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/purchase-returns/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getPurchaseReturn(req.params.id);
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-returns/:id/submit',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_RETURN),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.submitPurchaseReturn(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-returns/:id/approve',
  requirePermission(PERMISSIONS.PROCUREMENT_APPROVE_RETURN),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.approvePurchaseReturn(req.params.id, (req as any).user.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-returns/:id/process',
  requirePermission(PERMISSIONS.PROCUREMENT_PROCESS_RETURN),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.processPurchaseReturn(req.params.id, (req as any).user.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/purchase-returns/:id/cancel',
  requirePermission(PERMISSIONS.PROCUREMENT_CANCEL_RETURN),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.cancelPurchaseReturn(req.params.id, req.body.reason, req as any);
    res.json({ data: result });
  }
);

/* ==================== SUPPLIER INVOICES ==================== */
router.post(
  '/supplier-invoices',
  requirePermission(PERMISSIONS.PROCUREMENT_CREATE_SUPPLIER_INVOICE),
  validate([
    body('supplierId').isMongoId().withMessage('معرف المورد غير صالح'),
    body('totalAmount').isFloat({ min: 0 }).withMessage('المبلغ الإجمالي مطلوب').toFloat(),
    body('purchaseOrderId').optional({ values: 'falsy' }).isMongoId(),
    body('goodsReceiptIds').optional({ values: 'falsy' }).isArray(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createSupplierInvoice(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/supplier-invoices',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_INVOICES),
  validate([
    query('supplierId').optional({ values: 'falsy' }).isMongoId(),
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('matchingStatus').optional({ values: 'falsy' }).isString().trim(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.listSupplierInvoices({
      supplierId: req.query.supplierId as string | undefined,
      status: req.query.status as string | undefined,
      matchingStatus: req.query.matchingStatus as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/supplier-invoices/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_INVOICES),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getSupplierInvoice(req.params.id);
    res.json({ data: result });
  }
);

router.patch(
  '/supplier-invoices/:id/match',
  requirePermission(PERMISSIONS.PROCUREMENT_MATCH_INVOICE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.matchSupplierInvoice(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/supplier-invoices/:id/approve',
  requirePermission(PERMISSIONS.PROCUREMENT_APPROVE_INVOICE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.approveSupplierInvoice(req.params.id, (req as any).user.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/supplier-invoices/:id/post',
  requirePermission(PERMISSIONS.PROCUREMENT_POST_INVOICE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.postSupplierInvoice(req.params.id, (req as any).user.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/supplier-invoices/:id/cancel',
  requirePermission(PERMISSIONS.PROCUREMENT_CANCEL_INVOICE),
  validate([idParam, body('reason').isString().trim().isLength({ min: 1, max: 500 }).withMessage('سبب الإلغاء مطلوب')]),
  async (req: Request, res: Response) => {
    const result = await procurementService.cancelSupplierInvoice(req.params.id, req.body.reason, req as any);
    res.json({ data: result });
  }
);

/* ==================== PROCUREMENT BUDGETS ==================== */
router.post(
  '/budgets',
  requirePermission(PERMISSIONS.PROCUREMENT_MANAGE_BUDGET),
  validate([
    body('name').isString().trim().isLength({ min: 1, max: 200 }).withMessage('اسم الميزانية مطلوب'),
    body('fiscalYear').isInt({ min: 2000, max: 2100 }).toInt(),
    body('allocatedAmount').isFloat({ min: 0 }).withMessage('المبلغ المخصص مطلوب').toFloat(),
    body('startDate').isISO8601().withMessage('تاريخ البداية مطلوب'),
    body('endDate').isISO8601().withMessage('تاريخ النهاية مطلوب'),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createProcurementBudget(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/budgets',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_BUDGET),
  validate([
    query('fiscalYear').optional({ values: 'falsy' }).isInt().toInt(),
    query('status').optional({ values: 'falsy' }).isString().trim(),
    query('branch').optional({ values: 'falsy' }).isMongoId(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.listProcurementBudgets({
      fiscalYear: req.query.fiscalYear ? Number(req.query.fiscalYear) : undefined,
      status: req.query.status as string | undefined,
      branch: req.query.branch as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/budgets/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_BUDGET),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getProcurementBudget(req.params.id);
    res.json({ data: result });
  }
);

router.put(
  '/budgets/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_MANAGE_BUDGET),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.updateProcurementBudget(req.params.id, req.body, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/budgets/:id/activate',
  requirePermission(PERMISSIONS.PROCUREMENT_APPROVE_BUDGET),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.activateProcurementBudget(req.params.id, req as any);
    res.json({ data: result });
  }
);

router.patch(
  '/budgets/:id/close',
  requirePermission(PERMISSIONS.PROCUREMENT_APPROVE_BUDGET),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.closeProcurementBudget(req.params.id, req as any);
    res.json({ data: result });
  }
);

/* ==================== SUPPLIER EVALUATIONS ==================== */
router.post(
  '/supplier-evaluations',
  requirePermission(PERMISSIONS.PROCUREMENT_EVALUATE_SUPPLIER),
  validate([
    body('supplierId').isMongoId().withMessage('معرف المورد غير صالح'),
    body('qualityScore').isFloat({ min: 0, max: 100 }).toFloat(),
    body('deliveryScore').isFloat({ min: 0, max: 100 }).toFloat(),
    body('priceScore').isFloat({ min: 0, max: 100 }).toFloat(),
    body('serviceScore').isFloat({ min: 0, max: 100 }).toFloat(),
    body('complianceScore').isFloat({ min: 0, max: 100 }).toFloat(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.createSupplierEvaluation(req.body, req as any);
    res.status(201).json({ data: result });
  }
);

router.get(
  '/supplier-evaluations',
  requireAnyPermission(PERMISSIONS.PROCUREMENT_EVALUATE_SUPPLIER, PERMISSIONS.PROCUREMENT_VIEW),
  validate([
    query('supplierId').optional({ values: 'falsy' }).isMongoId(),
    query('page').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    query('limit').optional({ values: 'falsy' }).isInt({ min: 1, max: 100 }).toInt(),
  ]),
  async (req: Request, res: Response) => {
    const result = await procurementService.listSupplierEvaluations({
      supplierId: req.query.supplierId as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data: result.data, pagination: result.pagination });
  }
);

router.get(
  '/supplier-evaluations/:id',
  requirePermission(PERMISSIONS.PROCUREMENT_EVALUATE_SUPPLIER),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getSupplierEvaluation(req.params.id);
    res.json({ data: result });
  }
);

/* ==================== ENHANCED PERFORMANCE & ANALYTICS ==================== */
router.get(
  '/suppliers/:id/performance-enhanced',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_SUPPLIER_PERFORMANCE),
  validate([idParam]),
  async (req: Request, res: Response) => {
    const result = await procurementService.getEnhancedSupplierPerformance(req.params.id);
    res.json({ data: result });
  }
);

router.get(
  '/analytics/dashboard',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_ANALYTICS),
  async (req: Request, res: Response) => {
    const result = await procurementService.getProcurementDashboard({
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
    });
    res.json({ data: result });
  }
);

router.get(
  '/analytics/spend',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_ANALYTICS),
  async (req: Request, res: Response) => {
    const result = await procurementService.getProcurementSpendAnalytics({
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
      supplierId: req.query.supplierId as string | undefined,
    });
    res.json({ data: result });
  }
);

router.get(
  '/analytics/variance',
  requirePermission(PERMISSIONS.PROCUREMENT_VIEW_ANALYTICS),
  async (req: Request, res: Response) => {
    const result = await procurementService.getProcurementVarianceAnalytics({
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
    });
    res.json({ data: result });
  }
);

export default router;
