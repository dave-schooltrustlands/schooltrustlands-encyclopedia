// Bob Zybach's donated reference works, served from R2.
// Bucket astl-class-d-donated (binding REFERENCES_BUCKET), keys zybach/references/<path>.
// Public: no sign-in. PDFs open inline and honour Range requests, so #page=N
// links into a 100 MB report open quickly. The index page beside this route
// (/zybach/references/) is prerendered and served from static assets.
import type { APIRoute } from 'astro';
export const prerender = false;

const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  // No charset: the donated page declares its own (iso-8859-1) in a meta tag.
  html: 'text/html',
  htm: 'text/html',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
};

function cleanPath(raw: unknown): string | null {
  const p = String(raw || '').replace(/^\/+/, '');
  if (!p) return '';
  if (!/^[A-Za-z0-9._\/-]+$/.test(p)) return null;
  if (p.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) return null;
  return p;
}

async function serve(ctx: Parameters<APIRoute>[0], head: boolean): Promise<Response> {
  const env: any = (ctx.locals as any)?.runtime?.env || {};
  const path = cleanPath(ctx.params.path);
  if (path === '') {
    // The index page is a static asset; hand it back to the asset layer.
    if (env.ASSETS) return env.ASSETS.fetch(ctx.request);
    return new Response(null, { status: 302, headers: { location: '/zybach/references/' } });
  }
  const bucket = env.REFERENCES_BUCKET;
  if (!bucket || path === null) return new Response('Not found', { status: 404 });
  const key = 'zybach/references/' + path;
  const ext = (path.split('.').pop() || '').toLowerCase();
  const name = path.split('/').pop() || path;

  const baseHeaders = (obj: any): Headers => {
    const h = new Headers();
    h.set('content-type', TYPES[ext] || obj.httpMetadata?.contentType || 'application/octet-stream');
    if (ext === 'pdf') h.set('content-disposition', `inline; filename="${name}"`);
    h.set('accept-ranges', 'bytes');
    h.set('cache-control', 'public, max-age=86400, s-maxage=604800');
    if (obj.httpEtag) h.set('etag', obj.httpEtag);
    if (obj.uploaded) h.set('last-modified', new Date(obj.uploaded).toUTCString());
    return h;
  };

  if (head) {
    const meta = await bucket.head(key);
    if (!meta) return new Response(null, { status: 404 });
    const h = baseHeaders(meta);
    h.set('content-length', String(meta.size));
    return new Response(null, { status: 200, headers: h });
  }

  const rangeHeader = ctx.request.headers.get('range');
  const obj = await bucket.get(key, rangeHeader ? { range: ctx.request.headers } : undefined);
  if (!obj) return new Response('Not found', { status: 404 });
  const h = baseHeaders(obj);
  if (rangeHeader && obj.range) {
    const r: any = obj.range;
    let offset: number, length: number;
    if (typeof r.suffix === 'number') {
      length = Math.min(r.suffix, obj.size);
      offset = obj.size - length;
    } else {
      offset = r.offset ?? 0;
      length = r.length ?? obj.size - offset;
    }
    if (offset >= obj.size) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${obj.size}` } });
    }
    h.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    h.set('content-length', String(length));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('content-length', String(obj.size));
  return new Response(obj.body, { status: 200, headers: h });
}

export const GET: APIRoute = (ctx) => serve(ctx, false);
export const HEAD: APIRoute = (ctx) => serve(ctx, true);
