import { z } from "zod";

// At least the project's Supabase minimum (6); eight is the UI minimum here.
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const passwordSchema = z
  .object({
    password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
    confirmation: z.string(),
  })
  .strict()
  .refine((value) => value.password === value.confirmation, {
    path: ["confirmation"],
    message: "mismatch",
  });
export const recoveryEmailSchema = z.string().trim().email().max(254);
export const recoveryTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32,256}$/);

export function passwordError(input) {
  const parsed = passwordSchema.safeParse(input);
  if (parsed.success) return null;
  return parsed.error.issues.some((issue) => issue.message === "mismatch")
    ? "mismatch"
    : "passwordLength";
}

/** Phone-linked users can enter mintForPhone(), which overwrites their password. */
export function passwordCapability(user) {
  if (!user) return "signedOut";
  if (
    user.phone ||
    user.identities?.some((identity) => identity.provider === "phone")
  )
    return "phoneUnsupported";
  if (!user.email || !user.email_confirmed_at) return "emailRequired";
  return "supported";
}

/** Configuration only: no request Host, next parameter or submitted URL is trusted. */
export function recoveryDestination(env = process.env) {
  if (
    env.NODE_ENV === "development" &&
    env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:54321"
  ) {
    return "http://127.0.0.1:3000/reset-password";
  }
  const root = env.NEXT_PUBLIC_ROOT_DOMAIN;
  if (!root || !/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/i.test(root)) return null;
  return `https://${root.toLowerCase()}/reset-password`;
}

export function recoveryTokenFromFragment(fragment) {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  const token = params.get("token_hash");
  return params.get("type") === "recovery" &&
    recoveryTokenSchema.safeParse(token).success
    ? token
    : null;
}
