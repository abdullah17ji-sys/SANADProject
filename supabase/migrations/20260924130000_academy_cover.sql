-- Academy cover banner (public page /a/<slug>).
-- branding = { "logo_path": "<academyId>/<file>", "cover_path": "<academyId>/<file>", "primary_color": "#rrggbb" }
-- The cover lives in the same academy-branding bucket as the logo, so the existing
-- Storage policies (owner may only write into their own "<academyId>/" folder) and the
-- bucket's 2 MB / PNG-JPEG-WebP limits already cover it. This only adds the same
-- "must be inside this academy's folder" rule for cover_path that logo_path has.

alter table public.academies
  drop constraint academies_branding_shape;

alter table public.academies
  add constraint academies_branding_shape
    check (
      branding is null or (
        jsonb_typeof(branding) = 'object'
        and (branding->>'primary_color' is null or branding->>'primary_color' ~ '^#[0-9a-f]{6}$')
        and (branding->>'logo_path' is null or branding->>'logo_path' like id::text || '/%')
        and (branding->>'cover_path' is null or branding->>'cover_path' like id::text || '/%')
      )
    );
