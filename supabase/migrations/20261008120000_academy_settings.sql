-- Academy settings (instructor Settings pages): tagline, contact details,
-- social links and legal policies. All optional; length/shape limits are enforced here as well
-- as in the app (src/lib/academies/validation.js).

alter table public.academies
  add column if not exists tagline text,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists support_url text,
  add column if not exists social_twitter text,
  add column if not exists social_linkedin text,
  add column if not exists social_instagram text,
  add column if not exists social_youtube text,
  add column if not exists privacy_policy text,
  add column if not exists terms_of_service text;

alter table public.academies drop constraint if exists academies_settings_check;
alter table public.academies
  add constraint academies_settings_check check (
    (tagline is null or char_length(tagline) <= 120)
    and (contact_email is null or (char_length(contact_email) <= 254 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
    and (contact_phone is null or char_length(contact_phone) <= 30)
    and (support_url is null or (char_length(support_url) <= 300 and support_url ~ '^https?://'))
    and (social_twitter is null or (char_length(social_twitter) <= 300 and social_twitter ~ '^https?://'))
    and (social_linkedin is null or (char_length(social_linkedin) <= 300 and social_linkedin ~ '^https?://'))
    and (social_instagram is null or (char_length(social_instagram) <= 300 and social_instagram ~ '^https?://'))
    and (social_youtube is null or (char_length(social_youtube) <= 300 and social_youtube ~ '^https?://'))
    and (privacy_policy is null or char_length(privacy_policy) <= 20000)
    and (terms_of_service is null or char_length(terms_of_service) <= 20000)
  );
