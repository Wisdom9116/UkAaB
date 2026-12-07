const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');

// Configure test env before loading app
const TEST_PASS = 'TestAdminPass123!';
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(TEST_PASS, salt, 64).toString('hex');

process.env.SUPABASE_URL = 'https://mock.supabase.co';
process.env.SUPABASE_ANON_KEY = 'mock-anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service';
process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
process.env.ADMIN_USERNAME = 'ukaab-owner';
process.env.ADMIN_PASSWORD_HASH = `scrypt:${salt}:${hash}`;

const app = require('../api/index');

function withServer(fn) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', async () => {
      const { port } = server.address();
      const baseUrl = `http://127.0.0.1:${port}`;
      try {
        await fn(baseUrl);
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        server.close();
      }
    });
  });
}

test('Public workers & clients hide email and mask phone when unauthenticated', async () => {
  const origFetch = global.fetch;
  global.fetch = async (url, opts) => {
    if (String(url).startsWith('http://127.0.0.1:')) return origFetch(url, opts);
    if (String(url).includes('/rest/v1/people')) {
      return new Response(JSON.stringify([
        {
          id: '11111111-1111-1111-1111-111111111111',
          role: 'worker',
          name: 'Kwame Test',
          email: 'secret@example.com',
          phone: '+233 24 111 2222',
          location: 'Osu, Accra',
          task: 'Cleaning',
          skills: ['Deep cleaning'],
          rate: 'GH₵ 100 / day',
          bio: 'Reliable cleaner',
          avatar_color: '#0f766e',
          available: true,
          verified: true,
          created_at: '2026-12-07T00:00:00Z'
        }
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };

  try {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/workers`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.length, 1);
      assert.equal(data[0].email, undefined);
      assert.equal(data[0].phone, null);
      assert.equal(data[0].contactProtected, true);
    });
  } finally {
    global.fetch = origFetch;
  }
});

test('Admin login rejects wrong password and accepts valid scrypt credentials, unlocking phone numbers', async () => {
  const origFetch = global.fetch;
  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.startsWith('http://127.0.0.1:')) return origFetch(url, opts);
    if (u.includes('/rest/v1/rpc/check_rate_limit')) {
      return new Response('true', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('/rest/v1/people')) {
      return new Response(JSON.stringify([
        {
          id: '11111111-1111-1111-1111-111111111111',
          role: 'worker',
          name: 'Kwame Test',
          email: 'secret@example.com',
          phone: '+233 24 111 2222',
          location: 'Osu, Accra',
          task: 'Cleaning',
          skills: ['Deep cleaning'],
          rate: 'GH₵ 100 / day',
          bio: 'Reliable cleaner',
          avatar_color: '#0f766e',
          available: true,
          verified: true,
          created_at: '2026-12-07T00:00:00Z'
        }
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };

  try {
    await withServer(async (baseUrl) => {
      // Unauthenticated admin access denied
      const unauth = await fetch(`${baseUrl}/api/admin/users`);
      assert.equal(unauth.status, 401);

      // Wrong password rejected
      const bad = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ukaab-owner', password: 'wrong' })
      });
      assert.equal(bad.status, 401);

      // Valid password succeeds and sets HttpOnly cookie
      const good = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ukaab-owner', password: TEST_PASS })
      });
      assert.equal(good.status, 200);
      const setCookie = good.headers.get('set-cookie') || '';
      assert.match(setCookie, /ukaab_admin_session=/);
      assert.match(setCookie, /HttpOnly/i);
      const cookiePair = setCookie.split(';')[0];

      // Authenticated admin can read /api/admin/users and sees phone in /api/workers
      const admUsers = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Cookie: cookiePair }
      });
      assert.equal(admUsers.status, 200);
      const users = await admUsers.json();
      assert.equal(users[0].phone, '+233 24 111 2222');

      const workersAuth = await fetch(`${baseUrl}/api/workers`, {
        headers: { Cookie: cookiePair }
      });
      const workers = await workersAuth.json();
      assert.equal(workers[0].phone, '+233 24 111 2222');
      assert.equal(workers[0].contactProtected, false);
    });
  } finally {
    global.fetch = origFetch;
  }
});

test('Signup blocks honeypot bots and never returns verification codes', async () => {
  const origFetch = global.fetch;
  global.fetch = async (url, opts) => {
    if (String(url).startsWith('http://127.0.0.1:')) return origFetch(url, opts);
    if (String(url).includes('/rest/v1/rpc/check_rate_limit')) {
      return new Response('true', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  };

  try {
    await withServer(async (baseUrl) => {
      const botRes = await fetch(`${baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'worker',
          name: 'Bot',
          phone: '+233240000000',
          email: 'bot@example.com',
          location: 'Accra',
          task: 'Cleaning',
          password: 'Password123',
          humanConfirm: true,
          website: 'http://spam.example.com'
        })
      });
      assert.equal(botRes.status, 400);
      const body = await botRes.json();
      assert.equal(body.demoCode, undefined);
    });
  } finally {
    global.fetch = origFetch;
  }
});
