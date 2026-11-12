"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { idSchema } from "@/lib/courses/validation";
import {
  markFlashcard,
  prepareFlashcards,
  restartFlashcards,
} from "@/services/flashcard-service";

/**
 * Flashcard Server Actions (FR53 / FR76). Reachable by direct POST, so each validates its
 * input; the service re-checks the caller's access to the course.
 */

/** Starts generating missing cards after the response; the page polls for them. */
export async function prepareFlashcardsAction(courseId) {
  if (!idSchema.safeParse(courseId).success) return { error: "invalid" };
  after(async () => {
    try {
      const result = await prepareFlashcards(courseId);
      if (!result.ok)
        console.warn("[flashcards] prepare refused:", result.reason);
    } catch (error) {
      console.error("[flashcards] prepare failed:", error);
    }
  });
  return { ok: true };
}

const markSchema = z.object({
  courseId: idSchema,
  conceptId: idSchema,
  status: z.enum(["known", "review"]),
});

export async function markFlashcardAction(input) {
  const parsed = markSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const result = await markFlashcard(parsed.data);
  return result.ok ? { ok: true } : { error: result.reason };
}

export async function restartFlashcardsAction(courseId) {
  if (!idSchema.safeParse(courseId).success) return { error: "invalid" };
  const result = await restartFlashcards(courseId);
  if (!result.ok) return { error: result.reason };
  revalidatePath(`/dashboard/learning/${courseId}/flashcards`);
  return { ok: true };
}
