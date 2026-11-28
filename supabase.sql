begin;

create table if not exists public.cancionero_catalog (
  id integer primary key check (id = 1),
  revision integer not null check (revision >= 0),
  value jsonb not null
);
create table if not exists public.cancionero_programs (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  value jsonb not null
);

alter table public.cancionero_catalog enable row level security;
alter table public.cancionero_programs enable row level security;
revoke all on public.cancionero_catalog, public.cancionero_programs from public, anon, authenticated;
grant select, insert, update on public.cancionero_catalog to service_role;
grant select, insert on public.cancionero_programs to service_role;

insert into public.cancionero_catalog (id, revision, value)
values (1, 0, '{"songEdits":{},"versions":{},"toneEdits":{}}')
on conflict (id) do nothing;

commit;
