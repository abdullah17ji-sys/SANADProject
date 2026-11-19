"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { siteKeyFromHeaders } from "@/lib/auth/active-session";
import {
  changeAccountPassword,
  completePasswordRecovery,
  sendPasswordRecovery,
} from "@/services/account-security-service";

function passwordInput(formData) {
  return {
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  };
}

export async function changePasswordAction(_previous, formData) {
  const result = await changeAccountPassword(passwordInput(formData));
  if (result.ok) revalidatePath("/dashboard/settings/security");
  return result;
}

export async function forgotPasswordAction(_previous, formData) {
  return sendPasswordRecovery(formData.get("email"));
}

export async function resetPasswordAction(_previous, formData) {
  return completePasswordRecovery(
    passwordInput(formData),
    formData.get("token_hash"),
    { site: siteKeyFromHeaders(await headers()) },
  );
}
