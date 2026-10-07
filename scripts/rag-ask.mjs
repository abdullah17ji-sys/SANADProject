// TEMPORARY sprint demo (see "Sprint demo (temporary)" in docs/rag-progress.md).
// Backup for the demo page: prints the top chunks of one course for a question.
//
//   npm run rag:ask -- <courseId> "question"
//
// Retrieval runs as a real user under RLS (never the service role): set RAG_ASK_EMAIL and
// RAG_ASK_PASSWORD to the course owner's (or an enrolled student's) login. Env comes from
// .env.development.local first, then .env.local, like `next dev`.
import { existsSync } from "node:fs";
import { register } from "node:module";

for (const file of [".env.development.local", ".env.local"])
  if (existsSync(file)) process.loadEnvFile(file);

// Resolve the app's "@/..." imports (and next/headers, pulled in by the server client).
register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
const SRC = ${JSON.stringify(`${process.cwd().replace(/\\/g, "/")}/src/`)};
export async function resolve(spec, ctx, next) {
  if (spec === "next/headers") return next("next/headers.js", ctx);
  if (!spec.startsWith("@/")) return next(spec, ctx);
  const base = SRC + spec.slice(2);
  const file = existsSync(base + ".js") ? base + ".js" : base + "/index.js";
  return next(pathToFileURL(file).href, ctx);
}`),
);

const [courseId, ...words] = process.argv.slice(2);
const question = words.join(" ").trim();
if (!courseId || !question) {
  console.error('Usage: npm run rag:ask -- <courseId> "question"');
  process.exit(1);
}
const { RAG_ASK_EMAIL: email, RAG_ASK_PASSWORD: password } = process.env;
if (!email || !password) {
  console.error("Set RAG_ASK_EMAIL and RAG_ASK_PASSWORD (a user who can see the course).");
  process.exit(1);
}

const { createClient } = await import("@supabase/supabase-js");
const { getEmbeddingProvider, toVectorLiteral } = await import("@/lib/ai/embeddings");
const { toQueryText } = await import("@/lib/ai/rag/normalize");
const { matchCourseChunks } = await import("@/repositories/rag-repository");

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false } },
);
const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
if (signInError) {
  console.error(`Sign-in failed: ${signInError.message}`);
  process.exit(1);
}

const started = performance.now();
let embedding = null;
try {
  embedding = toVectorLiteral(await getEmbeddingProvider().embedQuery(question));
} catch (error) {
  console.warn(`Embedding failed, keyword search only: ${error.message}`);
}
const result = await matchCourseChunks(supabase, {
  courseId,
  embedding,
  queryText: toQueryText(question),
  k: 5,
});
const ms = Math.round(performance.now() - started);
if (!result.ok) {
  console.error(`Retrieval failed: ${result.error?.message ?? result.reason}`);
  process.exit(1);
}

console.log(`\n${question}\n${result.rows.length} chunks in ${ms} ms\n`);
for (const [i, row] of result.rows.entries()) {
  const pages =
    row.page_end && row.page_end !== row.page_start
      ? `pp. ${row.page_start}-${row.page_end}`
      : `p. ${row.page_start}`;
  console.log(`[${i + 1}] ${row.material_title} | ${pages} | score ${Number(row.rrf_score).toFixed(4)}`);
  if (row.heading_path?.length) console.log(`    ${row.heading_path.join(" > ")}`);
  console.log(`    ${row.content.replace(/\s+/g, " ").slice(0, 220)}…\n`);
}
await supabase.auth.signOut();
