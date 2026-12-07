const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getConfig() {
  return {
    supabaseUrl: (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, ""),
    supabaseAnonKey: Deno.env.get("SUPABASE_ANON_KEY") || "",
    supabaseServiceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    sessionSecret: Deno.env.get("SESSION_SECRET") || "",
    adminUsername: Deno.env.get("ADMIN_USERNAME") || "",
    adminPasswordHash: Deno.env.get("ADMIN_PASSWORD_HASH") || "",
    turnstileSiteKey: Deno.env.get("TURNSTILE_SITE_KEY") || "",
    turnstileSecretKey: Deno.env.get("TURNSTILE_SECRET_KEY") || "",
    siteUrl: (Deno.env.get("SITE_URL") || "https://wisdom9116.github.io/UkAaB/ukaab-hub").replace(/\/+$/, ""),
  };
}

const ALLOWED_ORIGINS = new Set([
  "https://wisdom9116.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://wisdom9116.github.io";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

function jsonResponse(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(req),
    },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(input: string): string {
  const bytes = encoder.encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): string {
  const padLen = (4 - (input.length % 4)) % 4;
  const b64 = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return decoder.decode(bytes);
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) diff |= bufA[i] ^ bufB[i];
  return diff === 0;
}

async function hmacHex(secret: string, input: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(String(input)));
  return bytesToHex(new Uint8Array(sig));
}

async function verifyStoredPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;
  if (storedHash.startsWith("pbkdf2:")) {
    const parts = storedHash.split(":");
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const saltHex = parts[2];
    const hashHex = parts[3];
    if (!iterations || iterations < 10000 || !saltHex || !hashHex) return false;
    try {
      const keyMat = await crypto.subtle.importKey(
        "raw",
        encoder.encode(String(password)),
        "PBKDF2",
        false,
        ["deriveBits"],
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: hexToBytes(saltHex),
          iterations,
          hash: "SHA-256",
        },
        keyMat,
        256,
      );
      const derivedHex = bytesToHex(new Uint8Array(bits));
      return timingSafeEqualStr(derivedHex.toLowerCase(), hashHex.toLowerCase());
    } catch {
      return false;
    }
  }
  return false;
}

async function signSessionToken(
  secret: string,
  payload: Record<string, unknown>,
  ttlMs: number,
): Promise<string> {
  const fullPayload = {
    ...payload,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const encoded = toBase64Url(JSON.stringify(fullPayload));
  const sig = await hmacHex(secret, encoded);
  return `${encoded}.${sig}`;
}

async function verifySessionToken(
  secret: string,
  token: string,
  expectedKind?: string,
): Promise<Record<string, unknown> | null> {
  if (!token || typeof token !== "string" || !secret) return null;
  const dotIdx = token.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^[0-9a-f]{64}$/i.test(sig)) return null;
  const expectedSig = await hmacHex(secret, encoded);
  if (!timingSafeEqualStr(sig.toLowerCase(), expectedSig.toLowerCase())) return null;
  try {
    const payload = JSON.parse(fromBase64Url(encoded));
    if (!payload || typeof payload.exp !== "number" || payload.exp <= Date.now()) return null;
    if (expectedKind && payload.kind !== expectedKind) return null;
    return payload;
  } catch {
    return null;
  }
}

function getBearerToken(req: Request): string {
  const auth = req.headers.get("authorization") || "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || "0.0.0.0";
}

type Cfg = ReturnType<typeof getConfig>;

async function sbRest(
  cfg: Cfg,
  path: string,
  opts: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    method: opts.method || "GET",
    headers: {
      apikey: cfg.supabaseServiceRoleKey,
      Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

async function sbAuth(
  cfg: Cfg,
  path: string,
  opts: {
    method?: string;
    serviceRole?: boolean;
    bearerToken?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {},
) {
  const apiKey = opts.serviceRole ? cfg.supabaseServiceRoleKey : cfg.supabaseAnonKey;
  const authToken = opts.bearerToken || apiKey;
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/${path}`, {
    method: opts.method || "GET",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${authToken}`,
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

async function checkRateLimit(cfg: Cfg, key: string, maxRequests: number, windowSeconds: number): Promise<boolean> {
  const r = await sbRest(cfg, "rpc/check_rate_limit", {
    method: "POST",
    body: { p_key: key, p_max_requests: maxRequests, p_window_seconds: windowSeconds },
  });
  if (!r.ok) return true;
  return Boolean(r.data);
}

function cleanText(val: unknown, maxLen = 200): string {
  return String(val || "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function cleanMultiline(val: unknown, maxLen = 800): string {
  return String(val || "").trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.length >= 7 && digits.length <= 16 && /^[+\d\s()-]{7,25}$/.test(phone);
}

function parseSkills(skillsInput: unknown): string[] {
  if (Array.isArray(skillsInput)) {
    return skillsInput.map((s) => cleanText(s, 40)).filter(Boolean).slice(0, 12);
  }
  return String(skillsInput || "")
    .split(",")
    .map((s) => cleanText(s, 40))
    .filter(Boolean)
    .slice(0, 12);
}

const AVATAR_COLORS = ["#0f766e", "#b45309", "#1d4ed8", "#15803d", "#7c3aed", "#be185d", "#0f172a"];
function pickAvatarColor(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

// deno-lint-ignore no-explicit-any
function toPublicPerson(row: any, includePhone: boolean) {
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    phone: includePhone ? row.phone : null,
    contactProtected: !includePhone,
    location: row.location,
    task: row.task,
    skills: Array.isArray(row.skills) ? row.skills : [],
    rate: row.rate || "",
    bio: row.bio || "",
    avatarColor: row.avatar_color || "#0f766e",
    available: Boolean(row.available),
    verified: Boolean(row.verified),
    createdAt: row.created_at,
  };
}

// deno-lint-ignore no-explicit-any
function toMemberSelfPerson(row: any) {
  return { ...toPublicPerson(row, true), email: row.email || null };
}

// deno-lint-ignore no-explicit-any
function toAdminPerson(row: any) {
  return { ...toPublicPerson(row, true), email: row.email || null, source: row.source || "self_signup" };
}

// deno-lint-ignore no-explicit-any
function toPublicJob(row: any) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    location: row.location,
    pay: row.pay || "Negotiable",
    description: row.description || "",
    client: row.client_name || "UkAaB Hub",
    status: row.status || "Open",
    createdAt: row.created_at,
  };
}

const WORD_NUMS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

// deno-lint-ignore no-explicit-any
async function verifyHumanSubmission(cfg: Cfg, req: Request, body: any) {
  if (body.website && String(body.website).trim() !== "") {
    return { ok: false, status: 400, error: "Bot activity detected. Request rejected." };
  }
  if (body.humanConfirm !== true) {
    return { ok: false, status: 400, error: "Please confirm that you are a real human." };
  }
  if (cfg.turnstileSiteKey && cfg.turnstileSecretKey) {
    const token = String(body.turnstileToken || "").trim();
    if (!token) {
      return { ok: false, status: 400, error: "Please complete the human security check.", needCaptcha: true };
    }
    const form = new URLSearchParams({
      secret: cfg.turnstileSecretKey,
      response: token,
      remoteip: getClientIp(req),
    });
    const vr = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
    });
    const vdata = await vr.json().catch(() => ({}));
    if (!vdata.success) {
      return { ok: false, status: 400, error: "Human verification failed. Please retry.", needCaptcha: true };
    }
    return { ok: true };
  }

  const challengeId = String(body.captchaId || "").trim();
  const answer = String(body.captchaAnswer ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^-?\d{1,4}$/.test(answer)) {
    return { ok: false, status: 400, error: "Please solve the human verification challenge.", needCaptcha: true };
  }

  const answerHash = await hmacHex(cfg.sessionSecret, answer);
  const rpc = await sbRest(cfg, "rpc/consume_captcha_challenge", {
    method: "POST",
    body: { p_id: challengeId, p_answer_hash: answerHash, p_min_age_seconds: 2 },
  });
  if (!rpc.ok) {
    return { ok: false, status: 502, error: "Verification service temporarily unavailable." };
  }
  const outcome = rpc.data;
  if (outcome === "ok") return { ok: true };
  if (outcome === "too_fast") {
    return { ok: false, status: 400, error: "Submission was too fast. Please take a moment and solve the new challenge.", needCaptcha: true };
  }
  if (outcome === "expired" || outcome === "used" || outcome === "missing") {
    return { ok: false, status: 400, error: "Verification challenge expired or already used. Please solve the new challenge.", needCaptcha: true };
  }
  return { ok: false, status: 400, error: "Incorrect human verification answer. Please try the new challenge.", needCaptcha: true };
}

function normalizePath(rawPathname: string): string {
  const idx = rawPathname.indexOf("/api/");
  if (idx >= 0) return rawPathname.slice(idx);
  if (rawPathname.endsWith("/api")) return "/api";
  return rawPathname;
}

// deno-lint-ignore no-explicit-any
async function readJsonBody(req: Request): Promise<any> {
  const text = await req.text();
  if (!text) return {};
  if (text.length > 256 * 1024) throw new Error("PAYLOAD_TOO_LARGE");
  return JSON.parse(text);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const cfg = getConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !cfg.supabaseServiceRoleKey || !cfg.sessionSecret) {
    return jsonResponse(req, 503, { error: "Server configuration incomplete." });
  }

  const url = new URL(req.url);
  const path = normalizePath(url.pathname);
  const method = req.method.toUpperCase();

  try {
    // Health
    if (method === "GET" && path === "/api/health") {
      const r = await sbRest(cfg, "jobs?select=id&limit=1");
      if (!r.ok) return jsonResponse(req, 503, { ok: false, db: "unreachable" });
      return jsonResponse(req, 200, {
        ok: true,
        db: "connected",
        turnstileEnabled: Boolean(cfg.turnstileSiteKey && cfg.turnstileSecretKey),
      });
    }

    // Public directory (PII protected)
    if (method === "GET" && (path === "/api/workers" || path === "/api/clients")) {
      const bearer = getBearerToken(req);
      const memberSess = await verifySessionToken(cfg.sessionSecret, bearer, "member");
      const adminSess = await verifySessionToken(cfg.sessionSecret, bearer, "admin");
      const canSeePhones = Boolean(memberSess || adminSess);
      const role = path === "/api/workers" ? "worker" : "client";
      const r = await sbRest(
        cfg,
        `people?role=eq.${role}&verified=eq.true&select=id,role,name,phone,location,task,skills,rate,bio,avatar_color,available,verified,created_at&order=created_at.desc`,
      );
      if (!r.ok) return jsonResponse(req, 502, { error: `Could not load ${role}s.` });
      // deno-lint-ignore no-explicit-any
      return jsonResponse(req, 200, ((r.data as any[]) || []).map((row) => toPublicPerson(row, canSeePhones)));
    }

    if (method === "GET" && path === "/api/jobs") {
      const r = await sbRest(
        cfg,
        "jobs?select=id,title,category,location,pay,description,client_name,status,created_at&order=created_at.desc",
      );
      if (!r.ok) return jsonResponse(req, 502, { error: "Could not load jobs." });
      // deno-lint-ignore no-explicit-any
      return jsonResponse(req, 200, ((r.data as any[]) || []).map(toPublicJob));
    }

    // Captcha
    if (method === "GET" && path === "/api/captcha") {
      const ipHash = await hmacHex(cfg.sessionSecret, getClientIp(req));
      const allowed = await checkRateLimit(cfg, `captcha:${ipHash}`, 30, 900);
      if (!allowed) {
        return jsonResponse(req, 429, { error: "Too many verification requests. Please wait a few minutes." });
      }
      if (cfg.turnstileSiteKey && cfg.turnstileSecretKey) {
        return jsonResponse(req, 200, { mode: "turnstile", siteKey: cfg.turnstileSiteKey });
      }
      const a = Math.floor(3 + Math.random() * 9);
      const b = Math.floor(2 + Math.random() * 8);
      const useSub = Math.random() > 0.5 && a > b;
      const answer = useSub ? a - b : a + b;
      const useWord = Math.random() > 0.45;
      const question = useWord
        ? `What is ${WORD_NUMS[a]} ${useSub ? "minus" : "plus"} ${b}?`
        : `Solve: ${a} ${useSub ? "-" : "+"} ${b} = ?`;

      const answerHash = await hmacHex(cfg.sessionSecret, String(answer));
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const ins = await sbRest(cfg, "captcha_challenges", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: { answer_hash: answerHash, ip_hash: ipHash, expires_at: expiresAt },
      });
      // deno-lint-ignore no-explicit-any
      const rows = ins.data as any[];
      if (!ins.ok || !Array.isArray(rows) || !rows[0]?.id) {
        return jsonResponse(req, 502, { error: "Could not generate human verification challenge." });
      }
      return jsonResponse(req, 200, { mode: "challenge", id: rows[0].id, question });
    }

    // Member Auth: Signup
    if (method === "POST" && path === "/api/auth/signup") {
      const ipHash = await hmacHex(cfg.sessionSecret, getClientIp(req));
      const allowed = await checkRateLimit(cfg, `signup:${ipHash}`, 8, 3600);
      if (!allowed) {
        return jsonResponse(req, 429, { error: "Too many sign-up attempts from this connection. Please try again later." });
      }
      const body = await readJsonBody(req);
      const human = await verifyHumanSubmission(cfg, req, body);
      if (!human.ok) {
        return jsonResponse(req, human.status, { error: human.error, needCaptcha: Boolean(human.needCaptcha) });
      }

      const role = body.role === "client" ? "client" : body.role === "worker" ? "worker" : "";
      const name = cleanText(body.name, 100);
      const phone = cleanText(body.phone, 25);
      const email = cleanText(body.email, 160).toLowerCase();
      const location = cleanText(body.location, 100);
      const task = cleanText(body.task, 100);
      const rate = cleanText(body.rate, 60);
      const skills = parseSkills(body.skills);
      const bio = cleanMultiline(body.bio, 500);
      const password = String(body.password || "");

      if (!role) return jsonResponse(req, 400, { error: "Please select Worker or Client." });
      if (name.length < 2) return jsonResponse(req, 400, { error: "Please enter your full name or company name." });
      if (!isValidPhone(phone)) return jsonResponse(req, 400, { error: "Please enter a valid phone number." });
      if (!isValidEmail(email)) return jsonResponse(req, 400, { error: "Please enter a valid email address." });
      if (location.length < 2) return jsonResponse(req, 400, { error: "Please enter your location / area." });
      if (task.length < 2) return jsonResponse(req, 400, { error: "Please select a primary physical task." });
      if (password.length < 8 || password.length > 128) {
        return jsonResponse(req, 400, { error: "Password must be between 8 and 128 characters." });
      }

      const existing = await sbRest(cfg, `people?email=ilike.${encodeURIComponent(email)}&select=id&limit=1`);
      if (existing.ok && Array.isArray(existing.data) && existing.data.length > 0) {
        return jsonResponse(req, 409, { error: "An account with this email already exists. Please log in instead." });
      }

      const redirectTo = `${cfg.siteUrl}/`;
      const signupRes = await sbAuth(cfg, `signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
        method: "POST",
        body: { email, password, data: { name, role } },
      });
      // deno-lint-ignore no-explicit-any
      const sdata = signupRes.data as any;
      if (!signupRes.ok) {
        const msg = sdata?.msg || sdata?.error_description || sdata?.error || "Could not register account.";
        return jsonResponse(req, signupRes.status === 429 ? 429 : 400, { error: msg });
      }

      const createdUser = sdata?.user || sdata;
      const userId = createdUser?.id;
      if (!userId || (Array.isArray(createdUser.identities) && createdUser.identities.length === 0)) {
        return jsonResponse(req, 409, {
          error: "An account with this email already exists. Please log in or check your email for your verification link.",
        });
      }

      const insPerson = await sbRest(cfg, "people", {
        method: "POST",
        headers: { Prefer: "return=representation" },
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
          source: "self_signup",
        },
      });
      // deno-lint-ignore no-explicit-any
      const pRows = insPerson.data as any[];
      if (!insPerson.ok || !Array.isArray(pRows) || !pRows[0]) {
        await sbAuth(cfg, `admin/users/${encodeURIComponent(userId)}`, { method: "DELETE", serviceRole: true });
        return jsonResponse(req, 500, { error: "Could not save your profile. Please try again." });
      }

      return jsonResponse(req, 201, {
        ok: true,
        requiresEmailVerification: !createdUser.email_confirmed_at,
        message: "Account created! Please check your email inbox (and spam folder) and click the verification link to activate your profile.",
      });
    }

    // Member Auth: Resend verification
    if (method === "POST" && path === "/api/auth/resend-verification") {
      const ipHash = await hmacHex(cfg.sessionSecret, getClientIp(req));
      const allowed = await checkRateLimit(cfg, `resend:${ipHash}`, 3, 900);
      if (!allowed) {
        return jsonResponse(req, 429, { error: "Please wait a few minutes before requesting another verification email." });
      }
      const body = await readJsonBody(req);
      const email = cleanText(body.email, 160).toLowerCase();
      if (!isValidEmail(email)) return jsonResponse(req, 400, { error: "Please enter a valid email address." });

      await sbAuth(cfg, "resend", {
        method: "POST",
        body: { type: "signup", email, options: { emailRedirectTo: `${cfg.siteUrl}/` } },
      });
      return jsonResponse(req, 200, {
        ok: true,
        message: "If an unverified account exists for that email, a fresh verification link has been sent.",
      });
    }

    // Member Auth: Confirm email redirect session
    if (method === "POST" && path === "/api/auth/confirm-session") {
      const body = await readJsonBody(req);
      const accessToken = String(body.accessToken || "").trim();
      if (!accessToken) return jsonResponse(req, 400, { error: "Missing verification token." });

      const userRes = await sbAuth(cfg, "user", { method: "GET", bearerToken: accessToken });
      // deno-lint-ignore no-explicit-any
      const authUser = userRes.data as any;
      if (!userRes.ok || !authUser?.id) {
        return jsonResponse(req, 401, { error: "Verification link is invalid or expired." });
      }
      if (!authUser.email_confirmed_at) {
        return jsonResponse(req, 403, { error: "Email is not yet confirmed." });
      }

      const upd = await sbRest(cfg, `people?auth_user_id=eq.${encodeURIComponent(authUser.id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: { verified: true, updated_at: new Date().toISOString() },
      });
      // deno-lint-ignore no-explicit-any
      const rows = upd.data as any[];
      const person = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!person) return jsonResponse(req, 404, { error: "No matching profile found for this account." });

      const sessionToken = await signSessionToken(
        cfg.sessionSecret,
        { kind: "member", sub: person.id, authUserId: authUser.id, role: person.role },
        24 * 60 * 60 * 1000,
      );
      return jsonResponse(req, 200, { ok: true, token: sessionToken, user: toMemberSelfPerson(person) });
    }

    // Member Auth: Login
    if (method === "POST" && path === "/api/auth/login") {
      const ipHash = await hmacHex(cfg.sessionSecret, getClientIp(req));
      const allowed = await checkRateLimit(cfg, `login:${ipHash}`, 15, 900);
      if (!allowed) {
        return jsonResponse(req, 429, { error: "Too many login attempts. Please wait 15 minutes and try again." });
      }
      const body = await readJsonBody(req);
      const email = cleanText(body.email, 160).toLowerCase();
      const password = String(body.password || "");
      if (!isValidEmail(email) || !password) {
        return jsonResponse(req, 400, { error: "Please enter both your email and password." });
      }

      const authRes = await sbAuth(cfg, "token?grant_type=password", {
        method: "POST",
        body: { email, password },
      });
      // deno-lint-ignore no-explicit-any
      const adata = authRes.data as any;
      if (!authRes.ok || !adata?.user?.id) {
        const code = adata?.error_code || "";
        const msg = String(adata?.error_description || adata?.msg || "");
        if (code === "email_not_confirmed" || msg.toLowerCase().includes("not confirmed")) {
          return jsonResponse(req, 403, {
            error: "Please verify your email address using the link sent to your inbox before logging in.",
            needsEmailVerification: true,
          });
        }
        return jsonResponse(req, 401, { error: "Invalid email or password." });
      }

      const authUser = adata.user;
      if (!authUser.email_confirmed_at) {
        return jsonResponse(req, 403, {
          error: "Please verify your email address before logging in.",
          needsEmailVerification: true,
        });
      }

      const found = await sbRest(cfg, `people?auth_user_id=eq.${encodeURIComponent(authUser.id)}&select=*&limit=1`);
      // deno-lint-ignore no-explicit-any
      const fRows = found.data as any[];
      let person = Array.isArray(fRows) && fRows[0] ? fRows[0] : null;
      if (!person) return jsonResponse(req, 404, { error: "Account profile not found. Please contact the helpline." });

      if (!person.verified) {
        const upd = await sbRest(cfg, `people?id=eq.${encodeURIComponent(person.id)}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: { verified: true, updated_at: new Date().toISOString() },
        });
        // deno-lint-ignore no-explicit-any
        const uRows = upd.data as any[];
        if (upd.ok && Array.isArray(uRows) && uRows[0]) person = uRows[0];
      }

      const sessionToken = await signSessionToken(
        cfg.sessionSecret,
        { kind: "member", sub: person.id, authUserId: authUser.id, role: person.role },
        24 * 60 * 60 * 1000,
      );
      return jsonResponse(req, 200, { ok: true, token: sessionToken, user: toMemberSelfPerson(person) });
    }

    if (method === "GET" && path === "/api/auth/me") {
      const session = await verifySessionToken(cfg.sessionSecret, getBearerToken(req), "member");
      if (!session) return jsonResponse(req, 200, { authenticated: false });
      const found = await sbRest(cfg, `people?id=eq.${encodeURIComponent(String(session.sub))}&select=*&limit=1`);
      // deno-lint-ignore no-explicit-any
      const fRows = found.data as any[];
      const person = Array.isArray(fRows) && fRows[0] ? fRows[0] : null;
      if (!person || !person.verified) return jsonResponse(req, 200, { authenticated: false });
      return jsonResponse(req, 200, { authenticated: true, user: toMemberSelfPerson(person) });
    }

    if (method === "POST" && path === "/api/auth/logout") {
      return jsonResponse(req, 200, { ok: true });
    }

    // Admin Auth
    if (method === "POST" && path === "/api/admin/login") {
      const ipHash = await hmacHex(cfg.sessionSecret, getClientIp(req));
      const allowed = await checkRateLimit(cfg, `admin_login:${ipHash}`, 10, 900);
      if (!allowed) {
        return jsonResponse(req, 429, { error: "Too many admin login attempts. Please try again in 15 minutes." });
      }
      const body = await readJsonBody(req);
      const username = cleanText(body.username, 160);
      const password = String(body.password || "");
      if (!username || !password) {
        return jsonResponse(req, 400, { error: "Username and password are required." });
      }

      let authorizedAdmin: { sub: string; username: string } | null = null;

      if (cfg.adminUsername && cfg.adminPasswordHash) {
        if (
          timingSafeEqualStr(username, cfg.adminUsername) &&
          (await verifyStoredPassword(password, cfg.adminPasswordHash))
        ) {
          authorizedAdmin = { sub: "owner-env", username: cfg.adminUsername };
        }
      }

      if (!authorizedAdmin && isValidEmail(username.toLowerCase())) {
        const authRes = await sbAuth(cfg, "token?grant_type=password", {
          method: "POST",
          body: { email: username.toLowerCase(), password },
        });
        // deno-lint-ignore no-explicit-any
        const adata = authRes.data as any;
        if (authRes.ok && adata?.user?.id && adata.user.email_confirmed_at) {
          const admCheck = await sbRest(
            cfg,
            `admin_users?user_id=eq.${encodeURIComponent(adata.user.id)}&select=user_id,email&limit=1`,
          );
          // deno-lint-ignore no-explicit-any
          const aRows = admCheck.data as any[];
          if (admCheck.ok && Array.isArray(aRows) && aRows[0]) {
            authorizedAdmin = { sub: adata.user.id, username: aRows[0].email };
          }
        }
      }

      if (!authorizedAdmin) {
        return jsonResponse(req, 401, { error: "Invalid admin credentials." });
      }

      const sessionToken = await signSessionToken(
        cfg.sessionSecret,
        { kind: "admin", sub: authorizedAdmin.sub, username: authorizedAdmin.username },
        8 * 60 * 60 * 1000,
      );
      return jsonResponse(req, 200, { ok: true, token: sessionToken, admin: { username: authorizedAdmin.username } });
    }

    if (method === "GET" && path === "/api/admin/me") {
      const session = await verifySessionToken(cfg.sessionSecret, getBearerToken(req), "admin");
      if (!session) return jsonResponse(req, 200, { authenticated: false });
      return jsonResponse(req, 200, { authenticated: true, admin: { username: session.username } });
    }

    if (method === "POST" && path === "/api/admin/logout") {
      return jsonResponse(req, 200, { ok: true });
    }

    // Protected Admin Routes
    if (path.startsWith("/api/admin/")) {
      const adminSess = await verifySessionToken(cfg.sessionSecret, getBearerToken(req), "admin");
      if (!adminSess) {
        return jsonResponse(req, 401, { error: "Admin authentication required." });
      }

      if (method === "GET" && path === "/api/admin/users") {
        const r = await sbRest(cfg, "people?select=*&order=created_at.desc");
        if (!r.ok) return jsonResponse(req, 502, { error: "Could not load users." });
        // deno-lint-ignore no-explicit-any
        return jsonResponse(req, 200, ((r.data as any[]) || []).map(toAdminPerson));
      }

      if (method === "POST" && path === "/api/admin/people") {
        const body = await readJsonBody(req);
        const role = body.role === "client" ? "client" : body.role === "worker" ? "worker" : "";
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
          return jsonResponse(req, 400, { error: "Role, valid name, valid phone, location, and physical task are required." });
        }
        if (email && !isValidEmail(email)) {
          return jsonResponse(req, 400, { error: "Optional email address is invalid." });
        }

        const ins = await sbRest(cfg, "people", {
          method: "POST",
          headers: { Prefer: "return=representation" },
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
            source: "admin",
          },
        });
        // deno-lint-ignore no-explicit-any
        const rows = ins.data as any[];
        if (!ins.ok || !Array.isArray(rows) || !rows[0]) {
          if (ins.status === 409) return jsonResponse(req, 409, { error: "A person with that email already exists." });
          return jsonResponse(req, 502, { error: "Could not save person to database." });
        }
        return jsonResponse(req, 201, { ok: true, user: toAdminPerson(rows[0]) });
      }

      const verifyMatch = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})\/verify$/i);
      if (method === "PATCH" && verifyMatch) {
        const id = verifyMatch[1];
        const upd = await sbRest(cfg, `people?id=eq.${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: { verified: true, updated_at: new Date().toISOString() },
        });
        // deno-lint-ignore no-explicit-any
        const rows = upd.data as any[];
        if (!upd.ok || !Array.isArray(rows) || !rows[0]) {
          return jsonResponse(req, 404, { error: "Person not found." });
        }
        return jsonResponse(req, 200, { ok: true, user: toAdminPerson(rows[0]) });
      }

      const delPersonMatch = path.match(/^\/api\/admin\/people\/([0-9a-f-]{36})$/i);
      if (method === "DELETE" && delPersonMatch) {
        const id = delPersonMatch[1];
        const del = await sbRest(cfg, `people?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!del.ok) return jsonResponse(req, 502, { error: "Could not delete record." });
        return jsonResponse(req, 200, { ok: true });
      }

      if (method === "POST" && path === "/api/admin/jobs") {
        const body = await readJsonBody(req);
        const title = cleanText(body.title, 140);
        const category = cleanText(body.category, 80);
        const location = cleanText(body.location, 100);
        const pay = cleanText(body.pay, 60) || "Negotiable";
        const clientName = cleanText(body.client, 100) || "UkAaB Hub (Admin)";
        const description = cleanMultiline(body.description, 800);

        if (title.length < 3 || category.length < 2 || location.length < 2) {
          return jsonResponse(req, 400, { error: "Task title, category, and location are required." });
        }

        const ins = await sbRest(cfg, "jobs", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: { title, category, location, pay, client_name: clientName, description, status: "Open" },
        });
        // deno-lint-ignore no-explicit-any
        const rows = ins.data as any[];
        if (!ins.ok || !Array.isArray(rows) || !rows[0]) {
          return jsonResponse(req, 502, { error: "Could not publish physical task." });
        }
        return jsonResponse(req, 201, { ok: true, job: toPublicJob(rows[0]) });
      }

      const delJobMatch = path.match(/^\/api\/admin\/jobs\/([0-9a-f-]{36})$/i);
      if (method === "DELETE" && delJobMatch) {
        const id = delJobMatch[1];
        const del = await sbRest(cfg, `jobs?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!del.ok) return jsonResponse(req, 502, { error: "Could not delete job." });
        return jsonResponse(req, 200, { ok: true });
      }
    }

    return jsonResponse(req, 404, { error: "API endpoint not found." });
  } catch (err) {
    if (err instanceof Error && err.message === "PAYLOAD_TOO_LARGE") {
      return jsonResponse(req, 413, { error: "Request body too large." });
    }
    return jsonResponse(req, 400, { error: "Invalid request payload." });
  }
});
