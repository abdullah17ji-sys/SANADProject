/**
 * Browser side of the pipeline stream: NDJSON parsing and the run state reducer used by the
 * overview page. Pure; safe in the browser.
 */

/** Splits streamed text into JSON lines. Bad lines are ignored. */
export function createNdjsonParser(onEvent) {
  let buffer = "";
  const handle = (line) => {
    const text = line.trim();
    if (!text) return;
    try {
      onEvent(JSON.parse(text));
    } catch {
      // ignore a malformed line
    }
  };
  return {
    push(chunk) {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        handle(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
      }
    },
    flush() {
      handle(buffer);
      buffer = "";
    },
  };
}

/** Reads a fetch Response body as NDJSON events. Resolves when the stream ends. */
export async function readNdjson(response, onEvent) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createNdjsonParser(onEvent);
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parser.push(decoder.decode(value, { stream: true }));
  }
  parser.push(decoder.decode());
  parser.flush();
}

export const LOG_LIMIT = 80;

export const initialRunState = {
  /** idle | starting | running | cancelling | finished */
  phase: "idle",
  jobId: null,
  progress: 0,
  /** Latest status per task id, in first-seen order (newest last). */
  log: [],
  current: null,
  plan: null,
  end: null,
  error: null,
};

/**
 * @param {typeof initialRunState} state
 * @param {{ type: string, [key: string]: any }} action stream events plus local actions
 *   ("start", "cancel", "error", "reset")
 */
export function runReducer(state, action) {
  switch (action.type) {
    case "start":
      return { ...initialRunState, phase: "starting" };
    case "job":
      return { ...state, phase: state.phase === "cancelling" ? "cancelling" : "running", jobId: action.jobId };
    case "plan":
      return {
        ...state,
        plan: { total: action.total, run: action.run, lessons: action.lessons },
        progress: Math.max(state.progress, action.progress ?? 0),
      };
    case "task": {
      const entry = {
        id: action.id,
        step: action.step,
        lessonId: action.lessonId ?? null,
        lessonTitle: action.lessonTitle ?? "",
        status: action.status,
        reason: action.reason ?? null,
      };
      const index = state.log.findIndex((e) => e.id === action.id);
      const log =
        index >= 0 ? state.log.map((e, i) => (i === index ? entry : e)) : [...state.log, entry].slice(-LOG_LIMIT);
      return {
        ...state,
        log,
        current: action.status === "running" ? entry : state.current?.id === entry.id ? null : state.current,
        progress: Math.max(state.progress, action.progress ?? 0),
      };
    }
    case "cancel":
      return state.phase === "running" || state.phase === "starting" ? { ...state, phase: "cancelling" } : state;
    case "end":
      return {
        ...state,
        phase: "finished",
        current: null,
        progress: action.status === "succeeded" ? 100 : Math.max(state.progress, action.progress ?? 0),
        end: {
          status: action.status,
          reason: action.reason ?? null,
          counts: action.counts ?? {},
          failures: action.failures ?? [],
          stage: action.stage ?? null,
        },
      };
    case "error":
      return { ...state, phase: state.jobId ? "finished" : "idle", current: null, error: action.code ?? "unknown" };
    case "reset":
      return initialRunState;
    default:
      // "ping" and unknown events
      return state;
  }
}
