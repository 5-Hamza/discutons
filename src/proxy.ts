import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);

/**
 * Proxy Next.js 16 (ex-middleware).
 * Redirection optimiste uniquement : l'autorisation réelle est revérifiée
 * dans les Server Components, Route Handlers et le serveur Socket.io.
 */
export const proxy = auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = Boolean(req.auth);
  const isAuthPage = pathname === "/login" || pathname === "/register";
  const isProtected = pathname.startsWith("/chat");

  if (isProtected && !isLoggedIn) {
    const login = new URL("/login", req.nextUrl.origin);
    login.searchParams.set("callbackUrl", pathname);
    return Response.redirect(login);
  }

  if (isAuthPage && isLoggedIn) {
    return Response.redirect(new URL("/chat", req.nextUrl.origin));
  }
});

export const config = {
  matcher: ["/chat/:path*", "/login", "/register"],
};
