create table public.saved_items (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80 and title = btrim(title)),
  unique (owner_id, title)
);
create index saved_items_recent on public.saved_items (owner_id, id desc);
alter table public.saved_items enable row level security;
revoke all on public.saved_items from public, anon, authenticated;
grant select, insert on public.saved_items to authenticated;
grant usage on sequence public.saved_items_id_seq to authenticated;
create policy read_own on public.saved_items for select to authenticated
  using (owner_id = (select auth.uid()));
create policy add_own on public.saved_items for insert to authenticated
  with check (owner_id = (select auth.uid()));
