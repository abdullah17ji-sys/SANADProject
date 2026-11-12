/**
 * OTP abuse control: send throttling, resend cooldown, attempt limits,
 * our own OTP expiry ceiling, and single-use (anti-replay) challenges.
 *
 * STORAGE: in-process Map. This is correct for a single server (incl. `next
 * dev` and a single long-lived Node container) but resets on restart and is
 * NOT shared across instances. On serverless/multi-instance hosting each
 * instance keeps its own counters, which weakens — but does not remove — the
 * limits. Swap `store` for Redis/Upstash or a Postgres table before scaling
 * horizontally. See authenticationTestCases.md (AUTH-043..045).
 *
 * Authentica enforces its own limits too; ours are defence-in-depth and, for
 * expiry/replay, a strictly tighter ceiling than whatever the provider allows.
 */

export const LIMITS = Object.freeze({
  OTP_TTL_MS: 5 * 60 * 1000, // our enforced maximum code lifetime
  MAX_ATTEMPTS: 5, // wrong guesses per issued code
  RESEND_COOLDOWN_MS: 60 * 1000,
  SEND_WINDOW_MS: 60 * 60 * 1000,
  MAX_SENDS_PER_CONTACT: 5,
  MAX_SENDS_PER_IP: 20,
  MAX_VERIFIES_PER_IP: 30,
  SWEEP_INTERVAL_MS: 10 * 60 * 1000,
});

const store = new Map();
let lastSweep = Date.now();

function bucket(key) {
  let b = store.get(key);
  if (!b) {
    b = { sends: [], verifies: [], challenge: null };
    store.set(key, b);
  }
  return b;
}

function prune(list, now, windowMs) {
  let i = 0;
  while (i < list.length && now - list[i] > windowMs) i += 1;
  return i === 0 ? list : list.slice(i);
}

function sweep(now) {
  if (now - lastSweep < LIMITS.SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  for (const [key, b] of store) {
    b.sends = prune(b.sends, now, LIMITS.SEND_WINDOW_MS);
    b.verifies = prune(b.verifies, now, LIMITS.SEND_WINDOW_MS);
    const staleChallenge =
      b.challenge && now - b.challenge.issuedAt > LIMITS.OTP_TTL_MS;
    if (staleChallenge) b.challenge = null;
    if (!b.sends.length && !b.verifies.length && !b.challenge)
      store.delete(key);
  }
}

/** Test-only reset. */
export function __resetRateLimits() {
  store.clear();
  lastSweep = Date.now();
}

/**
 * Gate an OTP send. Returns {ok:true} or {ok:false, reason, retryAfterMs}.
 * Reasons are for server logs and Retry-After only — never surface which
 * limit fired in a way that distinguishes a registered contact.
 */
export function checkSendAllowed(contactKey, ipKey, now = Date.now()) {
  sweep(now);
  const c = bucket(contactKey);
  const ip = bucket(ipKey);

  c.sends = prune(c.sends, now, LIMITS.SEND_WINDOW_MS);
  ip.sends = prune(ip.sends, now, LIMITS.SEND_WINDOW_MS);

  const last = c.sends[c.sends.length - 1];
  if (last !== undefined && now - last < LIMITS.RESEND_COOLDOWN_MS) {
    return {
      ok: false,
      reason: "cooldown",
      retryAfterMs: LIMITS.RESEND_COOLDOWN_MS - (now - last),
    };
  }
  if (c.sends.length >= LIMITS.MAX_SENDS_PER_CONTACT) {
    return {
      ok: false,
      reason: "contact_quota",
      retryAfterMs: LIMITS.SEND_WINDOW_MS - (now - c.sends[0]),
    };
  }
  if (ip.sends.length >= LIMITS.MAX_SENDS_PER_IP) {
    return {
      ok: false,
      reason: "ip_quota",
      retryAfterMs: LIMITS.SEND_WINDOW_MS - (now - ip.sends[0]),
    };
  }
  return { ok: true };
}

/**
 * Record a successful send and open a fresh challenge. Opening a new challenge
 * resets the attempt counter and supersedes any previous one, so a code from
 * an earlier request can no longer be spent through our endpoint.
 */
export function recordSend(contactKey, ipKey, now = Date.now()) {
  const c = bucket(contactKey);
  const ip = bucket(ipKey);
  c.sends.push(now);
  ip.sends.push(now);
  c.challenge = { issuedAt: now, attempts: 0 };
}

/**
 * Gate a verification attempt. Requires a live, unexpired challenge — which
 * enforces our OTP_TTL_MS ceiling and blocks verification for a contact that
 * never requested a code (stops blind brute-forcing of arbitrary addresses).
 */
export function checkVerifyAllowed(contactKey, ipKey, now = Date.now()) {
  sweep(now);
  const c = bucket(contactKey);
  const ip = bucket(ipKey);

  ip.verifies = prune(ip.verifies, now, LIMITS.SEND_WINDOW_MS);
  if (ip.verifies.length >= LIMITS.MAX_VERIFIES_PER_IP) {
    return { ok: false, reason: "ip_quota" };
  }
  if (!c.challenge) return { ok: false, reason: "no_challenge" };
  if (now - c.challenge.issuedAt > LIMITS.OTP_TTL_MS) {
    c.challenge = null;
    return { ok: false, reason: "expired" };
  }
  if (c.challenge.attempts >= LIMITS.MAX_ATTEMPTS) {
    return { ok: false, reason: "too_many_attempts" };
  }
  return { ok: true };
}

/** Count a wrong guess. At the cap the challenge is burned entirely. */
export function recordFailedVerify(contactKey, ipKey, now = Date.now()) {
  const c = bucket(contactKey);
  const ip = bucket(ipKey);
  ip.verifies.push(now);
  if (!c.challenge) return;
  c.challenge.attempts += 1;
  if (c.challenge.attempts >= LIMITS.MAX_ATTEMPTS) c.challenge = null;
}

/** Consume the challenge on success — the same code cannot be replayed. */
export function consumeChallenge(contactKey, ipKey, now = Date.now()) {
  const c = bucket(contactKey);
  const ip = bucket(ipKey);
  ip.verifies.push(now);
  c.challenge = null;
}
