import test from 'node:test';
import assert from 'node:assert/strict';
import {handleVercelRequest} from '../server/vercel.mjs';

const env = {
  PIPEWORKS_BACKEND_URL:'https://pipeworks.example.chatgpt.site',
  PIPEWORKS_BACKEND_TOKEN:'test-service-credential'
};
const request = (path, body = {}, origin = 'https://pipeworks.vercel.app') => new Request('https://pipeworks.vercel.app' + path, {
  method:'POST', headers:{'Content-Type':'application/json', Origin:origin}, body:JSON.stringify(body)
});
const worker = {fetch:async()=>new Response('Native route', {status:404})};

test('Vercel rewrite preserves the client brief and keeps backend credentials server-side', async t => {
  const body = {idea:'Student planner',visualDirection:{note:'Deep plum and coral'}};
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, env.PIPEWORKS_BACKEND_URL + '/api/build');
    assert.deepEqual(JSON.parse(options.body), body);
    assert.equal(options.headers.Origin, env.PIPEWORKS_BACKEND_URL);
    assert.equal(options.headers['OAI-Sites-Authorization'], 'Bearer ' + env.PIPEWORKS_BACKEND_TOKEN);
    assert.equal(options.redirect, 'manual');
    return Response.json({title:'Planner'}, {headers:{'Set-Cookie':'private-backend-cookie'}});
  });
  const response = await handleVercelRequest(request('/api?__route=build', body), env, worker);
  assert.equal(upstream.mock.callCount(), 1);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), {title:'Planner'});
});

test('Vercel blocks other origins and restricts service calls to known routes', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async()=>{throw new Error('Unexpected service call');});
  assert.equal((await handleVercelRequest(request('/api/build', {}, 'https://elsewhere.example'), env, worker)).status, 403);
  assert.equal((await handleVercelRequest(request('/api/anything'), env, worker)).status, 404);
  assert.equal((await handleVercelRequest(new Request('https://pipeworks.vercel.app/api/build'), env, worker)).status, 405);
  assert.equal(upstream.mock.callCount(), 0);
});

test('Android service responses retain binary bytes and protection redirects become clear errors', async t => {
  const bytes = new Uint8Array([0x50,0x4b,3,4,0,255]);
  const upstream = t.mock.method(globalThis, 'fetch', async()=>new Response(bytes, {
    headers:{'Content-Type':'application/vnd.android.package-archive'}
  }));
  const response = await handleVercelRequest(request('/api/android/export'), env, worker);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="pipeworks-app.apk"');
  upstream.mock.mockImplementation(async()=>new Response('', {status:302, headers:{Location:'https://login.example'}}));
  const rejected = await handleVercelRequest(request('/api/build'), env, worker);
  assert.equal(rejected.status, 502);
  assert.equal(rejected.headers.get('location'), null);
});

test('native credentials run the existing backend directly and status remains usable', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async()=>{throw new Error('Unexpected service call');});
  const nativeWorker = {fetch:async request=>Response.json({path:new URL(request.url).pathname})};
  const response = await handleVercelRequest(request('/api?__route=research'), {...env,OPENAI_API_KEY:'native-test'}, nativeWorker);
  assert.deepEqual(await response.json(), {path:'/api/research'});
  assert.equal(upstream.mock.callCount(), 0);
  const status = await handleVercelRequest(new Request('https://pipeworks.vercel.app/api?__route=status'), env, worker);
  assert.equal((await status.json()).aiConfigured, true);
});
