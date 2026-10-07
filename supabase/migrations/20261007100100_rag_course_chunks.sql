-- FR72: the course knowledge base. Replaces the unused document_embeddings table.
--
-- Embedding model: nvidia/nemotron-3-embed-1b (2048 dims). HNSW on `vector` is limited
-- to 2000 dims, so the column is halfvec (HNSW supports up to 4000). Changing the model
-- means a new migration for the dimension plus `npm run rag:reindex -- --all`;
-- embedding_model on every row tells which rows are stale.

do $$
begin
  if exists (select 1 from public.document_embeddings limit 1) then
    raise exception 'document_embeddings is not empty; refusing to drop it';
  end if;
end $$;
drop table public.document_embeddings;

-- Target for the composite FK below (id is already unique; this only adds the pair).
alter table public.course_materials
  add constraint course_materials_id_course_id_key unique (id, course_id);

create table public.course_chunks (
  id              uuid        primary key default gen_random_uuid(),
  course_id       uuid        not null references public.courses(id) on delete cascade,
  academy_id      uuid        not null references public.academies(id) on delete cascade,
  material_id     uuid        not null,
  file_hash       text        not null,
  chunk_index     integer     not null check (chunk_index >= 0),
  content         text        not null,  -- shown to users and cited
  embedding_text  text        not null,  -- content + contextual header; what was embedded
  search_text     text        not null,  -- normalized (src/lib/ai/rag/normalize.js)
  search_tsv      tsvector    generated always as (to_tsvector('simple', search_text)) stored,
  embedding       public.halfvec(2048) not null,
  embedding_model text        not null,
  page_start      integer,
  page_end        integer,
  heading_path    text[]      not null default '{}',
  token_count     integer     not null default 0,
  -- leading characters of `content` repeated from the previous chunk (overlap); lets
  -- getMaterialSections() rebuild the material's text without duplicates
  overlap_chars   integer     not null default 0 check (overlap_chars >= 0),
  language        text        not null default 'en' check (language in ('ar', 'en', 'mixed')),
  created_at      timestamptz not null default now(),
  constraint course_chunks_material_hash_index_key unique (material_id, file_hash, chunk_index),
  -- RLS trusts course_chunks.course_id, so it must be the material's real course.
  constraint course_chunks_material_course_fkey foreign key (material_id, course_id)
    references public.course_materials (id, course_id) on delete cascade,
  constraint course_chunks_pages check (page_start is null or page_end is null or page_end >= page_start)
);

create index course_chunks_embedding_idx on public.course_chunks
  using hnsw (embedding public.halfvec_cosine_ops) with (m = 16, ef_construction = 64);
create index course_chunks_search_tsv_idx on public.course_chunks using gin (search_tsv);
create index course_chunks_course_id_idx on public.course_chunks (course_id);
create index course_chunks_material_order_idx on public.course_chunks (material_id, chunk_index);
create index course_chunks_academy_id_idx on public.course_chunks (academy_id);

alter table public.course_chunks enable row level security;
