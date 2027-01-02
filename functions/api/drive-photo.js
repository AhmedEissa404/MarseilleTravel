// Same-origin proxy for a link-shared Google Drive student photo.
// Drive endpoints often refuse a cross-origin browser fetch; fetching the
// image server-side and returning it from our own origin lets the
// print-shop ZIP include the photo. Only a Drive file id is accepted —
// never an arbitrary URL — and only image responses are passed through.
export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const id = url.searchParams.get('id') || '';
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) {
    return new Response('Bad request', { status: 400 });
  }
  const fetchSite = context.request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site') {
    return new Response('Forbidden', { status: 403 });
  }
  const encoded = encodeURIComponent(id);
  const size = ['w256', 'w1024', 'w1600'].includes(url.searchParams.get('sz'))
    ? url.searchParams.get('sz')
    : 'w1600';
  const sources = [
    `https://lh3.googleusercontent.com/d/${encoded}=${size}`,
    `https://drive.google.com/thumbnail?id=${encoded}&sz=${size}`,
    `https://drive.usercontent.google.com/download?id=${encoded}&export=download`,
  ];
  for (const source of sources) {
    try {
      const response = await fetch(source, { redirect: 'follow' });
      if (!response.ok) continue;
      const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!type.startsWith('image/')) continue;
      const body = await response.arrayBuffer();
      if (body.byteLength === 0 || body.byteLength > 15 * 1024 * 1024) continue;
      return new Response(body, {
        headers: {
          'content-type': type,
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch {
      // try the next Drive endpoint
    }
  }
  return new Response('Not found', { status: 404 });
}
