import { Mastra } from "@mastra/core/mastra";
import { InMemoryStore } from "@mastra/core/storage";
import { courseAssistant } from "@/mastra/agents/course-assistant";
import { studyContent } from "@/mastra/agents/study-content";

if (typeof window !== "undefined") {
  throw new Error("src/mastra was imported in the browser — never do this.");
}

/** SANAD's Mastra instance. Server-only: agents read the OpenRouter key from the environment. */
export const mastra = new Mastra({
  agents: { courseAssistant, studyContent },
  // Conversations live in Supabase (chat-repository); the agent has no Mastra memory, so
  // nothing here needs to be durable.
  storage: new InMemoryStore(),
});
