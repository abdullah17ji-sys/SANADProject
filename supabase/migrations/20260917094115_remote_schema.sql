SET local check_function_bodies = off;

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM "anon";

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM "authenticated";

ALTER TABLE "public"."profiles"
  ALTER COLUMN "name" DROP NOT NULL;

ALTER TABLE "public"."profiles"
  ALTER COLUMN "name" SET DEFAULT ''::text;

CREATE OR REPLACE FUNCTION public.find_user_id_by_contact (
  p_email text DEFAULT NULL::text,
  p_phone text DEFAULT NULL::text
)
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select u.id
  from auth.users u
  where u.deleted_at is null
    and (
      (p_email is not null and lower(u.email) = lower(p_email))
      or (
        p_phone is not null
        and u.phone in (p_phone, ltrim(p_phone, '+'))
      )
    )
  order by u.created_at asc
  limit 1;
$function$;

REVOKE ALL ON FUNCTION "public"."find_user_id_by_contact"(text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."find_user_id_by_contact"(text, text) TO "postgres", "service_role";

