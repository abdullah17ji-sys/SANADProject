/**
 * Contact identity: validation + normalisation.
 *
 * Normalisation is the first line of defence against duplicate accounts. Every
 * lookup and every user creation MUST go through these functions, so that
 * "05xxxxxxxx", "+9665xxxxxxxx" and "٠٥xxxxxxxx" all resolve to one identity.
 */

// Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits. The app is
// Arabic-first, so users on an Arabic keyboard genuinely type these.
const ARABIC_INDIC_OFFSET = 0x0660;
const EASTERN_ARABIC_OFFSET = 0x06f0;

export function toAsciiDigits(input) {
  if (typeof input !== "string") return "";
  let out = "";
  for (const ch of input) {
    const code = ch.codePointAt(0);
    if (code >= ARABIC_INDIC_OFFSET && code <= ARABIC_INDIC_OFFSET + 9) {
      out += String(code - ARABIC_INDIC_OFFSET);
    } else if (
      code >= EASTERN_ARABIC_OFFSET &&
      code <= EASTERN_ARABIC_OFFSET + 9
    ) {
      out += String(code - EASTERN_ARABIC_OFFSET);
    } else {
      out += ch;
    }
  }
  return out;
}

// Deliberately conservative. Not RFC 5322 — that accepts things no provider
// will deliver to. Length caps avoid pathological input.
const EMAIL_RE =
  /^[^\s@,;:<>()[\]\\"]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;

export function normalizeEmail(input) {
  if (typeof input !== "string") return null;
  const trimmed = input.trim().toLowerCase();
  if (trimmed.length < 6 || trimmed.length > 254) return null;
  const [local] = trimmed.split("@");
  if (!local || local.length > 64) return null;
  if (trimmed.includes("..")) return null;
  if (!EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

export function isValidEmail(input) {
  return normalizeEmail(input) !== null;
}

/**
 * Saudi mobile numbers only. After the 966 country code a mobile is always
 * 9 digits beginning with 5. Accepts 05xxxxxxxx, 5xxxxxxxx, 9665xxxxxxxx,
 * +9665xxxxxxxx, 009665xxxxxxxx, with spaces/dashes/parens and Arabic digits.
 *
 * Returns strict E.164 (+9665xxxxxxxx) or null. Authentica requires E.164.
 */
export function normalizeSaudiPhone(input) {
  if (typeof input !== "string") return null;
  let s = toAsciiDigits(input).trim();
  s = s.replace(/[\s()\-.‏‎ ]/g, "");
  if (!s) return null;

  if (s.startsWith("00")) s = "+" + s.slice(2);
  const hadPlus = s.startsWith("+");
  if (hadPlus) s = s.slice(1);

  if (!/^\d+$/.test(s)) return null;

  let national;
  if (s.startsWith("966")) {
    national = s.slice(3);
  } else if (hadPlus) {
    return null; // an explicit +<country> that isn't Saudi
  } else if (s.startsWith("0")) {
    national = s.slice(1);
  } else {
    national = s;
  }

  // Tolerate 9660 5xxxxxxxx — a common paste error.
  if (national.startsWith("0")) national = national.slice(1);

  if (!/^5\d{8}$/.test(national)) return null;
  return "+966" + national;
}

export function isValidSaudiPhone(input) {
  return normalizeSaudiPhone(input) !== null;
}

export const CHANNELS = Object.freeze(["email", "whatsapp"]);

/**
 * Resolves untrusted {contact, channel} into a canonical identity, or null.
 * Callers must never touch the raw input again after this.
 */
export function normalizeContact(contact, channel) {
  if (!CHANNELS.includes(channel)) return null;
  if (channel === "email") {
    const email = normalizeEmail(contact);
    return email ? { channel: "email", email, value: email } : null;
  }
  const phone = normalizeSaudiPhone(contact);
  return phone ? { channel: "whatsapp", phone, value: phone } : null;
}

/** Stable key for rate-limit buckets. Never logged in full. */
export function contactKey(identity) {
  return `${identity.channel === "email" ? "e" : "p"}:${identity.value}`;
}

/** Masked form for logs/UI. Never log a raw contact. */
export function maskContact(identity) {
  if (!identity) return "unknown";
  if (identity.channel === "email") {
    const [local, domain] = identity.email.split("@");
    const head = local.slice(0, 2);
    return `${head}${"*".repeat(Math.max(1, local.length - 2))}@${domain}`;
  }
  return `${identity.phone.slice(0, 5)}****${identity.phone.slice(-2)}`;
}
