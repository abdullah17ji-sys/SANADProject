/**
 * Words that end up INSIDE the published course (material titles, deck headings, quiz titles).
 * They follow the course language (project.language), not the instructor's UI locale, so they
 * live here rather than in the UI message files.
 */
const LABELS = {
  en: {
    introduction: "Introduction",
    keyPoints: "Key points",
    example: "Example",
    glossary: "Glossary",
    activity: "Practice activity",
    summary: "Summary",
    notes: "Lesson notes",
    video: "Video",
    quiz: "Quiz",
    finalExam: "Final exam",
    readingMinutes: (n) => `${n} min read`,
    lesson: (n) => `Lesson ${n}`,
    continued: (i, n) => `(${i}/${n})`,
  },
  ar: {
    introduction: "مقدمة",
    keyPoints: "النقاط الرئيسية",
    example: "مثال",
    glossary: "المصطلحات",
    activity: "نشاط تطبيقي",
    summary: "الخلاصة",
    notes: "ملاحظات الدرس",
    video: "فيديو",
    quiz: "اختبار",
    finalExam: "الاختبار النهائي",
    readingMinutes: (n) => `قراءة ${n} دقيقة`,
    lesson: (n) => `الدرس ${n}`,
    continued: (i, n) => `(${i}/${n})`,
  },
};

/** @param {"ar" | "en" | string} language */
export function courseLabels(language) {
  return LABELS[language] ?? LABELS.en;
}
