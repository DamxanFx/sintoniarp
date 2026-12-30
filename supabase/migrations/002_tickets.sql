alter table public.perfiles add column discord_id text unique, add column discord_nombre text, add column miembro_en timestamptz;
revoke update on public.perfiles from authenticated;

create function privado.es_staff() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.perfiles where id = auth.uid() and rol <> 'jugador') $$;
create function privado.es_dueno() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.perfiles where id = auth.uid() and rol = 'dueno') $$;
grant usage on schema privado to authenticated;
revoke execute on all functions in schema privado from public, anon;
grant execute on function privado.es_staff(), privado.es_dueno() to authenticated;
create policy dueno_ve_todos on public.perfiles for select to authenticated using (privado.es_dueno());

create table public.tickets (
  id bigint generated always as identity primary key,
  autor uuid not null references public.perfiles(id) on delete cascade,
  autor_nombre text not null,
  categoria text not null check (categoria in ('soporte','pagos','reportes','apelaciones')),
  asunto text not null check (char_length(asunto) between 3 and 100),
  estado text not null default 'abierto' check (estado in ('abierto','en_proceso','cerrado')),
  atiende text,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create table public.mensajes (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.tickets(id) on delete cascade,
  autor uuid not null,
  autor_nombre text not null,
  del_equipo boolean not null,
  texto text not null check (char_length(texto) between 1 and 2000),
  creado timestamptz not null default now()
);
create index on public.mensajes (ticket_id);
create index on public.tickets (autor);
create table public.auditoria (
  id bigint generated always as identity primary key,
  actor uuid not null, accion text not null, detalle text, creado timestamptz not null default now()
);
alter table public.tickets enable row level security;
alter table public.mensajes enable row level security;
alter table public.auditoria enable row level security;
revoke all on public.tickets, public.mensajes, public.auditoria from anon, authenticated;
grant select on public.tickets, public.mensajes, public.auditoria to authenticated;
create policy ver_tickets on public.tickets for select to authenticated using (autor = (select auth.uid()) or privado.es_staff());
create policy ver_mensajes on public.mensajes for select to authenticated using (exists (select 1 from public.tickets t where t.id = ticket_id));
create policy ver_auditoria on public.auditoria for select to authenticated using (privado.es_dueno());

create function public.abrir_ticket(p_categoria text, p_asunto text, p_texto text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare p public.perfiles; t bigint;
begin
  select * into p from public.perfiles where id = auth.uid() for update;
  if p.id is null or p.miembro_en is null or p.miembro_en < now() - interval '30 days' then
    raise exception 'Verifica tu Discord para abrir un ticket';
  end if;
  if (select count(*) from public.tickets where autor = p.id and estado <> 'cerrado') >= 3 then
    raise exception 'Ya tienes 3 tickets sin cerrar';
  end if;
  insert into public.tickets (autor, autor_nombre, categoria, asunto) values (p.id, p.discord_nombre, p_categoria, btrim(p_asunto)) returning id into t;
  insert into public.mensajes (ticket_id, autor, autor_nombre, del_equipo, texto) values (t, p.id, p.discord_nombre, false, btrim(p_texto));
  return t;
end $$;

create function public.responder_ticket(p_ticket bigint, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.perfiles; t public.tickets; equipo boolean;
begin
  select * into p from public.perfiles where id = auth.uid() for update;
  select * into t from public.tickets where id = p_ticket for update;
  if p.id is null or t.id is null or (t.autor <> p.id and p.rol = 'jugador') then raise exception 'Ticket no encontrado'; end if;
  if t.estado = 'cerrado' then raise exception 'El ticket está cerrado'; end if;
  if (select count(*) from public.mensajes where autor = p.id and creado > now() - interval '1 minute') >= 10 then
    raise exception 'Espera un momento antes de enviar más mensajes';
  end if;
  equipo := p.rol <> 'jugador' and t.autor <> p.id;
  insert into public.mensajes (ticket_id, autor, autor_nombre, del_equipo, texto)
    values (t.id, p.id, coalesce(p.discord_nombre, 'Equipo'), equipo, btrim(p_texto));
  update public.tickets set actualizado = now(),
    estado = case when equipo then 'en_proceso' else estado end,
    atiende = case when equipo then coalesce(atiende, p.discord_nombre, 'Equipo') else atiende end
    where id = t.id;
end $$;

create function public.estado_ticket(p_ticket bigint, p_estado text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.perfiles; t public.tickets;
begin
  select * into p from public.perfiles where id = auth.uid();
  select * into t from public.tickets where id = p_ticket for update;
  if p.id is null or t.id is null or (t.autor <> p.id and p.rol = 'jugador') then raise exception 'Ticket no encontrado'; end if;
  if p.rol = 'jugador' and p_estado <> 'cerrado' then raise exception 'Solo el equipo puede hacer eso'; end if;
  update public.tickets set estado = p_estado, actualizado = now(),
    atiende = case when p_estado = 'en_proceso' then coalesce(p.discord_nombre, 'Equipo') else atiende end
    where id = t.id;
  if p.rol <> 'jugador' then
    insert into public.auditoria (actor, accion, detalle) values (p.id, 'ticket_' || p_estado, '#' || t.id);
  end if;
end $$;

create function public.cambiar_rol(p_usuario uuid, p_rol public.rol) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_dueno() then raise exception 'Solo el Dueño puede cambiar rangos'; end if;
  if p_rol = 'dueno' or p_usuario = auth.uid() then raise exception 'Ese cambio no está permitido'; end if;
  update public.perfiles set rol = p_rol where id = p_usuario;
  insert into public.auditoria (actor, accion, detalle) values (auth.uid(), 'cambiar_rol', p_usuario || ' -> ' || p_rol);
end $$;

revoke execute on function public.abrir_ticket(text,text,text), public.responder_ticket(bigint,text), public.estado_ticket(bigint,text), public.cambiar_rol(uuid,public.rol) from public, anon;
grant execute on function public.abrir_ticket(text,text,text), public.responder_ticket(bigint,text), public.estado_ticket(bigint,text), public.cambiar_rol(uuid,public.rol) to authenticated;
