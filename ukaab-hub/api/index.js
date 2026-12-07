const express = require('express');
const crypto = require('crypto');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

// ---------- Environment & Config ----------
function getConfig() {
  return {
    supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    sessionSecret: process.env.SESSION_SECRET || '',
    adminUsername: process.env.ADMIN_USERNAME || '',
    adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || '',
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY || '',
    siteUrl: (process.env.SITE_URL || 'https://ukaab-hub.vercel.app').replace(/\/+$/, '')
  };
}

function assertConfigured(res) {
  const cfg = getConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !cfg.supabaseServiceRoleKey || !cfg.sessionSecret) {
    res.status(503).json({
      error: 'Server configuration incomplete. Please configure Supabase and session environment variables.'
    });
    return null;
  }
  return cfg;
}

// ---------- Crypto & Security Helpers ----------
function hmacHex(secret, input) {
  return crypto.createHmac('sha256', secret).update(String(input)).digest('hex');
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyScryptPassword(password, storedHash) {
  if (!password || !storedHash) return false;
  if (storedHash.startsWith('pbkdf2:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const saltHex = parts[2];
    const hashHex = parts[3];
    if (!iterations || iterations < 10000 || !saltHex || !hashHex) return false;
    try {
      const derived = crypto.pbkdf2Sync(String(password), Buffer.from(saltHex, 'hex'), iterations, 32, 'sha256').toString('hex');
      return timingSafeEqualStr(derived.toLowerCase(), hashHex.toLowerCase());
    } catch {
      return false;
    }
  }
  if (!storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(String(password), saltHex, 64).toString('hex');
    return timingSafeEqualStr(derived, hashHex);
  } catch {
    return false;
  }
}

function signSessionToken(secret, payload, ttlMs) {
  const fullPayload = {
    ...payload,
    iat: Date.now(),
    exp: Date.now() + ttlMs
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = hmacHex(secret, encoded);
  return `${encoded}.${sig}`;
}

function verifySessionToken(secret, token, expectedKind) {
  if (!token || typeof token !== 'string' || !secret) return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^[0-9a-f]{64}$/i.test(sig)) return null;
  const expectedSig = hmacHex(secret, encoded);
  if (!timingSafeEqualStr(sig.toLowerCase(), expectedSig.toLowerCase())) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
    if (expectedKind && payload.kind !== expectedKind) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  });
  return out;
}

function isHttpsRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.includes('https') || Boolean(process.env.VERCEL);
}

function setSessionCookie(req, res, name, value, maxAgeSeconds) {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttpsRequest(req)) attrs.push('Secure');
  const existing = res.getHeader('Set-Cookie');
  const list = Array.isArray(existing) ? existing : existing ? [existing] : [];
  res.setHeader('Set-Cookie', [...list, attrs.join('; ')]);
}

function clearSessionCookie(req, res, name) {
  const attrs = [
    `${name}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isHttpsRequest(req)) attrs.push('Secure');
  const existing = res.getHeader('Set-Cookie');
  const list = Array.isArray(existing) ? existing : existing ? [existing] : [];
  res.setHeader('Set-Cookie', [...list, attrs.join('; ')]);
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '0.0.0.0';
}

function getMemberSession(req, cfg) {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const raw = cookies.ukaab_member_session || bearer;
  return verifySessionToken(cfg.sessionSecret, raw, 'member');
}

function getAdminSession(req, cfg) {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const raw = cookies.ukaab_admin_session || bearer;
  return verifySessionToken(cfg.sessionSecret, raw, 'admin');
}

// ---------- Supabase REST & Auth Helpers ----------
async function sbRest(cfg, path, opts = {}) {
  const method = opts.method || 'GET';
  const headers = {
    apikey: cfg.supabaseServiceRoleKey,
    Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
    'Content-Type': 'application/json',
    ...(opts.headers || {})
  };
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

async function sbAuth(cfg, path, opts = {}) {
  const useService = Boolean(opts.serviceRole);
  const apiKey = useService ? cfg.supabaseServiceRoleKey : cfg.supabaseAnonKey;
  const authToken = opts.bearerToken || apiKey;
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/${path}`, {
    method: opts.method || 'GET',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
      ...(opts.headers || {})
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

async function checkRateLimit(cfg, key, maxRequests, windowSeconds) {
  const r = await sbRest(cfg, 'rpc/check_rate_limit', {
    method: 'POST',
    body: {
      p_key: key,
      p_max_requests: maxRequests,
      p_window_seconds: windowSeconds
    }
  });
  if (!r.ok) return true; // Fail open only if RPC unavailable; log would occur in monitoring
  return Boolean(r.data);
}

// ---------- Validation & Serialization ----------
function cleanText(val, maxLen = 200) {
  return String(val || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanMultiline(val, maxLen = 800) {
  return String(val || '').trim().slice(0, maxLen);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function isValidPhone(phone) {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 16 && /^[+\d\s()-]{7,25}$/.test(phone);
}

function parseSkills(skillsInput) {
  if (Array.isArray(skillsInput)) {
    return skillsInput.map((s) => cleanText(s, 40)).filter(Boolean).slice(0, 12);
  }
  return String(skillsInput || '')
    .split(',')
    .map((s) => cleanText(s, 40))
    .filter(Boolean)
    .slice(0, 12);
}

const AVATAR_COLORS = ['#0f766e', '#b45309', '#1d4ed8', '#15803d', '#7c3aed', '#be185d', '#0f172a'];
function pickAvatarColor(name) {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function toPublicPerson(row, includePhone) {
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    phone: includePhone ? row.phone : null,
    contactProtected: !includePhone,
    location: row.location,
    task: row.task,
    skills: Array.isArray(row.skills) ? row.skills : [],
    rate: row.rate || '',
    bio: row.bio || '',
    avatarColor: row.avatar_color || '#0f766e',
    available: Boolean(row.available),
    verified: Boolean(row.verified),
    createdAt: row.created_at
  };
}

function toMemberSelfPerson(row) {
  return {
    ...toPublicPerson(row, true),
    email: row.email || null
  };
}

function toAdminPerson(row) {
  return {
    ...toPublicPerson(row, true),
    email: row.email || null,
    source: row.source || 'self_signup'
  };
}

function toPublicJob(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    location: row.location,
    pay: row.pay || 'Negotiable',
    description: row.description || '',
    client: row.client_name || 'UkAaB Hub',
    status: row.status || 'Open',
    createdAt: row.created_at
  };
}

// ---------- Health ----------
app.get('/api/health', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;
  const r = await sbRest(cfg, 'jobs?select=id&limit=1');
  if (!r.ok) {
    return res.status(503).json({ ok: false, db: 'unreachable' });
  }
  res.json({
    ok: true,
    db: 'connected',
    turnstileEnabled: Boolean(cfg.turnstileSiteKey && cfg.turnstileSecretKey)
  });
});

// ---------- Public Directory & Jobs (Clean + PII Protected) ----------
app.get('/api/workers', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;
  const canSeePhones = Boolean(getMemberSession(req, cfg) || getAdminSession(req, cfg));
  const r = await sbRest(
    cfg,
    'people?role=eq.worker&verified=eq.true&select=id,role,name,phone,location,task,skills,rate,bio,avatar_color,available,verified,created_at&order=created_at.desc'
  );
  if (!r.ok) return res.status(502).json({ error: 'Could not load workers.' });
  res.json((r.data || []).map((row) => toPublicPerson(row, canSeePhones)));
});

app.get('/api/clients', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;
  const canSeePhones = Boolean(getMemberSession(req, cfg) || getAdminSession(req, cfg));
  const r = await sbRest(
    cfg,
    'people?role=eq.client&verified=eq.true&select=id,role,name,phone,location,task,skills,rate,bio,avatar_color,available,verified,created_at&order=created_at.desc'
  );
  if (!r.ok) return res.status(502).json({ error: 'Could not load clients.' });
  res.json((r.data || []).map((row) => toPublicPerson(row, canSeePhones)));
});

app.get('/api/jobs', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;
  const r = await sbRest(
    cfg,
    'jobs?select=id,title,category,location,pay,description,client_name,status,created_at&order=created_at.desc'
  );
  if (!r.ok) return res.status(502).json({ error: 'Could not load jobs.' });
  res.json((r.data || []).map(toPublicJob));
});

// ---------- Anti-Bot Challenge ----------
const WORD_NUMS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

app.get('/api/captcha', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;

  const ipHash = hmacHex(cfg.sessionSecret, getClientIp(req));
  const allowed = await checkRateLimit(cfg, `captcha:${ipHash}`, 30, 900);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many verification requests. Please wait a few minutes.' });
  }

  if (cfg.turnstileSiteKey && cfg.turnstileSecretKey) {
    return res.json({ mode: 'turnstile', siteKey: cfg.turnstileSiteKey });
  }

  const a = Math.floor(3 + Math.random() * 9); // 3..11
  const b = Math.floor(2 + Math.random() * 8); // 2..9
  const useSub = Math.random() > 0.5 && a > b;
  const answer = useSub ? a - b : a + b;
  const useWord = Math.random() > 0.45;
  const left = useWord ? WORD_NUMS[a] : String(a);
  const opWord = useSub ? 'minus' : 'plus';
  const question = useWord
    ? `What is ${left} ${opWord} ${b}?`
    : `Solve: ${a} ${useSub ? '-' : '+'} ${b} = ?`;

  const answerHash = hmacHex(cfg.sessionSecret, String(answer));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const ins = await sbRest(cfg, 'captcha_challenges', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: {
      answer_hash: answerHash,
      ip_hash: ipHash,
      expires_at: expiresAt
    }
  });

  if (!ins.ok || !Array.isArray(ins.data) || !ins.data[0]?.id) {
    return res.status(502).json({ error: 'Could not generate human verification challenge.' });
  }

  res.json({
    mode: 'challenge',
    id: ins.data[0].id,
    question
  });
});

async function verifyHumanSubmission(cfg, req, body) {
  // 1. Honeypot trap
  if (body.website && String(body.website).trim() !== '') {
    return { ok: false, status: 400, error: 'Bot activity detected. Request rejected.' };
  }

  // 2. Explicit human confirmation checkbox
  if (body.humanConfirm !== true) {
    return { ok: false, status: 400, error: 'Please confirm that you are a real human.' };
  }

  // 3. Turnstile if configured
  if (cfg.turnstileSiteKey && cfg.turnstileSecretKey) {
    const token = String(body.turnstileToken || '').trim();
    if (!token) {
      return { ok: false, status: 400, error: 'Please complete the human security check.', needCaptcha: true };
    }
    const form = new URLSearchParams({
      secret: cfg.turnstileSecretKey,
      response: token,
      remoteip: getClientIp(req)
    });
    const vr = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form
    });
    const vdata = await vr.json().catch(() => ({}));
    if (!vdata.success) {
      return { ok: false, status: 400, error: 'Human verification failed. Please retry.', needCaptcha: true };
    }
    return { ok: true };
  }

  // 4. Server-side single-use Postgres challenge + server-enforced min age (2 seconds)
  const challengeId = String(body.captchaId || '').trim();
  const answer = String(body.captchaAnswer ?? '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^-?\d{1,4}$/.test(answer)) {
    return { ok: false, status: 400, error: 'Please solve the human verification challenge.', needCaptcha: true };
  }

  const answerHash = hmacHex(cfg.sessionSecret, answer);
  const rpc = await sbRest(cfg, 'rpc/consume_captcha_challenge', {
    method: 'POST',
    body: {
      p_id: challengeId,
      p_answer_hash: answerHash,
      p_min_age_seconds: 2
    }
  });

  if (!rpc.ok) {
    return { ok: false, status: 502, error: 'Verification service temporarily unavailable.' };
  }

  const outcome = rpc.data;
  if (outcome === 'ok') return { ok: true };
  if (outcome === 'too_fast') {
    return { ok: false, status: 400, error: 'Submission was too fast. Please take a moment and solve the new challenge.', needCaptcha: true };
  }
  if (outcome === 'expired' || outcome === 'used' || outcome === 'missing') {
    return { ok: false, status: 400, error: 'Verification challenge expired or already used. Please solve the new challenge.', needCaptcha: true };
  }
  return { ok: false, status: 400, error: 'Incorrect human verification answer. Please try the new challenge.', needCaptcha: true };
}

// ---------- Member Auth Routes ----------
app.post('/api/auth/signup', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;

  const ipHash = hmacHex(cfg.sessionSecret, getClientIp(req));
  const allowed = await checkRateLimit(cfg, `signup:${ipHash}`, 8, 3600);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many sign-up attempts from this connection. Please try again later.' });
  }

  const body = req.body || {};
  const human = await verifyHumanSubmission(cfg, req, body);
  if (!human.ok) {
    return res.status(human.status).json({ error: human.error, needCaptcha: Boolean(human.needCaptcha) });
  }

  const role = body.role === 'client' ? 'client' : body.role === 'worker' ? 'worker' : '';
  const name = cleanText(body.name, 100);
  const phone = cleanText(body.phone, 25);
  const email = cleanText(body.email, 160).toLowerCase();
  const location = cleanText(body.location, 100);
  const task = cleanText(body.task, 100);
  const rate = cleanText(body.rate, 60);
  const skills = parseSkills(body.skills);
  const bio = cleanMultiline(body.bio, 500);
  const password = String(body.password || '');

  if (!role) return res.status(400).json({ error: 'Please select Worker or Client.' });
  if (name.length < 2) return res.status(400).json({ error: 'Please enter your full name or company name.' });
  if (!isValidPhone(phone)) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (location.length < 2) return res.status(400).json({ error: 'Please enter your location / area.' });
  if (task.length < 2) return res.status(400).json({ error: 'Please select a primary physical task.' });
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
  }

  // Check duplicate email in people table
  const existing = await sbRest(cfg, `people?email=ilike.${encodeURIComponent(email)}&select=id&limit=1`);
  if (existing.ok && Array.isArray(existing.data) && existing.data.length > 0) {
    return res.status(409).json({ error: 'An account with this email already exists. Please log in instead.' });
  }

  // Create real Supabase Auth user (triggers real confirmation email; mailer_autoconfirm = false)
  const redirectTo = `${cfg.siteUrl}/`;
  const signupRes = await sbAuth(cfg, `signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: 'POST',
    body: {
      email,
      password,
      data: { name, role }
    }
  });

  if (!signupRes.ok) {
    const msg = signupRes.data?.msg || signupRes.data?.error_description || signupRes.data?.error || 'Could not register account.';
    return res.status(signupRes.status === 429 ? 429 : 400).json({ error: msg });
  }

  const createdUser = signupRes.data?.user || signupRes.data;
  const userId = createdUser?.id;
  // Supabase returns empty identities array if email already exists in auth.users
  if (!userId || (Array.isArray(createdUser.identities) && createdUser.identities.length === 0)) {
    return res.status(409).json({ error: 'An account with this email already exists. Please log in or check your email for your verification link.' });
  }

  const insPerson = await sbRest(cfg, 'people', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: {
      auth_user_id: userId,
      role,
      name,
      email,
      phone,
      location,
      task,
      skills,
      rate,
      bio,
      avatar_color: pickAvatarColor(name),
      available: true,
      verified: Boolean(createdUser.email_confirmed_at),
      source: 'self_signup'
    }
  });

  if (!insPerson.ok || !Array.isArray(insPerson.data) || !insPerson.data[0]) {
    // Roll back auth user on profile failure
    await sbAuth(cfg, `admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      serviceRole: true
    });
    return res.status(500).json({ error: 'Could not save your profile. Please try again.' });
  }

  res.status(201).json({
    ok: true,
    requiresEmailVerification: !createdUser.email_confirmed_at,
    message: 'Account created! Please check your email inbox (and spam folder) and click the verification link to activate your profile.'
  });
});

app.post('/api/auth/resend-verification', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;

  const ipHash = hmacHex(cfg.sessionSecret, getClientIp(req));
  const allowed = await checkRateLimit(cfg, `resend:${ipHash}`, 3, 900);
  if (!allowed) {
    return res.status(429).json({ error: 'Please wait a few minutes before requesting another verification email.' });
  }

  const email = cleanText(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  await sbAuth(cfg, 'resend', {
    method: 'POST',
    body: {
      type: 'signup',
      email,
      options: { emailRedirectTo: `${cfg.siteUrl}/` }
    }
  });

  res.json({
    ok: true,
    message: 'If an unverified account exists for that email, a fresh verification link has been sent.'
  });
});

app.post('/api/auth/confirm-session', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;

  const accessToken = String(req.body?.accessToken || '').trim();
  if (!accessToken) return res.status(400).json({ error: 'Missing verification token.' });

  const userRes = await sbAuth(cfg, 'user', {
    method: 'GET',
    bearerToken: accessToken
  });
  if (!userRes.ok || !userRes.data?.id) {
    return res.status(401).json({ error: 'Verification link is invalid or expired.' });
  }

  const authUser = userRes.data;
  if (!authUser.email_confirmed_at) {
    return res.status(403).json({ error: 'Email is not yet confirmed.' });
  }

  // Activate verified=true on matching profile
  const upd = await sbRest(cfg, `people?auth_user_id=eq.${encodeURIComponent(authUser.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: {
      verified: true,
      updated_at: new Date().toISOString()
    }
  });

  const person = Array.isArray(upd.data) && upd.data[0] ? upd.data[0] : null;
  if (!person) {
    return res.status(404).json({ error: 'No matching profile found for this account.' });
  }

  const sessionToken = signSessionToken(
    cfg.sessionSecret,
    { kind: 'member', sub: person.id, authUserId: authUser.id, role: person.role },
    24 * 60 * 60 * 1000
  );
  setSessionCookie(req, res, 'ukaab_member_session', sessionToken, 24 * 60 * 60);

  res.json({ ok: true, token: sessionToken, user: toMemberSelfPerson(person) });
});

app.post('/api/auth/login', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;

  const ipHash = hmacHex(cfg.sessionSecret, getClientIp(req));
  const allowed = await checkRateLimit(cfg, `login:${ipHash}`, 15, 900);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes and try again.' });
  }

  const email = cleanText(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password || '');
  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'Please enter both your email and password.' });
  }

  const authRes = await sbAuth(cfg, 'token?grant_type=password', {
    method: 'POST',
    body: { email, password }
  });

  if (!authRes.ok || !authRes.data?.user?.id) {
    const code = authRes.data?.error_code || '';
    const msg = String(authRes.data?.error_description || authRes.data?.msg || '');
    if (code === 'email_not_confirmed' || msg.toLowerCase().includes('not confirmed')) {
      return res.status(403).json({
        error: 'Please verify your email address using the link sent to your inbox before logging in.',
        needsEmailVerification: true
      });
    }
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const authUser = authRes.data.user;
  if (!authUser.email_confirmed_at) {
    return res.status(403).json({
      error: 'Please verify your email address before logging in.',
      needsEmailVerification: true
    });
  }

  const found = await sbRest(
    cfg,
    `people?auth_user_id=eq.${encodeURIComponent(authUser.id)}&select=*&limit=1`
  );
  let person = Array.isArray(found.data) && found.data[0] ? found.data[0] : null;
  if (!person) {
    return res.status(404).json({ error: 'Account profile not found. Please contact the helpline.' });
  }

  if (!person.verified) {
    const upd = await sbRest(cfg, `people?id=eq.${encodeURIComponent(person.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: { verified: true, updated_at: new Date().toISOString() }
    });
    if (upd.ok && Array.isArray(upd.data) && upd.data[0]) {
      person = upd.data[0];
    }
  }

  const sessionToken = signSessionToken(
    cfg.sessionSecret,
    { kind: 'member', sub: person.id, authUserId: authUser.id, role: person.role },
    24 * 60 * 60 * 1000
  );
  setSessionCookie(req, res, 'ukaab_member_session', sessionToken, 24 * 60 * 60);

  res.json({ ok: true, token: sessionToken, user: toMemberSelfPerson(person) });
});

app.get('/api/auth/me', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;
  const session = getMemberSession(req, cfg);
  if (!session) return res.json({ authenticated: false });

  const found = await sbRest(cfg, `people?id=eq.${encodeURIComponent(session.sub)}&select=*&limit=1`);
  const person = Array.isArray(found.data) && found.data[0] ? found.data[0] : null;
  if (!person || !person.verified) {
    clearSessionCookie(req, res, 'ukaab_member_session');
    return res.json({ authenticated: false });
  }
  res.json({ authenticated: true, user: toMemberSelfPerson(person) });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res, 'ukaab_member_session');
  res.json({ ok: true });
});

// ---------- Admin Auth & Console Routes ----------
app.post('/api/admin/login', async (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;

  const ipHash = hmacHex(cfg.sessionSecret, getClientIp(req));
  const allowed = await checkRateLimit(cfg, `admin_login:${ipHash}`, 10, 900);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many admin login attempts. Please try again in 15 minutes.' });
  }

  const username = cleanText(req.body?.username, 160);
  const password = String(req.body?.password || '');
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  let authorizedAdmin = null;

  // Path 1: Env-configured owner admin account (scrypt hashed password, never hardcoded)
  if (cfg.adminUsername && cfg.adminPasswordHash) {
    if (timingSafeEqualStr(username, cfg.adminUsername) && verifyScryptPassword(password, cfg.adminPasswordHash)) {
      authorizedAdmin = { sub: 'owner-env', username: cfg.adminUsername };
    }
  }

  // Path 2: Supabase Auth user explicitly listed in public.admin_users
  if (!authorizedAdmin && isValidEmail(username.toLowerCase())) {
    const authRes = await sbAuth(cfg, 'token?grant_type=password', {
      method: 'POST',
      body: { email: username.toLowerCase(), password }
    });
    if (authRes.ok && authRes.data?.user?.id && authRes.data.user.email_confirmed_at) {
      const admCheck = await sbRest(
        cfg,
        `admin_users?user_id=eq.${encodeURIComponent(authRes.data.user.id)}&select=user_id,email&limit=1`
      );
      if (admCheck.ok && Array.isArray(admCheck.data) && admCheck.data[0]) {
        authorizedAdmin = { sub: authRes.data.user.id, username: admCheck.data[0].email };
      }
    }
  }

  if (!authorizedAdmin) {
    return res.status(401).json({ error: 'Invalid admin credentials.' });
  }

  const sessionToken = signSessionToken(
    cfg.sessionSecret,
    { kind: 'admin', sub: authorizedAdmin.sub, username: authorizedAdmin.username },
    8 * 60 * 60 * 1000
  );
  setSessionCookie(req, res, 'ukaab_admin_session', sessionToken, 8 * 60 * 60);

  res.json({ ok: true, token: sessionToken, admin: { username: authorizedAdmin.username } });
});

app.get('/api/admin/me', (req, res) => {
  const cfg = assertConfigured(res);
  if (!cfg) return;
  const session = getAdminSession(req, cfg);
  if (!session) return res.json({ authenticated: false });
  res.json({ authenticated: true, admin: { username: session.username } });
});

app.post('/api/admin/logout', (req, res) => {
  clearSessionCookie(req, res, 'ukaab_admin_session');
  res.json({ ok: true });
});

function requireAdmin(req, res) {
  const cfg = assertConfigured(res);
  if (!cfg) return null;
  const session = getAdminSession(req, cfg);
  if (!session) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return null;
  }
  return { cfg, session };
}

app.get('/api/admin/users', async (req, res) => {
  const ctx = requireAdmin(req, res);
  if (!ctx) return;
  const r = await sbRest(ctx.cfg, 'people?select=*&order=created_at.desc');
  if (!r.ok) return res.status(502).json({ error: 'Could not load users.' });
  res.json((r.data || []).map(toAdminPerson));
});

app.post('/api/admin/people', async (req, res) => {
  const ctx = requireAdmin(req, res);
  if (!ctx) return;

  const body = req.body || {};
  const role = body.role === 'client' ? 'client' : body.role === 'worker' ? 'worker' : '';
  const name = cleanText(body.name, 100);
  const phone = cleanText(body.phone, 25);
  const emailRaw = cleanText(body.email, 160).toLowerCase();
  const email = emailRaw ? emailRaw : null;
  const location = cleanText(body.location, 100);
  const task = cleanText(body.task, 100);
  const rate = cleanText(body.rate, 60);
  const skills = parseSkills(body.skills);
  const bio = cleanMultiline(body.bio, 500);

  if (!role || name.length < 2 || !isValidPhone(phone) || location.length < 2 || task.length < 2) {
    return res.status(400).json({ error: 'Role, valid name, valid phone, location, and physical task are required.' });
  }
  if (email && !isValidEmail(email)) {
    return res.status(400).json({ error: 'Optional email address is invalid.' });
  }

  const ins = await sbRest(ctx.cfg, 'people', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: {
      role,
      name,
      email,
      phone,
      location,
      task,
      skills,
      rate,
      bio,
      avatar_color: pickAvatarColor(name),
      available: true,
      verified: true,
      source: 'admin'
    }
  });

  if (!ins.ok || !Array.isArray(ins.data) || !ins.data[0]) {
    if (ins.status === 409) {
      return res.status(409).json({ error: 'A person with that email already exists.' });
    }
    return res.status(502).json({ error: 'Could not save person to database.' });
  }

  res.status(201).json({ ok: true, user: toAdminPerson(ins.data[0]) });
});

app.patch('/api/admin/people/:id/verify', async (req, res) => {
  const ctx = requireAdmin(req, res);
  if (!ctx) return;
  const id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Invalid person ID.' });

  const upd = await sbRest(ctx.cfg, `people?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: { verified: true, updated_at: new Date().toISOString() }
  });
  if (!upd.ok || !Array.isArray(upd.data) || !upd.data[0]) {
    return res.status(404).json({ error: 'Person not found.' });
  }
  res.json({ ok: true, user: toAdminPerson(upd.data[0]) });
});

app.delete('/api/admin/people/:id', async (req, res) => {
  const ctx = requireAdmin(req, res);
  if (!ctx) return;
  const id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Invalid person ID.' });

  const del = await sbRest(ctx.cfg, `people?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  if (!del.ok) return res.status(502).json({ error: 'Could not delete record.' });
  res.json({ ok: true });
});

app.post('/api/admin/jobs', async (req, res) => {
  const ctx = requireAdmin(req, res);
  if (!ctx) return;

  const body = req.body || {};
  const title = cleanText(body.title, 140);
  const category = cleanText(body.category, 80);
  const location = cleanText(body.location, 100);
  const pay = cleanText(body.pay, 60) || 'Negotiable';
  const clientName = cleanText(body.client, 100) || 'UkAaB Hub (Admin)';
  const description = cleanMultiline(body.description, 800);

  if (title.length < 3 || category.length < 2 || location.length < 2) {
    return res.status(400).json({ error: 'Task title, category, and location are required.' });
  }

  const ins = await sbRest(ctx.cfg, 'jobs', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: {
      title,
      category,
      location,
      pay,
      client_name: clientName,
      description,
      status: 'Open'
    }
  });

  if (!ins.ok || !Array.isArray(ins.data) || !ins.data[0]) {
    return res.status(502).json({ error: 'Could not publish physical task.' });
  }
  res.status(201).json({ ok: true, job: toPublicJob(ins.data[0]) });
});

app.delete('/api/admin/jobs/:id', async (req, res) => {
  const ctx = requireAdmin(req, res);
  if (!ctx) return;
  const id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Invalid job ID.' });

  const del = await sbRest(ctx.cfg, `jobs?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  if (!del.ok) return res.status(502).json({ error: 'Could not delete job.' });
  res.json({ ok: true });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

module.exports = app;
