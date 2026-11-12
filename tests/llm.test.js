import { afterEach, describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { requestBody, stubOpenRouter, textReply, errorReply } from "./fixtures/openrouter";

vi.mock("@/lib/ai/config", () => ({ getAiConfig: () => current }));

import { chatJson, LlmError } from "@/lib/ai/llm";

const config = {
  OPENROUTER_API_KEY: "key",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
  AI_CHAT_MODEL: "main/model, backup/model",
};
var current = config;
const schema = z.object({ ok: z.boolean() });

afterEach(() => {
  vi.unstubAllGlobals();
  current = config;
});

describe("chatJson (Mastra study-content agent)", () => {
  it("sends the task as the agent's instructions, with AI_CHAT_MODEL fallbacks", async () => {
    const fetchMock = stubOpenRouter(textReply('Here you go: {"ok":true}'));
    await expect(chatJson({ system: "Write a quiz", user: "Material: x", schema })).resolves.toEqual({ ok: true });
    const body = requestBody(fetchMock);
    expect(body.model).toBe("main/model");
    expect(body.models).toEqual(["main/model", "backup/model"]);
    expect(body.messages[0]).toMatchObject({ role: "system" });
    expect(JSON.stringify(body.messages[0])).toContain("Write a quiz");
    expect(JSON.stringify(body.messages.at(-1))).toContain("Material: x");
  });

  it("sends a single model without a fallback list, with the task's temperature", async () => {
    // Mastra only forwards temperature for models it knows support it, like this one.
    current = { ...config, AI_CHAT_MODEL: "deepseek/deepseek-v4.1-flash" };
    const fetchMock = stubOpenRouter(textReply('{"ok":true}'));
    await chatJson({ system: "s", user: "u", schema, temperature: 0.3 });
    const body = requestBody(fetchMock);
    expect(body.model).toBe("deepseek/deepseek-v4.1-flash");
    expect(body.models).toBeUndefined();
    expect(body.temperature).toBe(0.3);
  });

  it("asks again once when the reply is not the expected JSON", async () => {
    const fetchMock = stubOpenRouter(textReply("sorry, no JSON"), textReply('{"ok":false}'));
    await expect(chatJson({ system: "s", user: "u", schema })).resolves.toEqual({ ok: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    stubOpenRouter(textReply("no"), textReply('{"wrong":1}'));
    await expect(chatJson({ system: "s", user: "u", schema })).rejects.toMatchObject({
      reason: "invalid_output",
    });
  });

  it("maps a missing model and a failed call to LlmError reasons", async () => {
    current = { ...config, AI_CHAT_MODEL: "" };
    await expect(chatJson({ system: "s", user: "u", schema })).rejects.toMatchObject({ reason: "not_configured" });

    current = config;
    const fetchMock = stubOpenRouter(errorReply(503));
    const error = await chatJson({ system: "s", user: "u", schema }).catch((e) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error.reason).toBe("request_failed");
    expect(fetchMock).toHaveBeenCalledTimes(1); // no client retries
  });
});
