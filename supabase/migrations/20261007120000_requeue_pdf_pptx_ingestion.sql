update public.course_materials
set ai_status = 'queued', ai_error = null, ai_updated_at = now()
where ai_status = 'unsupported'
  and ai_error = 'no_extractor'
  and (file_url ilike '%.pdf' or file_url ilike '%.pptx');
