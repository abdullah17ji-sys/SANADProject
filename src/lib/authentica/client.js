/**
 * Authentica REST client (server-only).
 *
 * Response shapes below were confirmed against the live API, not assumed —
 * the public README advertises a flat {"verified": true} that the API does
 * not actually return:
 *
 *   balance  200 -> {"success":true,"data":{"balance":"100.00"},"message":"..."}
 *   verify   422 -> {"status":false,"message":"Failed to verify OTP"}
 *   bad key  401 -> {"errors":[{"message":"Unauthorized"}]}
 *
 * Because the success shape of verify-otp is not publicly documented, parsing
 * is FAIL-CLOSED: a response only counts as verified when the call returned a
 * 2xx AND an explicit positive flag is present. Anything ambiguous is treated
 * as a failed verification. Never relax this — a permissive parse here is a
 * full authentication bypass.
 */

const BASE_URL = "https://api.authentica.sa/api/v2";
const DEFAULT_TIMEOUT_MS = 10_000;

export class AuthenticaError extends Error {
  constructor(kind, message, status) {
    super(message);
    this.name = "AuthenticaError";
    this.kind = kind; // "config" | "network" | "timeout" | "upstream" | "rejected"
    this.status = status ?? null;
  }
}

function apiKey() {
  const key = process.env.AUTHENTICA_API_KEY;
  if (!key) {
    throw new AuthenticaError("config", "AUTHENTICA_API_KEY is not set");
  }
  return key;
}

async function request(path, body, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  // Resolved BEFORE the try block on purpose: a missing key is a config fault,
  // and throwing it inside would let the catch below relabel it as a network
  // error, hiding a deployment mistake behind "try again later" forever.
  const key = apiKey();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "X-Authorization": key,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new AuthenticaError("timeout", "Authentica request timed out");
    }
    throw new AuthenticaError("network", "Authentica is unreachable");
  } finally {
    clearTimeout(timer);
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null; // non-JSON body; handled by the status checks below
  }
  return { res, payload };
}

/**
 * True only when the payload carries an explicit positive flag.
 * Absent/unknown flags are NOT treated as success.
 */
function isExplicitlyPositive(payload) {
  if (!payload || typeof payload !== "object") return false;
  if (payload.status === true) return true;
  if (payload.success === true) return true;
  if (payload.verified === true) return true;
  return false;
}

function isExplicitlyNegative(payload) {
  if (!payload || typeof payload !== "object") return true;
  return (
    payload.status === false ||
    payload.success === false ||
    payload.verified === false ||
    Array.isArray(payload.errors)
  );
}

export async function sendOtp({ channel, email, phone, templateId }) {
  const body = { method: channel === "email" ? "email" : "whatsapp" };
  if (channel === "email") body.email = email;
  else body.phone = phone;

  // Templates are per-channel at Authentica: sending a WhatsApp template with
  // method "email" fails with 422 "Not valid template for email method".
  const configuredTemplate =
    templateId ??
    (channel === "email"
      ? process.env.AUTHENTICA_EMAIL_TEMPLATE_ID
      : process.env.AUTHENTICA_TEMPLATE_ID);
  if (configuredTemplate) body.template_id = Number(configuredTemplate);

  const { res, payload } = await request("/send-otp", body);

  if (res.status === 401 || res.status === 403) {
    throw new AuthenticaError(
      "config",
      "Authentica rejected the API key",
      res.status,
    );
  }
  if (res.status === 429) {
    throw new AuthenticaError("rejected", "Authentica rate limit reached", 429);
  }
  if (!res.ok || !isExplicitlyPositive(payload)) {
    throw new AuthenticaError(
      "upstream",
      payload?.message || "Authentica could not send the code",
      res.status,
    );
  }
  return true;
}

/**
 * Returns true ONLY on a confirmed-valid OTP. A wrong or expired code returns
 * false (Authentica answers 422 {"status":false}). Transport problems throw,
 * so callers can distinguish "wrong code" from "provider down" — the two must
 * never be conflated, or an outage would let anyone in.
 */
export async function verifyOtp({ channel, email, phone, otp }) {
  const body = { otp: String(otp) };
  if (channel === "email") body.email = email;
  else body.phone = phone;

  const { res, payload } = await request("/verify-otp", body);

  if (res.status === 401 || res.status === 403) {
    throw new AuthenticaError(
      "config",
      "Authentica rejected the API key",
      res.status,
    );
  }
  // 422 is the documented-by-observation "bad OTP" response.
  if (res.status === 422 || (res.status >= 400 && res.status < 500)) {
    return false;
  }
  if (res.status >= 500) {
    throw new AuthenticaError(
      "upstream",
      "Authentica is unavailable",
      res.status,
    );
  }
  if (!res.ok) return false;
  if (isExplicitlyNegative(payload)) return false;
  return isExplicitlyPositive(payload);
}

export async function getBalance() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE_URL}/balance`, {
      headers: { "X-Authorization": apiKey(), Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || !isExplicitlyPositive(payload)) return null;
    return payload?.data?.balance ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
