-- Identity documents: real uploads the admin can view, deleted 5 days after review.
--
-- * Private bucket `kyc-documents`, one folder per user: <user id>/<random>-doc.jpg, ...-selfie.jpg
-- * A user can only ADD files to their own folder, only while unverified/rejected, at most 10.
--   Users can't list, read, replace or delete files (theirs or anyone's).
-- * Only an admin unlocked with the passcode can read them, through short-lived signed URLs.
-- * submit_kyc requires both files to exist in the caller's folder and not be used by another request.
-- * The `kyc-cleanup` Edge Function (run hourly by pg_cron) deletes the files of requests reviewed
--   more than 5 days ago, and uploads never attached to a request after 5 days.

-- ---------------------------------------------------------------- bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kyc-documents', 'kyc-documents', false, 8388608,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Where each request's files live; cleared once deleted.
alter table public.kyc_requests
  add column doc_path text,
  add column selfie_path text,
  add column files_deleted_at timestamptz;

-- ---------------------------------------------------------------- helpers
create or replace function private.kyc_upload_allowed(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_name))[1] = auth.uid()::text
     and exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.status = 'active' and p.kyc in ('unverified', 'rejected'))
     and (select count(*) from storage.objects o
           where o.bucket_id = 'kyc-documents' and (storage.foldername(o.name))[1] = auth.uid()::text) < 10;
$$;

-- The file was uploaded by this user and isn't already attached to a request.
create or replace function private.kyc_file_ok(p_user uuid, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_path is not null
     and exists (select 1 from storage.objects o
                  where o.bucket_id = 'kyc-documents' and o.name = p_path
                    and (storage.foldername(o.name))[1] = p_user::text)
     and not exists (select 1 from public.kyc_requests k where p_path in (k.doc_path, k.selfie_path));
$$;

-- ---------------------------------------------------------------- storage policies
create policy "kyc documents: upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'kyc-documents' and (select private.kyc_upload_allowed(name)));

create policy "kyc documents: unlocked admin can view" on storage.objects for select to authenticated
  using (bucket_id = 'kyc-documents' and (select private.is_admin()));

-- ---------------------------------------------------------------- requests
drop function public.submit_kyc(text, text, text, text, text, text, text, text);
create function public.submit_kyc(p_full_name text, p_dob text, p_country text, p_address text, p_doc_type text,
                                  p_doc_number text, p_doc_file_name text, p_selfie_file_name text,
                                  p_doc_path text, p_selfie_path text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles := private.active_me();
begin
  if me.kyc = 'verified' then perform private.fail('Your identity is already verified.'); end if;
  if me.kyc = 'pending' then perform private.fail('Your verification is already under review.'); end if;
  if char_length(btrim(coalesce(p_full_name, ''))) < 2 then perform private.fail('Enter your full legal name.'); end if;
  if coalesce(p_doc_type, '') not in ('passport', 'national_id', 'drivers_license') then perform private.fail('Choose a document type.'); end if;
  if char_length(btrim(coalesce(p_doc_number, ''))) < 4 then perform private.fail('Enter your document number.'); end if;
  if not private.kyc_file_ok(me.id, p_doc_path) then perform private.fail('Upload a photo of your document.'); end if;
  if not private.kyc_file_ok(me.id, p_selfie_path) or p_selfie_path = p_doc_path then
    perform private.fail('Upload a selfie holding your document.');
  end if;
  insert into public.kyc_requests (user_id, full_name, dob, country, address, doc_type, doc_number,
                                   doc_file_name, selfie_file_name, doc_path, selfie_path)
  values (me.id, btrim(p_full_name), coalesce(p_dob, ''), coalesce(p_country, ''), left(coalesce(p_address, ''), 300), p_doc_type,
          left(btrim(p_doc_number), 60), left(coalesce(p_doc_file_name, 'document'), 200), left(coalesce(p_selfie_file_name, 'selfie'), 200),
          p_doc_path, p_selfie_path);
  update public.profiles set kyc = 'pending' where id = me.id;
  perform private.notify(me.id, 'Verification submitted', 'We’re reviewing your documents. This usually takes under 24 hours.');
  return jsonb_build_object('message', 'Verification submitted for review');
end $$;
revoke all on function public.submit_kyc(text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_kyc(text, text, text, text, text, text, text, text, text, text) to authenticated;

-- get_state: the admin also gets the file paths (to sign) and when they were deleted.
do $$
declare
  v_def text := pg_get_functiondef('public.get_state()'::regprocedure);
  v_old text := $q$'selfieFileName', k.selfie_file_name,$q$;
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'selfieFileName not found exactly once in get_state';
  end if;
  execute replace(v_def, v_old, v_old || $q$
        'docPath', case when v_admin then k.doc_path end, 'selfiePath', case when v_admin then k.selfie_path end,
        'filesDeletedAt', private.ms(k.files_deleted_at),$q$);
end $$;

-- ---------------------------------------------------------------- cleanup (service role only)
-- Files due for deletion: requests reviewed over 5 days ago, and uploads older than 5 days that no
-- request still holds (e.g. the user uploaded but never submitted).
create or replace function public.kyc_files_to_delete(p_limit int default 500) returns table (path text)
language sql stable security definer set search_path = '' as $$
  select x.p from (
    select unnest(array[k.doc_path, k.selfie_path]) as p
      from public.kyc_requests k
     where k.status <> 'pending' and k.reviewed_at < now() - interval '5 days' and k.files_deleted_at is null
    union
    select o.name
      from storage.objects o
     where o.bucket_id = 'kyc-documents' and o.created_at < now() - interval '5 days'
       and not exists (select 1 from public.kyc_requests k where k.files_deleted_at is null and o.name in (k.doc_path, k.selfie_path))
  ) x
  where x.p is not null
  limit greatest(1, least(coalesce(p_limit, 500), 1000));
$$;

-- Called after the files were removed from storage: forget paths whose file is gone, and stamp
-- requests with no files left.
create or replace function public.kyc_mark_files_deleted(p_paths text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[]; v_count int;
begin
  with gone as (
    select p from unnest(p_paths) p
     where not exists (select 1 from storage.objects o where o.bucket_id = 'kyc-documents' and o.name = p)
  ), cleared as (
    update public.kyc_requests k
       set doc_path = case when k.doc_path in (select p from gone) then null else k.doc_path end,
           selfie_path = case when k.selfie_path in (select p from gone) then null else k.selfie_path end
     where k.status <> 'pending' and k.files_deleted_at is null
       and (k.doc_path in (select p from gone) or k.selfie_path in (select p from gone))
    returning k.id
  )
  select array_agg(id) into v_ids from cleared;
  -- A separate statement, so it sees the paths cleared above.
  update public.kyc_requests set files_deleted_at = now()
   where id = any(coalesce(v_ids, '{}')) and doc_path is null and selfie_path is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function public.kyc_files_to_delete(int) from public, anon, authenticated;
revoke all on function public.kyc_mark_files_deleted(text[]) from public, anon, authenticated;
grant execute on function public.kyc_files_to_delete(int) to service_role;
grant execute on function public.kyc_mark_files_deleted(text[]) to service_role;

-- ---------------------------------------------------------------- schedule: hourly
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule(
  'kyc-documents-cleanup',
  '17 * * * *',
  $$select net.http_post(
      url := 'https://rzqopfflqozjiiffyrrs.supabase.co/functions/v1/kyc-cleanup',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb)$$
);
