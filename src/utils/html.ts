/**
 * HTML safety helpers for the print paths.
 *
 * Print builders assemble an HTML string and write it into a frame. Any value
 * that came from a person (a driver name, a client name, a note, a route)
 * must be escaped before it is merged into that string, otherwise a name
 * like `<img src=x onerror=...>` would run as markup in the print frame.
 * Fragments that are intentionally HTML (a status badge, a contractor card,
 * the free-form company document) go through the allowlist sanitizer instead:
 * formatting tags survive, scripts, event handlers and javascript: URLs do not.
 */

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ALLOWED_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'caption', 'code', 'div', 'em', 'font',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'li', 'ol', 'p',
  'pre', 's', 'small', 'span', 'strong', 'sub', 'sup', 'svg', 'path',
  'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul',
]);

/** Tags whose whole subtree is dropped, text included. */
const DROP_SUBTREE_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button',
  'select', 'textarea', 'link', 'meta', 'title', 'base', 'frame', 'frameset',
  'audio', 'video', 'source', 'track', 'canvas', 'noscript', 'template',
]);

const ALLOWED_ATTRS = new Set([
  'align', 'alt', 'border', 'cellpadding', 'cellspacing', 'class', 'colspan',
  'dir', 'height', 'rowspan', 'style', 'title', 'valign', 'width',
  // SVG signature artwork
  'viewbox', 'xmlns', 'd', 'fill', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'opacity', 'transform', 'cx', 'cy', 'r', 'x', 'y',
  'x1', 'y1', 'x2', 'y2', 'points', 'preserveaspectratio',
]);

function isSafeUrl(raw: string, allowDataImage: boolean): boolean {
  const value = raw.trim();
  if (!value) return false;
  // Browsers ignore whitespace/control characters inside the scheme.
  const compact = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (compact.startsWith('javascript:') || compact.startsWith('vbscript:')) return false;
  if (compact.startsWith('data:')) {
    return allowDataImage && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(value);
  }
  return true;
}

function isSafeStyle(raw: string): boolean {
  const compact = raw.replace(/\s+/g, '').toLowerCase();
  return (
    !compact.includes('expression(') &&
    !compact.includes('javascript:') &&
    !compact.includes('vbscript:') &&
    !compact.includes('-moz-binding') &&
    !/url\(/.test(compact)
  );
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === 3) return doc.createTextNode(node.textContent || '');
  if (node.nodeType !== 1) return null;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (DROP_SUBTREE_TAGS.has(tag)) return null;

  const children: Node[] = [];
  el.childNodes.forEach((child) => {
    const clean = sanitizeNode(child, doc);
    if (clean) children.push(clean);
  });

  if (!ALLOWED_TAGS.has(tag)) {
    // Unknown tag: keep its (sanitized) children, drop the tag itself.
    const frag = doc.createDocumentFragment();
    children.forEach((c) => frag.appendChild(c));
    return frag;
  }

  const out = doc.createElement(tag);
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const value = attr.value;
    if (name.startsWith('on')) continue;
    if (name === 'href') {
      if (tag === 'a' && isSafeUrl(value, false)) out.setAttribute('href', value);
      continue;
    }
    if (name === 'src') {
      if (tag === 'img' && isSafeUrl(value, true)) out.setAttribute('src', value);
      continue;
    }
    if (name === 'style') {
      if (isSafeStyle(value)) out.setAttribute('style', value);
      continue;
    }
    if (ALLOWED_ATTRS.has(name)) out.setAttribute(name, value);
  }
  children.forEach((c) => out.appendChild(c));
  return out;
}

/**
 * Allowlist-sanitizes an HTML fragment. In the browser this parses with
 * DOMParser (inert: scripts in the parsed document never run). Outside a
 * browser (tests) a conservative fallback strips dangerous tags/attributes.
 */
export function sanitizeHtmlFragment(html: unknown): string {
  const raw = html === null || html === undefined ? '' : String(html);
  if (!raw) return '';

  if (typeof DOMParser !== 'undefined') {
    try {
      const parsed = new DOMParser().parseFromString(raw, 'text/html');
      const holder = parsed.createElement('div');
      Array.from(parsed.body.childNodes).forEach((child) => {
        const clean = sanitizeNode(child, parsed);
        if (clean) holder.appendChild(clean);
      });
      return holder.innerHTML;
    } catch {
      // fall through to the string fallback
    }
  }

  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(
      /<(script|style|iframe|object|embed|form|link|meta|title|base|frame|frameset|audio|video|source|track|canvas|noscript|template)\b[\s\S]*?(?:<\/\1\s*>|\/>)/gi,
      ''
    )
    .replace(/<\/?(script|style|iframe|object|embed|form|input|button|select|textarea|link|meta|title|base|frame|frameset|audio|video|source|track|canvas|noscript|template)\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src|xlink:href)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, _attr, _q, dq, sq, uq) => {
      const value = dq ?? sq ?? uq ?? '';
      return isSafeUrl(value, true) ? m : '';
    })
    .replace(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, _q, dq, sq) => {
      const value = dq ?? sq ?? '';
      return isSafeStyle(value) ? m : '';
    });
}
