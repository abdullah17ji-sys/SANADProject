import React from "react";
import { effectiveSceneType } from "../lib/scene-utils.js";
import { BulletsScene } from "./BulletsScene.js";
import { CodeScene } from "./CodeScene.js";
import { ComparisonScene } from "./ComparisonScene.js";
import { ConceptScene } from "./ConceptScene.js";
import { DiagramScene } from "./DiagramScene.js";
import { OutroScene } from "./OutroScene.js";
import { QuoteScene } from "./QuoteScene.js";
import { StatScene } from "./StatScene.js";
import { SummaryScene } from "./SummaryScene.js";
import { TimelineScene } from "./TimelineScene.js";
import { TitleScene } from "./TitleScene.js";

/** One component per SCENE_TYPE. */
export const SCENE_COMPONENTS = {
  title: TitleScene,
  bullets: BulletsScene,
  concept: ConceptScene,
  diagram: DiagramScene,
  code: CodeScene,
  quote: QuoteScene,
  stat: StatScene,
  comparison: ComparisonScene,
  timeline: TimelineScene,
  summary: SummaryScene,
  outro: OutroScene,
};

/** Renders a scene with the component that can draw it (degrading when data is missing). */
export function SceneRenderer({ scene, timing }) {
  const component = SCENE_COMPONENTS[effectiveSceneType(scene)] ?? ConceptScene;
  return React.createElement(component, { scene, timing });
}
