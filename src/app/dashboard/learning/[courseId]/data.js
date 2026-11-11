import { cache } from "react";
import { getCourseForStudent } from "@/repositories/learning-repository";

/** One course read per request, shared by the layout and the page under it. */
export const loadStudentCourse = cache(getCourseForStudent);
