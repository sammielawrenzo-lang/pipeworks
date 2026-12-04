const limits = {
  '/api/plan': 6000,
  '/api/research': 45000,
  '/api/build': 165000,
  '/api/android/export': 2500000
};

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'}
});

// Vercel Authentication protects the whole deployment. The service credential
// stays server-side and is sent only to the configured Pipeworks backend.
export async function handleVercelRequest(request, env, worker) {
  const url = new URL(request.url);
  if (url.pathname === '/api' && url.searchParams.has('__route')) {
    url.pathname = '/api/' + url.searchParams.get('__route');
    url.searchParams.delete('__route');
    request = new Request(url, request);
  }
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return json({error:'Invalid request origin.'}, 403);

  const backendReady = Boolean(env.PIPEWORKS_BACKEND_URL && env.PIPEWORKS_BACKEND_TOKEN);
  if (url.pathname === '/api/status') {
    if (!['GET','HEAD'].includes(request.method)) return json({error:'Use GET.'}, 405);
    return json({
      aiConfigured: Boolean(env.OPENAI_API_KEY || backendReady),
      androidConfigured: Boolean(env.ANDROID_SIGNING_IDENTITY || backendReady),
      integrations: 'demo',
      hosting: 'vercel'
    });
  }

  const requiredKey = url.pathname === '/api/android/export' ? 'ANDROID_SIGNING_IDENTITY' : 'OPENAI_API_KEY';
  if (!Object.hasOwn(limits, url.pathname) || env[requiredKey] || !backendReady) {
    return worker.fetch(request, env);
  }
  if (request.method !== 'POST') return json({error:'Use POST.'}, 405);
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return json({error:'JSON required.'}, 415);
  }
  const limit = limits[url.pathname];
  if (Number(request.headers.get('content-length')) > limit) return json({error:'This request is too large.'}, 413);
  const body = await request.text();
  if (body.length > limit) return json({error:'This request is too large.'}, 413);

  try {
    const backend = new URL(env.PIPEWORKS_BACKEND_URL);
    if (backend.protocol !== 'https:' || backend.username || backend.password) {
      return json({error:'The private backend needs a valid HTTPS address.'}, 503);
    }
    const upstream = await fetch(new URL(url.pathname, backend.origin), {
      method: 'POST',
      headers: {
        'Content-Type':'application/json',
        'Origin':backend.origin,
        'OAI-Sites-Authorization':'Bearer ' + env.PIPEWORKS_BACKEND_TOKEN
      },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(270000)
    });
    const type = upstream.headers.get('content-type') || '';
    const isAndroid = url.pathname === '/api/android/export';
    const expectedType = type.includes('application/json') || (isAndroid && (
      type.includes('application/vnd.android.package-archive') || type.includes('text/plain')
    ));
    if (upstream.status >= 300 && upstream.status < 400 || !expectedType) {
      return json({error:'The private backend could not be reached. Please retry.'}, 502);
    }
    const headers = new Headers({
      'Content-Type':type,
      'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff'
    });
    if (isAndroid && upstream.ok) headers.set('Content-Disposition','attachment; filename="pipeworks-app.apk"');
    return new Response(upstream.body, {status:upstream.status, headers});
  } catch (error) {
    return json({error:error.name === 'TimeoutError'
      ? 'The request timed out. Your saved choices are available for a retry.'
      : 'The private backend is temporarily unavailable. Please retry.'}, 502);
  }
}
