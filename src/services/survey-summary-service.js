import { chatJson } from "@/lib/ai/llm";
import {
  SUMMARY_LIMITS,
  buildSummaryMessages,
  normalizeSummary,
  summaryOutputSchema,
} from "@/lib/surveys/summary";
import {
  getAnswerSummary,
  getSurvey,
  saveAnswerSummary,
} from "@/repositories/survey-repository";

/**
 * FR88: summarize the open-text answers of one survey question for the course owner.
 *
 * It works from get_survey_results(), so it sees exactly what the owner already sees:
 * nothing until 5 responses (NFR11), never who wrote what. A summary is stored per question
 * and language and reused until a new response arrives.
 */

const defaultDeps = {
  getSurvey,
  getCachedSummary: getAnswerSummary,
  saveSummary: saveAnswerSummary,
  chatJson,
};

function findOpenQuestion(results, questionId, language) {
  const own = (results.questions ?? []).find((q) => q.id === questionId);
  if (own) return { ...own, prompt: own.text };
  const platform = (results.platformQuestions ?? []).find(
    (q) => q.id === questionId,
  );
  if (platform)
    return {
      ...platform,
      prompt: language === "ar" ? platform.textAr : platform.textEn,
    };
  return null;
}

export async function summarizeOpenAnswers(
  { courseId, questionId, locale },
  deps = defaultDeps,
) {
  const language = locale === "ar" ? "ar" : "en";
  const loaded = await deps.getSurvey(courseId);
  if (!loaded?.survey) return { ok: false, reason: "not_found" };
  const { survey } = loaded;
  const { results } = survey;
  if (!Array.isArray(results?.questions))
    return { ok: false, reason: "hidden" };

  const question = findOpenQuestion(results, questionId, language);
  if (!question || question.type !== "open_text")
    return { ok: false, reason: "not_found" };
  if (question.texts.length < SUMMARY_LIMITS.minTexts)
    return { ok: false, reason: "too_few" };

  const cached = await deps.getCachedSummary({
    surveyId: survey.id,
    questionId,
    language,
  });
  if (cached && cached.responseCount === results.responseCount) {
    return { ok: true, summary: cached.summary, themes: cached.themes };
  }

  let summary;
  try {
    const raw = await deps.chatJson({
      ...buildSummaryMessages({
        question: question.prompt,
        texts: question.texts,
        language,
      }),
      schema: summaryOutputSchema,
      temperature: 0.2,
    });
    summary = normalizeSummary(raw, question.texts.length);
  } catch (error) {
    console.warn("[survey] summary unavailable:", error?.message);
    return { ok: false, reason: "ai_unavailable" };
  }

  await deps.saveSummary({
    surveyId: survey.id,
    questionId,
    language,
    responseCount: results.responseCount,
    ...summary,
  });
  return { ok: true, ...summary };
}
