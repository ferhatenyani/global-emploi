import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

const PUBLIC_PATHS = new Set(['/login']);

export async function proxy(request: NextRequest) {
  const { response, user, role, suspended, csp } = await updateSession(request);
  const { pathname } = request.nextUrl;

  // Suspended users get force-signed-out by updateSession; bounce them to the
  // login page with a banner flag, carrying the cookie-clear headers through.
  if (suspended) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('suspended', '1');
    const redirect = NextResponse.redirect(url);
    redirect.headers.set('Content-Security-Policy', csp);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  if (PUBLIC_PATHS.has(pathname)) return response;

  if (!user || role !== 'admin') {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    const redirect = NextResponse.redirect(url);
    redirect.headers.set('Content-Security-Policy', csp);
    return redirect;
  }

  return response;
}

export const config = {
  matcher: [
    // Run on all paths except static assets, images, and the Next.js internals.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
