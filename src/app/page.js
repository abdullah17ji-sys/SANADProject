import { Header } from "@/components/home/header";
import { Hero } from "@/components/home/hero";
import { StudyPlanSection } from "@/components/home/study-plan";
import { StepsSection } from "@/components/home/steps";
import { ClosingSection } from "@/components/home/closing";
import { Footer } from "@/components/home/footer";
import { SkipLink } from "@/components/dashboard/shell-controls";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col overflow-x-clip bg-paper">
      <SkipLink />
      <Header surface="green" />
      <main id="main" tabIndex={-1} className="flex flex-col">
        <Hero />
        <StudyPlanSection />
        <StepsSection />
        <ClosingSection />
      </main>
      <Footer />
    </div>
  );
}
