-- Noticias: las lee cualquiera; publican y borran Dueño, Co-Owner y Administrador.
create function privado.es_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.perfiles where id = auth.uid() and rol in ('dueno','co_owner','administrador')) $$;
revoke execute on function privado.es_admin() from public, anon;
grant execute on function privado.es_admin() to authenticated;
create table public.noticias (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(btrim(titulo)) between 3 and 120),
  texto text not null check (char_length(btrim(texto)) between 1 and 3000),
  autor uuid not null default auth.uid(),
  creado timestamptz not null default now()
);
alter table public.noticias enable row level security;
revoke all on public.noticias from anon, authenticated;
grant select (id, titulo, texto, creado) on public.noticias to anon, authenticated;
grant insert (titulo, texto) on public.noticias to authenticated;
grant delete on public.noticias to authenticated;
create policy leer on public.noticias for select to anon, authenticated using (true);
create policy publicar on public.noticias for insert to authenticated with check (privado.es_admin() and autor = (select auth.uid()));
create policy borrar on public.noticias for delete to authenticated using (privado.es_admin());
