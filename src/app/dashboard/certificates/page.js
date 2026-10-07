import { redirect } from "next/navigation";
import { listMyCertificates } from "@/repositories/student-certificate-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";
import { MyCertificatesView } from "@/app/dashboard/certificates/my-certificates-view";

export const metadata = { title: "My certificates | SANAD" };
export const dynamic = "force-dynamic";

/** FR59: every certificate the student earned. */
export default async function MyCertificatesPage() {
  // Instructor accounts don't take courses as students.
  if (await isInstructorAccount()) redirect("/dashboard");
  const certificates = await listMyCertificates();
  return <MyCertificatesView certificates={certificates} />;
}
