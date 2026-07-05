import { NextResponse, type NextRequest } from "next/server";

// v11: no page-level redirects in middleware. Admin access is checked by the
// admin APIs and the dashboard client so stale cookies cannot create redirect loops.
export function middleware(_request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
