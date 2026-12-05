import LessonsHeader from "@/components/lessons/LessonsHeader";
import LessonPasswordForm from "@/components/lessons/LessonPasswordForm";
import { requireLessonBook } from "@/lib/lessons/auth";

export const dynamic = "force-dynamic";

// Set or change the Lesson Book password (reached from the emailed link).
export default async function LessonPasswordPage() {
  const viewer = await requireLessonBook();
  return (
    <>
      <LessonsHeader email={viewer.email} active="dashboard" waiting={0} />
      <main className="container" style={{ maxWidth: 460, paddingTop: 24 }}>
        <LessonPasswordForm />
      </main>
    </>
  );
}
