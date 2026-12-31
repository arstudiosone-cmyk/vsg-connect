-- ============================================================================
-- VSG CONNECT — OPTIONAL SUPABASE / POSTGRESQL RLS HARDENING REFERENCE
-- ============================================================================
-- NOTE: VSG Connect currently runs on FIREBASE (Firestore + Storage + Auth),
-- NOT Supabase. This migration is NOT executed by the active app. Keep it as
-- a hardened reference template if you ever migrate to Supabase/PostgreSQL.
-- ============================================================================

-- 1. Server-verified admin helper (reads app_metadata ONLY, never user_metadata)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'superadmin', false);
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;

-- 2. Immutable audit_logs table
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_uid uuid not null references auth.users(id),
  action text not null check (char_length(action) between 2 and 64),
  target_table text not null check (char_length(target_table) between 2 and 64),
  target_id text not null check (char_length(target_id) between 1 and 128),
  summary text not null check (char_length(summary) between 3 and 300),
  created_at timestamptz not null default now()
);

alter table public.audit_logs enable row level security;

create index if not exists idx_audit_logs_actor_uid on public.audit_logs(actor_uid);
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

drop policy if exists "audit_logs_admin_select" on public.audit_logs;
create policy "audit_logs_admin_select"
  on public.audit_logs for select
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "audit_logs_admin_insert" on public.audit_logs;
create policy "audit_logs_admin_insert"
  on public.audit_logs for insert
  to authenticated
  with check (
    (select public.is_admin())
    and (select auth.uid()) = actor_uid
  );

-- Explicit immutability: no UPDATE or DELETE policies permitted.

-- 3. Enable RLS + indexes on core public tables (repeat for every public table)
alter table if exists public.profiles enable row level security;
alter table if exists public.businesses enable row level security;
alter table if exists public.enquiries enable row level security;
alter table if exists public.news enable row level security;
alter table if exists public.events enable row level security;
alter table if exists public.gallery enable row level security;
alter table if exists public.reviews enable row level security;

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_businesses_owner_id on public.businesses(owner_id);
create index if not exists idx_businesses_status on public.businesses(status);
create index if not exists idx_enquiries_sender_id on public.enquiries(user_id);
create index if not exists idx_enquiries_business_owner on public.enquiries(business_owner_id);
create index if not exists idx_gallery_user_id on public.gallery(user_id);
create index if not exists idx_reviews_user_id on public.reviews(user_id);

-- 4. Hardened policies (zero USING(true) on writes or private selects)
-- Businesses
drop policy if exists "businesses_public_read_approved" on public.businesses;
create policy "businesses_public_read_approved"
  on public.businesses for select
  to anon, authenticated
  using (
    status = 'approved'
    or (select auth.uid()) = owner_id
    or (select public.is_admin())
  );

drop policy if exists "businesses_owner_insert_pending" on public.businesses;
create policy "businesses_owner_insert_pending"
  on public.businesses for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
    and status = 'pending'
    and coalesce(is_featured, false) = false
  );

drop policy if exists "businesses_owner_or_admin_update" on public.businesses;
create policy "businesses_owner_or_admin_update"
  on public.businesses for update
  to authenticated
  using (
    (select public.is_admin())
    or ((select auth.uid()) = owner_id and status <> 'suspended')
  )
  with check (
    (select public.is_admin())
    or ((select auth.uid()) = owner_id and status <> 'suspended')
  );

drop policy if exists "businesses_admin_delete" on public.businesses;
create policy "businesses_admin_delete"
  on public.businesses for delete
  to authenticated
  using (
    (select public.is_admin())
    or ((select auth.uid()) = owner_id and status = 'pending')
  );

-- Enquiries (strictly sender, business owner, or admin)
drop policy if exists "enquiries_private_select" on public.enquiries;
create policy "enquiries_private_select"
  on public.enquiries for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select auth.uid()) = business_owner_id
    or (select public.is_admin())
  );

drop policy if exists "enquiries_verified_insert" on public.enquiries;
create policy "enquiries_verified_insert"
  on public.enquiries for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Reviews (approved public; author or admin owns drafts/deletes)
drop policy if exists "reviews_select" on public.reviews;
create policy "reviews_select"
  on public.reviews for select
  to anon, authenticated
  using (
    status = 'approved'
    or (select auth.uid()) = user_id
    or (select public.is_admin())
  );

drop policy if exists "reviews_insert" on public.reviews;
create policy "reviews_insert"
  on public.reviews for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and status = 'pending'
    and rating between 1 and 5
  );

drop policy if exists "reviews_delete" on public.reviews;
create policy "reviews_delete"
  on public.reviews for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select public.is_admin())
  );

-- 5. Storage bucket hardening (5 MB limit, strict image MIME allowlist)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('gallery', 'gallery', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('marketplace', 'marketplace', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('reviews', 'reviews', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "vsg_media_owner_insert" on storage.objects;
create policy "vsg_media_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('gallery', 'marketplace', 'reviews')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "vsg_media_owner_update_delete" on storage.objects;
create policy "vsg_media_owner_update_delete"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('gallery', 'marketplace', 'reviews')
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );

drop policy if exists "vsg_media_owner_delete" on storage.objects;
create policy "vsg_media_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('gallery', 'marketplace', 'reviews')
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );
