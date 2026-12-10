import { redirect } from 'next/navigation';

/* The root is not a page of its own: the interface is an internal tool, and
   next.config.mjs already redirects / to /login. This stays as a server-side
   redirect too, so no public landing page can be reached even if that rule is
   removed. */
export default function HomePage() {
  redirect('/login');
}
