// fetch() wrapper for our own /api routes. Sends cookies (for accounts),
// always uses JSON, and turns server errors into readable Error objects
// carrying the HTTP status and the server's error code.

export class ApiError extends Error {
  constructor(message, { status = 0, code = '', data = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const TIMEOUT_MS = 20000;

export async function apiFetch(url, { method = 'GET', body, networkError, keepalive } = {}) {
  const send = () =>
    fetch(url, {
      method,
      credentials: 'same-origin',
      keepalive,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  // Only GET is retried (once): repeating a POST could save or charge twice.
  const attempts = method === 'GET' ? 2 : 1;
  let res;
  for (let i = 1; i <= attempts; i++) {
    try {
      res = await send();
      if (![502, 503, 504].includes(res.status) || i === attempts) break;
    } catch {
      if (i === attempts) throw new ApiError(networkError || 'Could not reach the app server. Please check your connection and try again.', { code: 'network' });
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // No JSON error: the answer came from the hosting proxy (e.g. Vercel's 502/504 page), not from our server.
    const proxy = !data.error && [502, 503, 504].includes(res.status);
    const message = proxy
      ? `The app server didn’t answer in time (status ${res.status}). Please try again in a moment.`
      : data.error || `The request failed (status ${res.status}).`;
    throw new ApiError(message, { status: res.status, code: data.code || (proxy ? 'gateway' : ''), data });
  }
  return data;
}
