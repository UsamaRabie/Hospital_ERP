'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Bell, FlaskConical, ScanLine, Calendar, Users, UserCircle, Star, MessageSquare, Clock, FileText, Settings, Shield, Activity, UsersRound, ClipboardList, Pill, Building2, Briefcase, Wallet, TrendingUp, History, CalendarOff, DoorOpen, Stethoscope, Landmark, UserCog, Banknote, BriefcaseMedical, CalendarCheck2, CalendarPlus, CalendarClock, FileSpreadsheet, UserRound, Package, Warehouse, Truck, PackageCheck, FileCheck, CreditCard, Calculator, BookOpen, Scale, Book, UserCheck, UserX, BarChart3, TimerReset, HandCoins, Settings2, BedDouble, ArrowLeftRight, FileHeart, Hospital } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppSelector, useAppDispatch } from '@/hooks/redux';
import { setSidebarOpen } from '@/store/slices/uiSlice';
import { normalizeRole } from '@/lib/permissions';

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

const patientNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { label: 'مواعيدي', href: '/appointments', icon: <Calendar className="h-[18px] w-[18px]" /> },
  { label: 'حجز موعد', href: '/appointments/book', icon: <CalendarPlus className="h-[18px] w-[18px]" /> },
  { label: 'وصفاتي الطبية', href: '/prescriptions', icon: <Pill className="h-[18px] w-[18px]" /> },
  { label: 'أفراد العائلة', href: '/family', icon: <UsersRound className="h-[18px] w-[18px]" /> },
  { label: 'ملفي الطبي', href: '/medical', icon: <Activity className="h-[18px] w-[18px]" /> },
  { label: 'فواتيري', href: '/my-invoices', icon: <FileText className="h-[18px] w-[18px]" /> },
  { label: 'الرسائل', href: '/messages', icon: <MessageSquare className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Doctors: NO earnings/revenue access; schedule is read-only (managed by admin) */
const doctorNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/doctor/dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { label: 'طابور الكشوفات', href: '/doctor/queue', icon: <ClipboardList className="h-[18px] w-[18px]" /> },
  { label: 'جدول المواعيد', href: '/schedule', icon: <Clock className="h-[18px] w-[18px]" /> },
  { label: 'المرضى', href: '/patients', icon: <Users className="h-[18px] w-[18px]" /> },
  { label: 'الزيارات والتقارير', href: '/doctor/visits', icon: <Stethoscope className="h-[18px] w-[18px]" /> },
  { label: 'التنويم الحالي', href: '/admin/inpatient/admissions', icon: <BedDouble className="h-5 w-5" /> },
  { label: 'السجل السريري', href: '/admin/inpatient/clinical', icon: <Activity className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Reception console — front desk, billing, insurance policies, ward requests */
const receptionistNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/reception/dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { label: 'حجز موعد', href: '/reception/book', icon: <DoorOpen className="h-[18px] w-[18px]" /> },
  { label: 'جميع المواعيد', href: '/reception/appointments', icon: <Calendar className="h-[18px] w-[18px]" /> },
  { label: 'تسجيل الحضور', href: '/reception/checkin', icon: <ClipboardList className="h-[18px] w-[18px]" /> },
  { label: 'المرضى', href: '/reception/patients', icon: <UserCircle className="h-[18px] w-[18px]" /> },
  { label: 'الفواتير', href: '/reception/invoices', icon: <FileText className="h-[18px] w-[18px]" /> },
  { label: 'المدفوعات', href: '/reception/payments', icon: <Banknote className="h-[18px] w-[18px]" /> },
  { label: 'أطباء المستشفى', href: '/admin/doctors', icon: <Stethoscope className="h-[18px] w-[18px]" /> },
  { label: 'بوليصات التأمين', href: '/admin/insurance/policies', icon: <CreditCard className="h-[18px] w-[18px]" /> },
  { label: 'الأجنحة والأسرّة', href: '/admin/inpatient/wards', icon: <Hospital className="h-5 w-5" /> },
  { label: 'لوحة الأسرّة', href: '/admin/inpatient/beds', icon: <BedDouble className="h-5 w-5" /> },
  { label: 'طلبات التنويم', href: '/admin/inpatient/requests', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'التنويم الحالي', href: '/admin/inpatient/admissions', icon: <BedDouble className="h-5 w-5" /> },
  { label: 'التحويلات', href: '/admin/inpatient/transfers', icon: <ArrowLeftRight className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Nursing console — check-in and the ward, no billing, no insurance desk */
const nurseNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/reception/dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { label: 'جميع المواعيد', href: '/reception/appointments', icon: <Calendar className="h-[18px] w-[18px]" /> },
  { label: 'تسجيل الحضور', href: '/reception/checkin', icon: <ClipboardList className="h-[18px] w-[18px]" /> },
  { label: 'المرضى', href: '/reception/patients', icon: <UserCircle className="h-[18px] w-[18px]" /> },
  { label: 'الأجنحة والأسرّة', href: '/admin/inpatient/wards', icon: <Hospital className="h-5 w-5" /> },
  { label: 'لوحة الأسرّة', href: '/admin/inpatient/beds', icon: <BedDouble className="h-5 w-5" /> },
  { label: 'طلبات التنويم', href: '/admin/inpatient/requests', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'التنويم الحالي', href: '/admin/inpatient/admissions', icon: <BedDouble className="h-5 w-5" /> },
  { label: 'التحويلات', href: '/admin/inpatient/transfers', icon: <ArrowLeftRight className="h-5 w-5" /> },
  { label: 'السجل السريري', href: '/admin/inpatient/clinical', icon: <Activity className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Accounting console — no medical records */
const accountantNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/accountant/dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { label: 'الإيرادات والمصروفات', href: '/accountant/report', icon: <TrendingUp className="h-[18px] w-[18px]" /> },
  { label: 'الفواتير', href: '/accountant/invoices', icon: <FileText className="h-[18px] w-[18px]" /> },
  { label: 'المدفوعات المحصلة', href: '/accountant/payments', icon: <Banknote className="h-[18px] w-[18px]" /> },
  { label: 'المصروفات', href: '/accountant/expenses', icon: <Wallet className="h-[18px] w-[18px]" /> },
  { label: 'دورات الرواتب', href: '/admin/hr/payroll', icon: <FileSpreadsheet className="h-[18px] w-[18px]" /> },
  { label: 'الموظفون', href: '/employees', icon: <Briefcase className="h-[18px] w-[18px]" /> },
  { label: 'الموردون', href: '/admin/procurement/suppliers', icon: <Truck className="h-5 w-5" /> },
  { label: 'أوامر الشراء', href: '/admin/procurement/orders', icon: <FileText className="h-5 w-5" /> },
  { label: 'طلبات عروض الأسعار', href: '/admin/procurement/rfqs', icon: <FileCheck className="h-5 w-5" /> },
  { label: 'فواتير الموردين', href: '/admin/procurement/supplier-invoices', icon: <FileText className="h-5 w-5" /> },
  { label: 'ميزانيات المشتريات', href: '/admin/procurement/budgets', icon: <Wallet className="h-5 w-5" /> },
  { label: 'لوحة المشتريات', href: '/admin/procurement/dashboard', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'التأمين', href: '/admin/insurance', icon: <Shield className="h-5 w-5" /> },
  { label: 'المطالبات', href: '/admin/insurance/claims', icon: <FileText className="h-5 w-5" /> },
  { label: 'المحاسبة', href: '/accountant/accounting', icon: <Calculator className="h-5 w-5" /> },
  { label: 'دليل الحسابات', href: '/accountant/accounting/accounts', icon: <BookOpen className="h-5 w-5" /> },
  { label: 'القيود اليومية', href: '/accountant/accounting/journals', icon: <FileText className="h-5 w-5" /> },
  { label: 'الفترات المحاسبية', href: '/accountant/accounting/periods', icon: <Calendar className="h-5 w-5" /> },
  { label: 'ميزان المراجعة', href: '/accountant/accounting/reports/trial-balance', icon: <Scale className="h-5 w-5" /> },
  { label: 'دفتر الأستاذ', href: '/accountant/accounting/reports/general-ledger', icon: <Book className="h-5 w-5" /> },
  { label: 'قائمة الدخل', href: '/accountant/accounting/reports/profit-loss', icon: <TrendingUp className="h-5 w-5" /> },
  { label: 'الميزانية العمومية', href: '/accountant/accounting/reports/balance-sheet', icon: <Landmark className="h-5 w-5" /> },
  { label: 'المدينون', href: '/accountant/accounting/reports/ar', icon: <UserCheck className="h-5 w-5" /> },
  { label: 'الدائنون', href: '/accountant/accounting/reports/ap', icon: <UserX className="h-5 w-5" /> },
  { label: 'الخزينة', href: '/accountant/treasury', icon: <Wallet className="h-5 w-5" /> },
  { label: 'إدارة الخزائن', href: '/accountant/treasury/drawers', icon: <Wallet className="h-5 w-5" /> },
  { label: 'جلسات الخزينة', href: '/accountant/treasury/sessions', icon: <Wallet className="h-5 w-5" /> },
  { label: 'حركات الخزينة', href: '/accountant/treasury/movements', icon: <Wallet className="h-5 w-5" /> },
  { label: 'الحسابات الخزنية', href: '/accountant/treasury/accounts', icon: <Landmark className="h-5 w-5" /> },
  { label: 'التحويلات الخزنية', href: '/accountant/treasury/transfers', icon: <Wallet className="h-5 w-5" /> },
  { label: 'الإغلاق اليومي', href: '/accountant/treasury/daily-close', icon: <Wallet className="h-5 w-5" /> },
  { label: 'لوحة المصروفات', href: '/accountant/expenses/dashboard', icon: <Wallet className="h-5 w-5" /> },
  { label: 'تسويات الموردين', href: '/accountant/settlements', icon: <Wallet className="h-5 w-5" /> },
  { label: 'أعمار الديون', href: '/accountant/settlements/ageing', icon: <Wallet className="h-5 w-5" /> },
  { label: 'التحليلات', href: '/admin/analytics', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'لوحة القيادة', href: '/admin/analytics/executive', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'التحليلات المالية', href: '/admin/analytics/financial', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'تحليلات الخزينة', href: '/admin/analytics/treasury', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Hospital administration */
const adminNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/admin/dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
  { label: 'إدارة الأطباء', href: '/admin/doctors', icon: <Stethoscope className="h-[18px] w-[18px]" /> },
  { label: 'جداول الدوام', href: '/admin/schedules', icon: <Clock className="h-[18px] w-[18px]" /> },
  { label: 'الإجازات', href: '/admin/leaves', icon: <CalendarOff className="h-[18px] w-[18px]" /> },
  { label: 'المواعيد', href: '/reception/appointments', icon: <Calendar className="h-[18px] w-[18px]" /> },
  { label: 'المرضى', href: '/admin/patients', icon: <UserCircle className="h-[18px] w-[18px]" /> },
  { label: 'هيكل المستشفى', href: '/admin/structure', icon: <Building2 className="h-[18px] w-[18px]" /> },
  { label: 'سجل الموظفين', href: '/admin/hr', icon: <UserCog className="h-[18px] w-[18px]" /> },
  { label: 'جداول العمل', href: '/admin/hr/schedules', icon: <CalendarClock className="h-[18px] w-[18px]" /> },
  { label: 'الحضور والانصراف', href: '/admin/hr/attendance', icon: <CalendarCheck2 className="h-[18px] w-[18px]" /> },
  { label: 'إجازات الفريق', href: '/admin/hr/leaves', icon: <CalendarOff className="h-[18px] w-[18px]" /> },
  { label: 'دورات الرواتب', href: '/admin/hr/payroll', icon: <FileSpreadsheet className="h-[18px] w-[18px]" /> },
  { label: 'العمل الإضافي', href: '/admin/hr/overtime', icon: <TimerReset className="h-[18px] w-[18px]" /> },
  { label: 'السلف', href: '/admin/hr/advances', icon: <HandCoins className="h-[18px] w-[18px]" /> },
  { label: 'إعدادات الرواتب', href: '/admin/hr/payroll-settings', icon: <Settings2 className="h-[18px] w-[18px]" /> },
  { label: 'تحليلات الموارد البشرية', href: '/admin/hr/analytics', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'الأجنحة والأسرّة', href: '/admin/inpatient/wards', icon: <Hospital className="h-5 w-5" /> },
  { label: 'لوحة الأسرّة', href: '/admin/inpatient/beds', icon: <BedDouble className="h-5 w-5" /> },
  { label: 'طلبات التنويم', href: '/admin/inpatient/requests', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'التنويم الحالي', href: '/admin/inpatient/admissions', icon: <BedDouble className="h-5 w-5" /> },
  { label: 'التحويلات', href: '/admin/inpatient/transfers', icon: <ArrowLeftRight className="h-5 w-5" /> },
  { label: 'السجل السريري', href: '/admin/inpatient/clinical', icon: <Activity className="h-5 w-5" /> },
  { label: 'الخروج', href: '/admin/inpatient/discharge', icon: <FileHeart className="h-5 w-5" /> },
  { label: 'إحصاءات التنويم', href: '/admin/inpatient/analytics', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'الخدمات والأسعار', href: '/admin/services', icon: <BriefcaseMedical className="h-[18px] w-[18px]" /> },
  { label: 'الفواتير', href: '/admin/invoices', icon: <FileText className="h-[18px] w-[18px]" /> },
  { label: 'المدفوعات', href: '/admin/payments', icon: <Banknote className="h-[18px] w-[18px]" /> },
  { label: 'الموظفون', href: '/employees', icon: <Briefcase className="h-[18px] w-[18px]" /> },
  { label: 'المالية', href: '/accountant/report', icon: <TrendingUp className="h-[18px] w-[18px]" /> },
  { label: 'المستخدمون', href: '/admin/users', icon: <Users className="h-[18px] w-[18px]" /> },
  { label: 'صرف الروشتات', href: '/pharmacy/dispensing', icon: <Pill className="h-5 w-5" /> },
  { label: 'سجل الصرف', href: '/pharmacy/dispensing/history', icon: <History className="h-5 w-5" /> },
  { label: 'كتالوج الأدوية', href: '/pharmacy/medications', icon: <Pill className="h-5 w-5" /> },
  { label: 'سجل التدقيق', href: '/admin/audit', icon: <History className="h-[18px] w-[18px]" /> },
  { label: 'المخزون', href: '/admin/inventory', icon: <Package className="h-5 w-5" /> },
  { label: 'المستودعات', href: '/admin/inventory/warehouses', icon: <Warehouse className="h-5 w-5" /> },
  { label: 'الموردون', href: '/admin/procurement/suppliers', icon: <Truck className="h-5 w-5" /> },
  { label: 'طلبات الشراء', href: '/admin/procurement/requests', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'أوامر الشراء', href: '/admin/procurement/orders', icon: <FileText className="h-5 w-5" /> },
  { label: 'استلام البضائع', href: '/admin/procurement/receipts', icon: <PackageCheck className="h-5 w-5" /> },
  { label: 'طلبات عروض الأسعار', href: '/admin/procurement/rfqs', icon: <FileCheck className="h-5 w-5" /> },
  { label: 'عروض الأسعار', href: '/admin/procurement/quotations', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'مرتجعات الشراء', href: '/admin/procurement/returns', icon: <PackageCheck className="h-5 w-5" /> },
  { label: 'فواتير الموردين', href: '/admin/procurement/supplier-invoices', icon: <FileText className="h-5 w-5" /> },
  { label: 'ميزانيات المشتريات', href: '/admin/procurement/budgets', icon: <Wallet className="h-5 w-5" /> },
  { label: 'تقييم الموردين', href: '/admin/procurement/evaluations', icon: <Star className="h-5 w-5" /> },
  { label: 'لوحة المشتريات', href: '/admin/procurement/dashboard', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'التأمين', href: '/admin/insurance', icon: <Shield className="h-5 w-5" /> },
  { label: 'شركات التأمين', href: '/admin/insurance/companies', icon: <Building2 className="h-5 w-5" /> },
  { label: 'الخطط التأمينية', href: '/admin/insurance/plans', icon: <FileCheck className="h-5 w-5" /> },
  { label: 'بوليصات التأمين', href: '/admin/insurance/policies', icon: <CreditCard className="h-5 w-5" /> },
  { label: 'المطالبات', href: '/admin/insurance/claims', icon: <FileText className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإعدادات', href: '/admin/settings', icon: <Settings className="h-[18px] w-[18px]" /> },
  { label: 'التحليلات', href: '/admin/analytics', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'لوحة القيادة', href: '/admin/analytics/executive', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'التحليلات السريرية', href: '/admin/analytics/clinical', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'التحليلات المالية', href: '/admin/analytics/financial', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'تحليلات التأمين', href: '/admin/analytics/insurance', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'تحليلات الخزينة', href: '/admin/analytics/treasury', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'تحليلات المخزون', href: '/admin/analytics/inventory', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'التحليلات التشغيلية', href: '/admin/analytics/operations', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'أداء الأطباء', href: '/admin/analytics/doctors', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  { label: 'أداء الفروع', href: '/admin/analytics/branches', icon: <BarChart3 className="h-[18px] w-[18px]" /> },
];

/* Insurance office — only the insurance screens this role may open */
const insuranceNav: NavItem[] = [
  { label: 'لوحة التأمين', href: '/admin/insurance', icon: <Shield className="h-5 w-5" /> },
  { label: 'شركات التأمين', href: '/admin/insurance/companies', icon: <Building2 className="h-5 w-5" /> },
  { label: 'الخطط التأمينية', href: '/admin/insurance/plans', icon: <FileCheck className="h-5 w-5" /> },
  { label: 'بوليصات التأمين', href: '/admin/insurance/policies', icon: <CreditCard className="h-5 w-5" /> },
  { label: 'المطالبات', href: '/admin/insurance/claims', icon: <FileText className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإشعارات', href: '/notifications', icon: <Bell className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Pharmacy — the dispensing console plus the catalog and stock screens */
const pharmacistNav: NavItem[] = [
  { label: 'صرف الروشتات', href: '/pharmacy/dispensing', icon: <Pill className="h-5 w-5" /> },
  { label: 'سجل الصرف', href: '/pharmacy/dispensing/history', icon: <History className="h-5 w-5" /> },
  { label: 'كتالوج الأدوية', href: '/pharmacy/medications', icon: <Pill className="h-5 w-5" /> },
  { label: 'الأصناف والأرصدة', href: '/admin/inventory', icon: <Package className="h-5 w-5" /> },
  { label: 'تنبيهات المخزون', href: '/admin/inventory/alerts', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'استلام البضائع', href: '/admin/procurement/receipts', icon: <PackageCheck className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإشعارات', href: '/notifications', icon: <Bell className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Laboratory */
const labNav: NavItem[] = [
  { label: 'طابور المختبر', href: '/lab/queue', icon: <FlaskConical className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإشعارات', href: '/notifications', icon: <Bell className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Radiology */
const radiologyNav: NavItem[] = [
  { label: 'طابور الأشعة', href: '/radiology/queue', icon: <ScanLine className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإشعارات', href: '/notifications', icon: <Bell className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Cashier — treasury work only, no books and no medical records */
const cashierNav: NavItem[] = [
  { label: 'الخزينة', href: '/accountant/treasury', icon: <Wallet className="h-5 w-5" /> },
  { label: 'إدارة الخزائن', href: '/accountant/treasury/drawers', icon: <Landmark className="h-5 w-5" /> },
  { label: 'جلسات الخزينة', href: '/accountant/treasury/sessions', icon: <Banknote className="h-5 w-5" /> },
  { label: 'حركات الخزينة', href: '/accountant/treasury/movements', icon: <Wallet className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإشعارات', href: '/notifications', icon: <Bell className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Inventory */
const inventoryNav: NavItem[] = [
  { label: 'الأصناف والأرصدة', href: '/admin/inventory', icon: <Package className="h-5 w-5" /> },
  { label: 'المستودعات', href: '/admin/inventory/warehouses', icon: <Warehouse className="h-5 w-5" /> },
  { label: 'تنبيهات المخزون', href: '/admin/inventory/alerts', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإشعارات', href: '/notifications', icon: <Bell className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

/* Procurement */
const procurementNav: NavItem[] = [
  { label: 'لوحة المشتريات', href: '/admin/procurement/dashboard', icon: <BarChart3 className="h-5 w-5" /> },
  { label: 'طلبات الشراء', href: '/admin/procurement/requests', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'أوامر الشراء', href: '/admin/procurement/orders', icon: <FileText className="h-5 w-5" /> },
  { label: 'استلام البضائع', href: '/admin/procurement/receipts', icon: <PackageCheck className="h-5 w-5" /> },
  { label: 'طلبات عروض الأسعار', href: '/admin/procurement/rfqs', icon: <FileCheck className="h-5 w-5" /> },
  { label: 'عروض الأسعار', href: '/admin/procurement/quotations', icon: <ClipboardList className="h-5 w-5" /> },
  { label: 'مرتجعات الشراء', href: '/admin/procurement/returns', icon: <PackageCheck className="h-5 w-5" /> },
  { label: 'فواتير الموردين', href: '/admin/procurement/supplier-invoices', icon: <FileText className="h-5 w-5" /> },
  { label: 'الموردون', href: '/admin/procurement/suppliers', icon: <Truck className="h-5 w-5" /> },
  { label: 'ميزانيات المشتريات', href: '/admin/procurement/budgets', icon: <Wallet className="h-5 w-5" /> },
  { label: 'تقييم الموردين', href: '/admin/procurement/evaluations', icon: <Star className="h-5 w-5" /> },
  { label: 'موظفي', href: '/my-hr', icon: <UserRound className="h-[18px] w-[18px]" /> },
  { label: 'الإشعارات', href: '/notifications', icon: <Bell className="h-[18px] w-[18px]" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-[18px] w-[18px]" /> },
];

export function Sidebar() {
  const pathname = usePathname();
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const { sidebarOpen } = useAppSelector((state) => state.ui);

  const getNavItems = () => {
    if (!user) return [];
    switch (normalizeRole(user.role)) {
      case 'patient': return patientNav;
      case 'doctor': return doctorNav;
      case 'hospital_admin': return adminNav;
      case 'insurance_officer': return insuranceNav;
      case 'accountant': return accountantNav;
      case 'receptionist': return receptionistNav;
      case 'nurse': return nurseNav;
      case 'pharmacist': return pharmacistNav;
      case 'lab_technician': return labNav;
      case 'radiology_technician': return radiologyNav;
      case 'cashier': return cashierNav;
      case 'inventory_manager': return inventoryNav;
      case 'procurement_officer': return procurementNav;
      default: return [];
    }
  };

  const navItems = getNavItems();

  return (
    <>
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/30 z-30 lg:hidden" onClick={() => dispatch(setSidebarOpen(false))} />
      )}
      <aside
        className={cn(
          'fixed top-16 right-0 z-30 h-[calc(100vh-4rem)] w-64 bg-background transition-transform duration-300 lg:translate-x-0 lg:static lg:z-auto border-l border-border/40',
          sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        )}
      >
        <nav className="flex flex-col gap-0.5 p-3 pt-4 overflow-y-auto h-full scrollbar-thin">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => dispatch(setSidebarOpen(false))}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-all duration-150',
                  isActive
                    ? 'bg-primary/8 text-primary'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <span className={cn('transition-colors', isActive ? 'text-primary' : 'text-muted-foreground/70')}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="mt-auto pt-4 px-3">
            <div className="flex items-center gap-3 py-2">
              <Shield className="h-4 w-4 text-muted-foreground/40" />
              <div className="text-[11px] text-muted-foreground/50 leading-tight">
                <p>ERP v2.0</p>
              </div>
            </div>
          </div>
        </nav>
      </aside>
    </>
  );
}
