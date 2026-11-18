"use client";

import { PipelineBoard } from "@/components/studio/overview/pipeline-board";
import { ProjectFacts } from "@/components/studio/overview/project-facts";
import { NextStep } from "@/components/studio/overview/next-step";

/**
 * Project overview: the next step to work on, the stage cards and the course facts. The course
 * is built one stage at a time — each stage is generated and reviewed in its own tab before
 * moving on — rather than generated all at once. Plain serializable data from the server page.
 */
export function OverviewView({ projectId, stats, completion, facts }) {
  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <NextStep projectId={projectId} stats={stats} />
        <ProjectFacts facts={facts} />
      </div>
      <PipelineBoard projectId={projectId} stats={stats} completion={completion} />
    </div>
  );
}
