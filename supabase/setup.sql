-- A-Kartei: Datenbank für den Sync.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und auf "Run" klicken.

create table if not exists public.items (
  user_id    uuid    not null default auth.uid() references auth.users on delete cascade,
  id         text    not null,
  kind       text    not null,               -- cards, reviews, errors, images, settings
  data       jsonb   not null default '{}',
  updated_at bigint  not null,               -- Zeitpunkt der Änderung auf dem Gerät (ms)
  deleted    boolean not null default false,
  server_ts  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
create index if not exists items_user_ts on public.items (user_id, server_ts);

alter table public.items enable row level security;

drop policy if exists "items lesen" on public.items;
drop policy if exists "items anlegen" on public.items;
drop policy if exists "items aendern" on public.items;
create policy "items lesen"   on public.items for select to authenticated using (auth.uid() = user_id);
create policy "items anlegen" on public.items for insert to authenticated with check (auth.uid() = user_id);
create policy "items aendern" on public.items for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update on public.items to authenticated;

-- Neuere Änderung gewinnt; server_ts wird bei jeder Änderung neu gesetzt (für "was ist neu seit ...").
create or replace function public.items_lww() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null; -- ältere Änderung eines anderen Geräts: ignorieren
  end if;
  new.server_ts := clock_timestamp();
  return new;
end $$;

drop trigger if exists items_lww on public.items;
create trigger items_lww before insert or update on public.items
for each row execute function public.items_lww();

-- Fotos: privater Speicher, jeder Nutzer nur in seinem eigenen Ordner
insert into storage.buckets (id, name, public) values ('images', 'images', false)
on conflict (id) do nothing;

drop policy if exists "bilder lesen" on storage.objects;
drop policy if exists "bilder hochladen" on storage.objects;
drop policy if exists "bilder aendern" on storage.objects;
drop policy if exists "bilder loeschen" on storage.objects;
create policy "bilder lesen" on storage.objects for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "bilder hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "bilder aendern" on storage.objects for update to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "bilder loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text);
