-- NICHERZ — album metadata migration
-- Run once in Supabase SQL Editor before using the admin bulk import.
-- Safe to re-run: every statement is guarded with IF NOT EXISTS.

alter table public.products
  add column if not exists release_year integer,
  add column if not exists format text default 'CD',
  add column if not exists condition text,
  add column if not exists tracklist text,
  add column if not exists label text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_release_year_check'
  ) then
    alter table public.products
      add constraint products_release_year_check
      check (release_year is null or (release_year between 1900 and 2100));
  end if;
end $$;

create index if not exists products_band_id_idx on public.products (band_id);
create index if not exists products_release_year_idx on public.products (release_year);

comment on column public.products.release_year is 'Original album release year.';
comment on column public.products.format is 'Physical format, e.g. CD.';
comment on column public.products.condition is 'Physical condition shown on the product page.';
comment on column public.products.tracklist is 'Newline-separated tracklist.';
comment on column public.products.label is 'Record label.';

-- Optional: make sure the albums category exists for the catalog.
insert into public.categories (name, slug)
values ('Albums', 'albums')
on conflict (slug) do nothing;
