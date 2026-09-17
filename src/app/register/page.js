import { redirect } from "next/navigation";

/**
 * OTP makes sign-in and sign-up the same action, so there is one flow at
 * /login. This route is kept because the footer and existing links point at
 * it — it permanently forwards rather than 404s.
 */
export default function RegisterPage() {
  redirect("/login");
}
