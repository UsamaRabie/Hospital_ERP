import { Router } from 'express';
import { getEmployees, createEmployee, updateEmployee } from '../controllers/employeeController';
import { protect, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../constants/permissions';

const router = Router();

router.use(protect);

/* Employees — legacy /salaries endpoints were retired in Phase 8;
   payroll lives under /api/hr/payroll. */
router.get('/', requirePermission(PERMISSIONS.HR_EMPLOYEES_VIEW), getEmployees);
router.post('/', requirePermission(PERMISSIONS.HR_EMPLOYEES_CREATE), createEmployee);
router.put('/:id', requirePermission(PERMISSIONS.HR_EMPLOYEES_UPDATE), updateEmployee);

export default router;
