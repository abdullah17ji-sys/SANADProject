import { createClient } from "@/lib/supabase/server";

export async function getAccountSecuritySession() {
  const client = await createClient();
  const { data, error } = await client.auth.getUser();
  return error || !data?.user ? null : { client, user: data.user };
}

export async function requestRecoveryEmail(email, redirectTo) {
  const client = await createClient();
  return client.auth.resetPasswordForEmail(email, { redirectTo });
}

export async function verifyRecoveryToken(token) {
  const client = await createClient();
  // A pre-existing login is not proof of recovery. Every reset consumes a real
  // Supabase recovery token before updating this newly authenticated session.
  const { data, error } = await client.auth.verifyOtp({
    token_hash: token,
    type: "recovery",
  });
  if (error || !data?.session || !data?.user) return null;
  const { data: verified, error: userError } = await client.auth.getUser();
  if (userError || verified?.user?.id !== data.user.id) return null;
  return {
    client,
    user: verified.user,
    accessToken: data.session.access_token,
  };
}

export async function updateSessionPassword(session, password) {
  // Never an admin call and never a browser-provided target ID.
  return session.client.auth.updateUser({ password });
}
