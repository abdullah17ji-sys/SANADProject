import { notFound } from "next/navigation";
import { getFlashcardDeck } from "@/services/flashcard-service";
import { loadStudentCourse } from "../data";
import { FlashcardsView } from "./flashcards-view";

export const dynamic = "force-dynamic";
// Card generation runs in after() of this route's actions.
export const maxDuration = 60;
export const metadata = { title: "Flashcards | SANAD" };

/** FR53: the course's AI flashcards. Enrolled students study; the owner previews. */
export default async function FlashcardsPage({ params }) {
  const { courseId } = await params;
  const course = await loadStudentCourse(courseId);
  if (!course) notFound();

  const deck = await getFlashcardDeck(courseId);
  if (!deck.ok) notFound();

  return <FlashcardsView courseId={courseId} deck={deck} />;
}
