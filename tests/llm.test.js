import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";
import { chatJson } from "@/lib/ai/llm";
import { getAiConfig } from "@/lib/ai/config";

vi.mock("@/lib/ai/config", () => ({ getAiConfig: vi.fn() }));

const reply = (content) => ({
  ok: true,
  json: async () => ({ choices: [{ message: { content } }] }),
});

describe("chatJson", () => {
  beforeEach(() => {
    getAiConfig.mockReturnValue({
      OPENROUTER_API_KEY: "key",
      OPENROUTER_BASE_URL: "https://openrouter.test/api/v1",
      AI_CHAT_MODEL: "main/model, backup/model",
    });
  });

  it("sends a comma-separated AI_CHAT_MODEL as OpenRouter fallbacks", async () => {
    const fetchImpl = vi.fn(async () => reply('{"ok":true}'));
    await chatJson({
      system: "s",
      user: "u",
      schema: z.object({ ok: z.boolean() }),
      fetchImpl,
    });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.model).toBe("main/model");
    expect(body.models).toEqual(["main/model", "backup/model"]);
  });

  it("sends a single model without a fallback list", async () => {
    getAiConfig.mockReturnValue({ ...getAiConfig(), AI_CHAT_MODEL: "only/model" });
    const fetchImpl = vi.fn(async () => reply('{"ok":true}'));
    await chatJson({ system: "s", user: "u", schema: z.object({ ok: z.boolean() }), fetchImpl });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.model).toBe("only/model");
    expect(body.models).toBeUndefined();
  });
});
