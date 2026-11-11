import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { idSchema } from "@/lib/courses/validation";
import { slugFromHost, requestHost } from "@/lib/academies/url";
import {
  academyCoursesBase,
  joinAcademyHref,
} from "@/lib/academies/public-page";
import { getPublicAcademy } from "@/repositories/academy-repository";
import { getCourseForStudent } from "@/repositories/learning-repository";
import { listCourseQuizzes } from "@/repositories/student-quiz-repository";
import { getCourseSurvey } from "@/repositories/student-survey-repository";
import { getCourseCertificate } from "@/repositories/student-certificate-repository";
import { AcademyCourseView } from "@/app/a/[slug]/courses/[courseId]/academy-course-view";

export const dynamic = "force-dynamic";

export default async function AcademyCoursePage({ params }) {
  const { slug, courseId } = await params;
  if (!idSchema.safeParse(courseId).success) notFound();

  const [academy, course, requestHeaders] = await Promise.all([
    getPublicAcademy(slug),
    getCourseForStudent(courseId),
    headers(),
  ]);
  if (!academy) notFound();

  const onOwnSubdomain = slugFromHost(requestHost(requestHeaders)) === slug;
  const home = onOwnSubdomain ? "/" : `/a/${slug}`;
  const back = `${academyCoursesBase(slug, { onOwnSubdomain })}/${courseId}`;
  const loginHref = joinAcademyHref(slug, { back });

  // Signed out: only the public card is known, so show it with a join link.
  if (!course) {
    const listed = academy.courses.find((c) => c.id === courseId);
    if (!listed) notFound();
    return (
      <AcademyCourseView
        academy={academy}
        home={home}
        course={{
          ...listed,
          isEnrolled: false,
          materials: [],
          academy: { name: academy.name },
        }}
        loginHref={loginHref}
        joinHref={loginHref}
      />
    );
  }
  if (course.academy?.id !== academy.id) notFound();

  const [quizzes, survey, certificate] = course.isEnrolled
    ? await Promise.all([
        listCourseQuizzes(courseId),
        getCourseSurvey(courseId),
        getCourseCertificate(courseId),
      ])
    : [[], null, null];

  return (
    <AcademyCourseView
      academy={academy}
      home={home}
      loginHref={loginHref}
      course={course}
      quizzes={quizzes}
      survey={survey}
      certificate={certificate}
    />
  );
}
