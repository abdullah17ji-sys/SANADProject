import { redirect } from "next/navigation";
import { CODE_PATTERN } from "@/lib/certificates/validation";
import { VerifyForm } from "@/app/verify/verify-form";

export const metadata = { title: "Verify a certificate | SANAD" };
export const dynamic = "force-dynamic";

/** Public: enter a certificate code, land on its page (FR85). */
export default async function VerifyPage({ searchParams }) {
  const { code } = await searchParams;
  const value = typeof code === "string" ? code.trim() : "";
  if (CODE_PATTERN.test(value)) redirect(`/certificates/${value}`);
  return <VerifyForm initial={value} invalid={Boolean(value)} />;
}
