-- Perfiles, rangos y protección del Dueño (ya aplicado en el proyecto).
-- El correo del Dueño NO se guarda en el repositorio; se configura una vez en la base:
--   insert into privado.ajustes values ('correo_dueno', 'CORREO');
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
create table privado.ajustes (clave text primary key, valor text not null);
create type public.rol as enum ('dueno','co_owner','administrador','moderador','soporte','jugador');
create table public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text check (nombre ~ '^[A-Za-z0-9_]{3,24}$'),
  rol public.rol not null default 'jugador',
  creado timestamptz not null default now()
);
create unique index perfiles_nombre_unico on public.perfiles (lower(nombre));
create unique index perfiles_un_dueno on public.perfiles (rol) where rol = 'dueno';
alter table public.perfiles enable row level security;
revoke all on public.perfiles from anon, authenticated;
grant select on public.perfiles to authenticated;
grant update (nombre) on public.perfiles to authenticated;
create policy ver_propio on public.perfiles for select to authenticated using ((select auth.uid()) = id);
create policy editar_propio on public.perfiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create function privado.sincronizar_perfil() returns trigger language plpgsql security definer set search_path = '' as $$
declare n text := new.raw_user_meta_data->>'nombre';
begin
  if n is null or n !~ '^[A-Za-z0-9_]{3,24}$' or exists (select 1 from public.perfiles p where lower(p.nombre) = lower(n)) then
    n := null;
  end if;
  insert into public.perfiles (id, nombre) values (new.id, n) on conflict (id) do nothing;
  if new.email_confirmed_at is not null
     and lower(new.email) = (select lower(valor) from privado.ajustes where clave = 'correo_dueno')
     and not exists (select 1 from public.perfiles where rol = 'dueno') then
    update public.perfiles set rol = 'dueno' where id = new.id;
  end if;
  return new;
end $$;
create trigger al_cambiar_usuario after insert or update of email_confirmed_at, email on auth.users
  for each row execute function privado.sincronizar_perfil();
create function privado.proteger_dueno() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.rol = 'dueno' then
    if tg_op = 'DELETE' then raise exception 'La cuenta del Dueño no se puede eliminar'; end if;
    if new.rol <> 'dueno' or new.id <> old.id then raise exception 'El rango del Dueño no se puede cambiar'; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger proteger_dueno before update or delete on public.perfiles
  for each row execute function privado.proteger_dueno();
