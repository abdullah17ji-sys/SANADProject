import { z } from "zod";
import { mastra } from "@/mastra";
import { getStudioConfig } from "@/lib/studio/config";
import { studioModelList } from "@/mastra/studio/agents";
import { errorDetail, failureKind } from "@/mastra/model";

export class StudioAIError extends Error {
  /** @param {"not_configured" | "timeout" | "unavailable" | "invalid_output"} kind */
  constructor(kind, detail = kind) {
    super(detail);
    this.name = "StudioAIError";
    this.kind = kind;
  }
}

/** Pull the first JSON object/array out of a model reply (tolerates ```json fences and prose). */
export function extractJson(text) {
  const s = String(text ?? "").trim();
  try {
    return JSON.parse(s);
  } catch {
    // fall through: fenced or wrapped in prose
  }
  // Only unwrap a fence that wraps the reply itself. Fences *inside* JSON strings (lesson
  // markdown with code samples) must not be mistaken for the reply.
  const fenced = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const body = fenced ? fenced[1].trim() : s;
  const start = body.search(/[[{]/);
  if (start < 0) throw new SyntaxError("no JSON in reply");
  const open = body[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(body.slice(start, i + 1));
  }
  throw new SyntaxError("unterminated JSON in reply");
}

const decodeEscapes = (s) =>
  s.replace(/\\(r\\n|n|t|"|\\)/g, (_, c) => (c === "n" || c === "r\\n" ? "\n" : c === "t" ? "\t" : c));

/** Code fences and inline code: escapes inside them can be legitimate ("a\nb" in a JS string). */
const CODE_SPANS = /(```[\s\S]*?```|`[^`\n]*`)/;

/**
 * Some models over-escape inside JSON strings (sometimes several layers), so text arrives with a
 * literal backslash-n instead of real line breaks and Markdown never renders.
 *  1. A string with no real newline and 2+ literal "\n" is decoded, repeatedly for nested layers.
 *  2. Literal "\n" / "\"" left in prose (outside code fences and inline code) are decoded too:
 *     prose never means a literal backslash-n. Code keeps its escapes.
 */
function fixEscapedString(input, isCode) {
  let s = input;
  for (let i = 0; i < 3 && !s.includes("\n") && (s.match(/\\n/g)?.length ?? 0) >= 2; i++) {
    s = decodeEscapes(s);
  }
  if (isCode || !/\\+n/.test(s)) return s;
  return s
    .split(CODE_SPANS)
    .map((part, i) => (i % 2 === 1 ? fixFence(part) : part.replace(/\\+(?:r\\+)?n/g, "\n").replace(/\\+"/g, '"')))
    .join("");
}

/**
 * A fenced block whose body is mostly escaped ("```bash\nnpm init -y\n```", more literal "\n" than
 * real line breaks) is decoded whole; in a normal block only a literal "\n" at the start of a line
 * is (never valid code, always an escaping slip).
 */
function fixFence(part) {
  if (!part.startsWith("```")) return part;
  const literal = part.match(/\\+n/g)?.length ?? 0;
  const real = part.match(/\n/g)?.length ?? 0;
  if (literal > real) return part.replace(/\\+n/g, "\n");
  let out = part;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(/(^|\n)([ \t]*)\\+n/g, "$1$2\n");
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Keys whose string value is source code (storyboard code scenes): no prose pass. */
const CODE_KEYS = new Set(["source", "code"]);

export function fixEscapedText(value, key = "") {
  if (typeof value === "string") return fixEscapedString(value, CODE_KEYS.has(key));
  if (Array.isArray(value)) return value.map((v) => fixEscapedText(v, key));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fixEscapedText(v, k)]));
  }
  return value;
}

function jsonSchemaOf(schema) {
  try {
    return JSON.stringify(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }));
  } catch {
    return "";
  }
}

const AGENT_OF_ROLE = { planner: "studioPlanner", writer: "studioWriter" };

/**
 * One structured reply from a Studio agent, validated with zod. Server-only.
 * Retries once with the validation errors fed back if the model's JSON doesn't fit the schema.
 *
 * @template T
 * @param {{
 *   role: "planner" | "writer",
 *   instructions: string,          // the task: what to produce and the rules
 *   prompt: string,                // the input data (idea, brief, syllabus, lesson...)
 *   schema: z.ZodType<T>,          // from src/lib/studio/schemas.js (or a local schema)
 *   timeoutMs?: number,
 *   temperature?: number,
 *   maxOutputTokens?: number,
 * }} input
 * @returns {Promise<{ data: T, model: string }>}
 * @throws {StudioAIError}
 */
export async function generateStructured({
  role,
  instructions,
  prompt,
  schema,
  timeoutMs = 120_000,
  temperature = 0.6,
  maxOutputTokens = 16_000,
}) {
  const config = getStudioConfig();
  if (!config.OPENROUTER_API_KEY) {
    throw new StudioAIError("not_configured", "OPENROUTER_API_KEY is not set");
  }
  const models = studioModelList(role, config);
  const agent = mastra.getAgent(AGENT_OF_ROLE[role] ?? "studioPlanner");
  const shape = jsonSchemaOf(schema);
  const system =
    `${instructions}\n\nReply with ONE JSON value only — no prose, no Markdown fences.` +
    (shape ? `\nIt must validate against this JSON Schema:\n${shape}` : "");

  let lastProblem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const message =
      attempt === 0
        ? prompt
        : `${prompt}\n\nYour previous reply was rejected: ${lastProblem}\nReturn corrected JSON only.`;
    let result;
    try {
      result = await agent.generate(message, {
        instructions: system,
        abortSignal: timeout,
        maxSteps: 1,
        modelSettings: { temperature, maxOutputTokens },
        providerOptions: {
          openrouter: {
            ...(models.length > 1 && { models }),
            response_format: { type: "json_object" },
            reasoning: { effort: "low", exclude: true },
            usage: { include: true },
          },
        },
      });
    } catch (error) {
      throw new StudioAIError(failureKind(error, timeout), errorDetail(error));
    }
    if (result?.error) {
      throw new StudioAIError(failureKind(result.error, timeout), errorDetail(result.error));
    }
    let json;
    try {
      json = fixEscapedText(extractJson(result?.text));
    } catch (error) {
      lastProblem = `not valid JSON (${error.message})`;
      continue;
    }
    const parsed = schema.safeParse(json);
    if (parsed.success) {
      return { data: parsed.data, model: result?.response?.modelId ?? models[0] };
    }
    lastProblem = parsed.error.issues
      .slice(0, 12)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
  }
  throw new StudioAIError("invalid_output", lastProblem.slice(0, 300));
}
