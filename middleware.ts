import { getSessionCookie } from "better-auth/cookies";
import { NextRequest, NextResponse } from "next/server";

export async function middleware(request: NextRequest) {
  const session = getSessionCookie(request);
  const { pathname } = request.nextUrl;

  const isAuthRoute = pathname === "/auth" || pathname.startsWith("/auth/");
  const isDashboardRoute =
    pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const isMemberRoute = pathname === "/member" || pathname.startsWith("/member/");
  const isUploadVideoRoute = pathname === "/upload-video/*";

  // Redirect unauthenticated users away from protected routes
  if ((isDashboardRoute || isUploadVideoRoute || isMemberRoute) && !session) {
    return NextResponse.redirect(new URL("/auth/sign-in", request.url));
  }

  const isAuthContinue = pathname === "/auth/continue";

  if (isAuthRoute && session && !isAuthContinue) {
    return NextResponse.redirect(new URL("/auth/continue", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
