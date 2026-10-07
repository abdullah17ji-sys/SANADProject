import { headers } from "next/headers";
import { verifyCertificate } from "@/repositories/student-certificate-repository";
import { CertificateView } from "@/app/certificates/[code]/certificate-view";

export const metadata = { title: "Certificate | SANAD" };
export const dynamic = "force-dynamic";

/**
 * Public certificate page (FR85 verify, FR60 download). Works signed out:
 * anyone with the code sees the certificate and whether it's valid. Nothing
 * beyond what the certificate itself shows is ever loaded (NFR12).
 */
export default async function CertificatePage({ params }) {
  const { code } = await params;
  const certificate = await verifyCertificate(code);
  // The printed link must be absolute; built on the server so both renders match.
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto =
    h.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  const origin = host ? `${proto}://${host}` : "";
  return (
    <CertificateView code={code} certificate={certificate} origin={origin} />
  );
}
