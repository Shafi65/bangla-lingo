import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonReview } from "@/components/reviewer/LessonReview";
import { getAllLessonIds, getLesson } from "@/lib/content";
import { getLessonReviewData } from "@/lib/reviewer/data";
import { REVIEWER_ROBOTS } from "@/lib/reviewer/robots";

// Internal noindex tool: only the first lesson is prerendered (Cache Components needs at least one
// param); every other lesson renders on its first request and is then served from the ISR cache.
export function generateStaticParams() {
  return getAllLessonIds().slice(0, 1).map((lessonId) => ({ lessonId }));
}

export async function generateMetadata({ params }: PageProps<"/reviewer/[lessonId]">): Promise<Metadata> {
  const { lessonId } = await params;
  const lesson = getLesson(lessonId);
  return { title: lesson ? `Review: ${lesson.title} · BanglaLingo` : "Lesson not found", robots: REVIEWER_ROBOTS };
}

export default async function ReviewLessonPage({ params }: PageProps<"/reviewer/[lessonId]">) {
  const { lessonId } = await params;
  const data = getLessonReviewData(lessonId);
  if (!data) notFound();
  return <LessonReview {...data} />;
}
