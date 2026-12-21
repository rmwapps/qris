export const config = {
  matcher: "/",
  runtime: "nodejs",
};

// Vercel Routing Middleware runs before static files, so this rewrite is
// needed for / to reach the handshake instead of the static index.html.
export default function middleware(request: Request): Response {
  return new Response(null, {
    headers: {
      "x-middleware-rewrite": new URL("/api/entry", request.url).toString(),
    },
  });
}
