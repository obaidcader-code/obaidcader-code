import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listProducts, quote } from './lib/catalog.js';
import { ApiError } from './lib/errors.js';
import { CURRENCIES } from './lib/money.js';
import { PaymentStore } from './lib/payments.js';

const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));
const MAX_BODY_BYTES = 10_000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

function send(res, status, body, contentType, extraHeaders = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': contentType, 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(body);
}

const sendJson = (res, status, data, headers) => send(res, status, JSON.stringify(data), 'application/json; charset=utf-8', headers);

async function readJson(req) {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'Send the request body as application/json.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw new ApiError(413, 'payload_too_large', `Request bodies are limited to ${MAX_BODY_BYTES} bytes.`);

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'invalid_json', 'The request body is not valid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'invalid_body', 'The request body must be a JSON object.');
  }
  return body;
}

function methodNotAllowed(allowed) {
  const error = new ApiError(405, 'method_not_allowed', `Use ${allowed.join(' or ')} for this endpoint.`);
  error.headers = { Allow: allowed.join(', ') };
  return error;
}

async function routeApi(req, res, url, store) {
  const { pathname } = url;
  const is = (method, path) => pathname === path && req.method === method;

  if (is('GET', '/api/health')) return sendJson(res, 200, { status: 'ok' });
  if (is('GET', '/api/currencies')) {
    return sendJson(res, 200, { currencies: Object.values(CURRENCIES).map(({ code, decimals }) => ({ code, decimals })) });
  }
  if (is('GET', '/api/products')) return sendJson(res, 200, listProducts(url.searchParams.get('currency') ?? 'USD'));
  if (is('POST', '/api/quote')) return sendJson(res, 200, quote(await readJson(req)));
  if (is('POST', '/api/payments')) {
    const { payment, replayed } = store.create(await readJson(req), req.headers['idempotency-key']);
    return sendJson(res, replayed ? 200 : 201, payment, replayed ? { 'Idempotent-Replayed': 'true' } : {});
  }

  const match = /^\/api\/payments\/([A-Za-z0-9_]+)(\/refunds)?$/.exec(pathname);
  if (match && !match[2]) {
    if (req.method !== 'GET') throw methodNotAllowed(['GET']);
    return sendJson(res, 200, store.get(match[1]));
  }
  if (match && match[2]) {
    if (req.method !== 'POST') throw methodNotAllowed(['POST']);
    return sendJson(res, 201, store.refund(match[1], await readJson(req)));
  }
  if (['/api/health', '/api/currencies', '/api/products'].includes(pathname)) throw methodNotAllowed(['GET']);
  if (['/api/quote', '/api/payments'].includes(pathname)) throw methodNotAllowed(['POST']);

  throw new ApiError(404, 'not_found', `No API endpoint at ${pathname}.`);
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain; charset=utf-8', { Allow: 'GET, HEAD' });

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return send(res, 400, 'Bad request', 'text/plain; charset=utf-8');
  }
  const filePath = resolve(join(PUBLIC_DIR, decoded === '/' ? 'index.html' : decoded));
  const notFound = () => send(res, 404, 'Not found', 'text/plain; charset=utf-8');
  // Blocks path traversal such as /..%2fserver.js reaching files outside public/.
  if (!filePath.startsWith(PUBLIC_DIR.endsWith(sep) ? PUBLIC_DIR : PUBLIC_DIR + sep)) return notFound();

  try {
    const content = await readFile(filePath);
    return send(res, 200, req.method === 'HEAD' ? undefined : content, MIME_TYPES[extname(filePath)] ?? 'application/octet-stream');
  } catch {
    return notFound();
  }
}

export function createApp({ store = new PaymentStore() } = {}) {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await routeApi(req, res, url, store);
      else await serveStatic(req, res, url.pathname);
    } catch (error) {
      if (error instanceof ApiError) return sendJson(res, error.status, { error: error.toJSON() }, error.headers);
      console.error(error);
      return sendJson(res, 500, { error: { code: 'internal_error', message: 'Something went wrong.' } });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? '127.0.0.1';
  createApp().listen(port, host, () => console.log(`PayLab running at http://${host}:${port}`));
}
