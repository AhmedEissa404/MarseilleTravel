// Guard for hashed bundle requests on Cloudflare Pages.
//
// Pages' SPA fallback answers ANY unmatched path with index.html and status
// 200 — including a stale /assets/*.js left over from a previous deploy.
// The browser then tries to execute HTML as a module, the app never starts,
// and the loader spins for ever; worse, the immutable /assets/* cache header
// pinned that wrong response for a year. A missing bundle must be a real
// 404 with no caching, so chunk-error recovery can reload into the new
// deploy instead. Real assets pass through untouched.
export async function onRequest(context) {
  const response = await context.next();
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html')) {
    return new Response('Not found', {
      status: 404,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  }
  return response;
}
