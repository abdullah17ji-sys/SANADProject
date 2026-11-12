/**
 * Errors of the course assistant's streamed answer (src/mastra/stream-answer.js). The codes
 * reach the student page as `{ type: "error", code }`.
 */
export class StreamError extends Error {
  /** @param {"not_configured" | "model_unavailable" | "model_timeout" | "empty_answer"} code */
  constructor(code, detail = code) {
    super(detail);
    this.name = "StreamError";
    this.code = code;
  }
}
