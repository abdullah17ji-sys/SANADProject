/**
 * studio_media access for narration rows (kind = 'narration'). Every function takes the caller's
 * Supabase client (from studioSession), so RLS — project ownership — is the boundary.
 */

export const NARRATION_COLUMNS =
  "id, project_id, lesson_id, kind, scene_id, storage_path, mime_type, duration_ms, meta, source_hash, status, error, updated_at";

/** DB row -> camelCase. */
export function mapNarration(row) {
  const words = Array.isArray(row?.meta?.words) ? row.meta.words : [];
  return {
    id: row.id,
    projectId: row.project_id,
    lessonId: row.lesson_id,
    sceneId: row.scene_id,
    status: row.status,
    storagePath: row.storage_path ?? null,
    mimeType: row.mime_type ?? null,
    durationMs: row.duration_ms ?? 0,
    sourceHash: row.source_hash ?? null,
    words,
    error: row.error ?? null,
    updatedAt: row.updated_at,
  };
}

export async function selectLessonNarration(supabase, lessonId) {
  const { data, error } = await supabase
    .from("studio_media")
    .select(NARRATION_COLUMNS)
    .eq("lesson_id", lessonId)
    .eq("kind", "narration")
    .order("created_at", { ascending: true });
  return { rows: data ?? [], error };
}

export async function selectProjectNarration(supabase, projectId) {
  const { data, error } = await supabase
    .from("studio_media")
    .select(NARRATION_COLUMNS)
    .eq("project_id", projectId)
    .eq("kind", "narration");
  return { rows: data ?? [], error };
}

export async function insertNarrationRows(supabase, rows) {
  if (!rows.length) return { rows: [], error: null };
  const { data, error } = await supabase.from("studio_media").insert(rows).select(NARRATION_COLUMNS);
  return { rows: data ?? [], error };
}

export async function markNarrationRows(supabase, ids, patch) {
  if (!ids.length) return { error: null };
  const { error } = await supabase
    .from("studio_media")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .in("id", ids);
  return { error };
}

export async function updateNarrationRow(supabase, id, patch) {
  const { data, error } = await supabase
    .from("studio_media")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(NARRATION_COLUMNS)
    .maybeSingle();
  return { row: data ?? null, error };
}

export async function deleteNarrationRows(supabase, ids) {
  if (!ids.length) return { error: null };
  const { error } = await supabase.from("studio_media").delete().in("id", ids);
  return { error };
}
