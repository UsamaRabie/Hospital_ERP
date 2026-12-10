'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import { useAppSelector } from '@/hooks/redux';
import { normalizeRole } from '@/lib/permissions';

interface DashboardLayoutProps {
  children: React.ReactNode;
  allowedRoles?: string[];
}

export function DashboardLayout({ children, allowedRoles }: DashboardLayoutProps) {
  const { user, token } = useAppSelector((state) => state.auth);
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const normalizedRole = user ? normalizeRole(user.role) : '';

  useEffect(() => {
    if (!mounted) return;
    if (!token) {
      router.push('/login');
      return;
    }
    if (allowedRoles && user && !allowedRoles.includes(normalizedRole)) {
      router.push(getRoleHome(normalizedRole));
    }
  }, [token, user, allowedRoles, router, mounted, normalizedRole]);

  if (!mounted || !token || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(normalizedRole)) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Header />
      <div className="flex">
        <Sidebar />
        <main className="flex-1 p-5 md:p-8 lg:p-10 overflow-hidden">
          {children}
        </main>
      </div>
      <Footer />
    </div>
  );
}

export function getRoleHome(role?: string): string {
  switch (role) {
    case 'hospital_admin':
      return '/admin/dashboard';
    case 'accountant':
      return '/accountant/dashboard';
    case 'receptionist':
    case 'nurse':
      return '/reception/dashboard';
    case 'doctor':
      return '/doctor/dashboard';
    /* Each of these roles has permitted pages but no dashboard of its own, so
       it lands on the first screen it can actually open. Without an entry here
       the default below sends it to the patient home, which refuses it and
       sends it straight back. */
    case 'lab_technician':
      return '/lab/queue';
    case 'radiology_technician':
      return '/radiology/queue';
    case 'pharmacist':
      return '/pharmacy/dispensing';
    case 'inventory_manager':
      return '/admin/inventory';
    case 'cashier':
      return '/accountant/treasury';
    case 'procurement_officer':
      return '/admin/procurement/dashboard';
    case 'insurance_officer':
      return '/admin/insurance';
    default:
      return '/dashboard';
  }
}
