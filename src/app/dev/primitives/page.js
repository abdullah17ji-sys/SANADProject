import { notFound } from "next/navigation";
import { PrimitivesPreview } from "./primitives-preview";

export const metadata = { robots: { index: false, follow: false } };

// A development-only gallery of the shared UI primitives. Production gets a 404.
export default function DevPrimitivesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PrimitivesPreview />;
}
