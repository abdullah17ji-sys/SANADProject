import { describe, expect, it } from "vitest";
import { hasAudioTags, stripAudioTags } from "@/lib/elevenlabs/audio-tags";
import { alignmentToWords } from "@/lib/elevenlabs/alignment";
import { ttsModel } from "@/lib/elevenlabs/models";
import { speakableText } from "@/lib/studio/voice/speakable";
import { narrationHash, spokenNarration } from "@/lib/studio/voice/plan";
import { cleanNarration, countWords } from "@/lib/studio/storyboard/model";
import { narrationInstructions } from "@/lib/studio/storyboard/prompts";

const align = (text) => ({
  characters: [...text],
  character_start_times_seconds: [...text].map((_, i) => i * 0.05),
  character_end_times_seconds: [...text].map((_, i) => i * 0.05 + 0.05),
});

describe("audio tags", () => {
  it("strips tags and tidies spacing", () => {
    expect(stripAudioTags("[warm] Welcome back. [long pause] Now , look.")).toBe("Welcome back. Now, look.");
    expect(hasAudioTags("[warm] hi")).toBe(true);
    expect(hasAudioTags("[1] a link ref")).toBe(false);
  });

  it("only v3 and v4 understand tags", () => {
    expect(ttsModel("eleven_v4").audioTags).toBe(true);
    expect(ttsModel("eleven_v3").audioTags).toBe(true);
    expect(ttsModel("eleven_v4_turbo").audioTags).toBe(true);
    expect(ttsModel("eleven_multilingual_v2").audioTags).toBe(false);
    expect(ttsModel("eleven_flash_v2_5").audioTags).toBe(false);
  });

  it("keeps tags for tag models and removes them otherwise", () => {
    const text = "[warm]Welcome back.\n[curious] Why does it work?";
    expect(speakableText(text, "en", { audioTags: true })).toBe("[warm] Welcome back. [curious] Why does it work?");
    expect(speakableText(text, "en")).toBe("Welcome back. Why does it work?");
    expect(speakableText("[warm] مرحبا بكم", "ar", { audioTags: true })).toBe("[warm] مرحبا بكم.");
  });

  it("is idempotent with tags and never ends a line in '[tag].'", () => {
    const once = speakableText("[warm] Hello there. [pause]", "en", { audioTags: true });
    expect(once).toBe("[warm] Hello there. [pause]");
    expect(speakableText(once, "en", { audioTags: true })).toBe(once);
  });

  it("the narration hash changes with the model only when tags are present", () => {
    const voice = (modelId) => ({ voiceId: "v", modelId });
    const withTag = "[warm] Hello.";
    expect(narrationHash(withTag, voice("eleven_v4"), "en")).not.toBe(narrationHash(withTag, voice("eleven_multilingual_v2"), "en"));
    expect(spokenNarration(withTag, "en")).toBe("Hello.");
    expect(spokenNarration(withTag, "en", { audioTags: true })).toBe("[warm] Hello.");
  });

  it("drops tag characters from the alignment so captions show only spoken words", () => {
    const words = alignmentToWords(align("[warm] Hello there. [long pause] Next"));
    expect(words.map((w) => w.text)).toEqual(["Hello", "there.", "Next"]);
  });

  it("cleanNarration keeps audio tags but still strips other brackets and markup", () => {
    expect(cleanNarration("[warm] See [docs](http://x.y) and {x} [curious] why?")).toBe("[warm] See docs and x [curious] why?");
    expect(countWords("[warm] one two [pause] three")).toBe(3);
  });

  it("narration prompt carries the tag rules only when asked", () => {
    const on = narrationInstructions({ language: "ar", level: "beginner", audioTags: true });
    expect(on).toContain("AUDIO TAGS");
    expect(on).toContain("Keep tags in English even in Arabic narration");
    expect(on).toContain("other brackets");
    const off = narrationInstructions({ language: "ar", level: "beginner" });
    expect(off).not.toContain("AUDIO TAGS");
    expect(off).not.toContain("other brackets");
  });
});
