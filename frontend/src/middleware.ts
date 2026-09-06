import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/* Public browsing: doctors directory, doctor profile, availability and
   hospital info pages are open. Booking requires login (enforced in-page). */
const alwaysPublicPaths = [
  '/',
  '/about',
  '/doctors',
  '/contact',
  '/login',
  '/register',
  '/forgot-password',
];

/* Role dashboards — only reachable when authenticated */
const protectedPrefixes = [
  '/dashboard',
  '/admin',
  '/reception',
  '/doctor',
  '/accountant',
  '/appointments',
  '/profile',
  '/medical-records',
  '/prescriptions',
  '/messages',
  '/notifications',
  '/lab',
  '/radiology',
  '/my-results',
];

export function middleware(request: NextRequest) {
  const token = request.cookies.get('token')?.value;
  const { pathname } = request.nextUrl;

  const isStaticAsset =
    pathname.startsWith('/_next') ||
    pathname.startsWith('/images') ||
    pathname === '/favicon.ico';

  if (isStaticAsset) return NextResponse.next();

  const isAlwaysPublic = alwaysPublicPaths.some(
    (p) => pathname === p || pathname.startsWith(p + '/')
  );
  const isProtected = protectedPrefixes.some((p) => pathname.startsWith(p));

  /* Guests may browse public pages; protected areas redirect to login */
  if (!token && isProtected) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  /* Authenticated users skip the auth screens */
  if (token && (pathname === '/login' || pathname === '/register' || pathname === '/forgot-password')) {
    const user = request.cookies.get('user')?.value;
    let role = '';
    try {
      role = user ? JSON.parse(user).role || '' : '';
    } catch {
      role = '';
    }
    let home = '/dashboard';
    switch (role) {
      case 'admin':
      case 'hospital_admin':
        home = '/admin/dashboard';
        break;
      case 'super_admin':
        home = '/admin/dashboard';
        break;
      case 'accountant':
        home = '/accountant/dashboard';
        break;
      case 'receptionist':
      case 'nurse':
        home = '/reception/dashboard';
        break;
      case 'doctor':
      case 'staff':
        home = '/doctor/dashboard';
        break;
      case 'lab_technician':
        home = '/lab/queue';
        break;
      case 'radiology_technician':
        home = '/radiology/queue';
        break;
    }
    return NextResponse.redirect(new URL(home, request.url));
  }

  void isAlwaysPublic;
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|images|favicon.ico).*)'],
};
