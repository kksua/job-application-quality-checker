-- Run once in Supabase SQL Editor as the project owner.
begin;

create table public.saved_cvs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  cv_text text not null check (char_length(cv_text) <= 30000),
  job_description text not null check (char_length(job_description) <= 30000),
  structured_cv jsonb,
  original_cv jsonb,
  layout jsonb,
  pdf_state jsonb,
  analysis jsonb not null check (jsonb_typeof(analysis) = 'object'),
  match_score integer not null check (match_score between 0 and 100),
  updated_score integer check (updated_score between 0 and 100),
  pdf_path text,
  thumbnail text check (length(thumbnail) <= 100000 and thumbnail like 'data:image/jpeg;base64,%'),
  schema_version integer not null default 1 check (schema_version = 1),
  revision integer not null default 1,
  state text not null default 'ready' check (state in ('uploading','ready','deleting')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (structured_cv is not null or pdf_state is not null),
  check ((pdf_state is null) = (pdf_path is null)),
  check (pdf_path is null or pdf_path = user_id::text || '/' || id::text || '/original.pdf')
);
create index saved_cvs_recent on public.saved_cvs (user_id, updated_at desc);
alter table public.saved_cvs enable row level security;
revoke all on public.saved_cvs from anon, authenticated, public;
grant select, insert, update, delete on public.saved_cvs to authenticated;

create policy "Read own CVs" on public.saved_cvs for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Create own CVs" on public.saved_cvs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "Edit own CVs" on public.saved_cvs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Remove own pending deletions" on public.saved_cvs for delete to authenticated
  using (user_id = (select auth.uid()) and state = 'deleting');

create function public.guard_saved_cv() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- Keep this check outside RLS since the object policies read saved_cvs.
    if old.pdf_path is not null and exists (
      select 1 from storage.objects o where o.bucket_id = 'cv-files'
        and o.name = old.pdf_path
    ) then
      raise exception 'Remove the original PDF before deleting its CV';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    -- Serialize concurrent creates by the same account, including copies.
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
    if (select count(*) from public.saved_cvs where user_id = new.user_id) >= 5 then
      raise exception 'CV_LIMIT';
    end if;
    new.created_at := now();
    new.revision := 1;
    new.state := case when new.pdf_path is null then 'ready' else 'uploading' end;
  else
    if new.id <> old.id or new.user_id <> old.user_id
       or new.pdf_path is distinct from old.pdf_path
       or (old.state = 'deleting' and new.state <> 'deleting')
       or (old.state = 'ready' and new.state = 'uploading') then
      raise exception 'Invalid CV transition';
    end if;
    new.created_at := old.created_at;
    new.revision := old.revision + 1;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.guard_saved_cv() from public, anon, authenticated;
create trigger saved_cv_write before insert or update or delete on public.saved_cvs
  for each row execute function public.guard_saved_cv();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cv-files', 'cv-files', false, 5242880, array['application/pdf']);

-- Require a reserved row and an exact object name. No overwrite policy.
create policy "Read own Joblyst PDFs" on storage.objects for select to authenticated
  using (bucket_id = 'cv-files' and exists (
    select 1 from public.saved_cvs c where c.user_id = (select auth.uid())
      and c.pdf_path = storage.objects.name));
create policy "Upload own Joblyst PDFs" on storage.objects for insert to authenticated
  with check (bucket_id = 'cv-files' and exists (
    select 1 from public.saved_cvs c where c.user_id = (select auth.uid())
      and c.pdf_path = storage.objects.name and c.state = 'uploading'));
create policy "Delete own Joblyst PDFs" on storage.objects for delete to authenticated
  using (bucket_id = 'cv-files' and exists (
    select 1 from public.saved_cvs c where c.user_id = (select auth.uid())
      and c.pdf_path = storage.objects.name and c.state = 'deleting'));
commit;
