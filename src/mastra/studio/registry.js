import { studioPlanner, studioWriter } from "@/mastra/studio/agents";

/**
 * Every AI Studio agent registered on the SANAD Mastra instance (src/mastra/index.js spreads
 * this object). Add feature agents here, keyed by the name used with mastra.getAgent(name).
 */
export const studioAgents = {
  studioPlanner,
  studioWriter,
};
