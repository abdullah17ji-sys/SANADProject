import { notFound } from "next/navigation";
import { getCertificateSettings } from "@/repositories/certificate-repository";
import { CertificateSettings } from "@/app/dashboard/courses/[courseId]/certificate/certificate-settings";

export const metadata = { title: "Certificate | SANAD" };
export const dynamic = "force-dynamic";

export default async function CourseCertificatePage({ params }) {
  const { courseId } = await params;
  // null for "doesn't exist" AND "not yours" (the layout already 404s too).
  const data = await getCertificateSettings(courseId);
  if (!data) notFound();
  return <CertificateSettings data={data} />;
}
