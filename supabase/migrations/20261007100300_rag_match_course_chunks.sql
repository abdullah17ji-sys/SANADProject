-- FR72 / FR74 / FR75: hybrid retrieval for ONE course.
--
-- Vector similarity + full-text search (top 20 each, or 2x k), fused with Reciprocal Rank
-- Fusion: score = w_v / (k + rank_v) + w_t / (k + rank_t), k = 60.
--
-- SECURITY INVOKER: the caller's RLS on course_chunks / course_materials / courses still
-- applies, so a student only ever gets chunks of courses they are enrolled in, even if
-- they pass another course's id. On top of that, the function itself only returns:
--   * chunks of the live version of a material (file_hash = ai_active_hash)
--   * of materials with AI extraction switched on
--   * of courses that are not archived
--
-- p_query_text must already be normalized by src/lib/ai/rag/normalize.js (toQueryText),
-- the same normalization used for course_chunks.search_text. Terms are OR-ed: a question
-- rarely contains every word of the passage that answers it. p_query_embedding may be
-- null (embedding provider down): the function then degrades to keyword-only search.
create or replace function public.match_course_chunks(
  p_course_id       uuid,
  p_query_embedding public.halfvec(2048),
  p_query_text      text,
  p_match_count     integer default 8,
  p_material_ids    uuid[]  default null,
  p_vector_weight   float8  default 1.0,
  p_text_weight     float8  default 1.0
)
returns table (
  id             uuid,
  material_id    uuid,
  material_title text,
  chunk_index    integer,
  content        text,
  page_start     integer,
  page_end       integer,
  heading_path   text[],
  language       text,
  vector_score   float8,
  text_score     float8,
  rrf_score      float8
)
language sql
stable
security invoker
set search_path = ''
-- Safety net (pgvector >= 0.8): if the planner ever picks the HNSW index for `vec`, keep
-- scanning until enough rows pass the course filter instead of returning too few.
set hnsw.iterative_scan = 'relaxed_order'
as $$
  with
  allowed as (
    select m.id, m.title, m.ai_active_hash
    from public.course_materials m
    join public.courses c on c.id = m.course_id
    where m.course_id = p_course_id
      and m.ai_enabled
      and m.ai_active_hash is not null
      and c.status <> 'archived'
      and (p_material_ids is null or m.id = any (p_material_ids))
  ),
  q as (
    select case
      when coalesce(btrim(p_query_text), '') = '' then null
      else nullif(replace(plainto_tsquery('simple', p_query_text)::text, ' & ', ' | '), '')::tsquery
    end as tsq
  ),
  -- Candidates per signal: 20, or 2x the requested count when more is asked for.
  pool as (
    select least(greatest(coalesce(p_match_count, 8) * 2, 20), 100) as n
  ),
  -- Exact nearest neighbours inside the course (course_id btree, then distance sort).
  -- Deliberately not an HNSW scan: HNSW post-filters, so with a course holding 0.1% of a
  -- large table it would silently return too few rows. A course has thousands of chunks
  -- at most, which an exact scan handles in milliseconds with perfect recall.
  -- Ranks are computed AFTER the limit so the window never sorts the whole course twice.
  vec as (
    select s.id, 1 - s.dist as score, row_number() over (order by s.dist, s.id) as rnk
    from (
      select ch.id, ch.embedding operator(public.<=>) p_query_embedding as dist
      from public.course_chunks ch
      join allowed a on a.id = ch.material_id and a.ai_active_hash = ch.file_hash
      where ch.course_id = p_course_id
        and p_query_embedding is not null
      order by dist, ch.id
      limit (select n from pool)
    ) s
  ),
  txt as (
    select s.id, s.score, row_number() over (order by s.score desc, s.id) as rnk
    from (
      select ch.id, ts_rank(ch.search_tsv, q.tsq) as score
      from public.course_chunks ch
      join allowed a on a.id = ch.material_id and a.ai_active_hash = ch.file_hash
      cross join q
      where ch.course_id = p_course_id
        and q.tsq is not null
        and ch.search_tsv @@ q.tsq
      order by score desc, ch.id
      limit (select n from pool)
    ) s
  ),
  fused as (
    select coalesce(v.id, t.id) as id,
           v.score as vector_score,
           t.score as text_score,
           coalesce(p_vector_weight / (60 + v.rnk), 0)
             + coalesce(p_text_weight / (60 + t.rnk), 0) as rrf_score
    from vec v
    full outer join txt t on t.id = v.id
  )
  select ch.id, ch.material_id, a.title, ch.chunk_index, ch.content,
         ch.page_start, ch.page_end, ch.heading_path, ch.language,
         f.vector_score, f.text_score, f.rrf_score
  from fused f
  join public.course_chunks ch on ch.id = f.id
  join allowed a on a.id = ch.material_id
  order by f.rrf_score desc, ch.id
  limit least(greatest(coalesce(p_match_count, 8), 1), 50);
$$;

revoke all on function public.match_course_chunks(uuid, public.halfvec, text, integer, uuid[], float8, float8)
  from public, anon;
grant execute on function public.match_course_chunks(uuid, public.halfvec, text, integer, uuid[], float8, float8)
  to authenticated, service_role;
