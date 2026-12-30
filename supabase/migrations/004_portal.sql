-- Normativas y guías (contenido), productos de la tienda y pedidos por ticket.
create table public.contenido (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('regla','guia')),
  categoria text not null check (char_length(btrim(categoria)) between 2 and 60),
  titulo text not null check (char_length(btrim(titulo)) between 3 and 120),
  texto text not null check (char_length(btrim(texto)) between 1 and 5000),
  creado timestamptz not null default now()
);
create table public.productos (
  id bigint generated always as identity primary key,
  categoria text not null check (categoria in ('vip','monedas','vehiculos','propiedades','otros')),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 80),
  precio text check (char_length(precio) <= 40),
  descripcion text check (char_length(descripcion) <= 1000),
  creado timestamptz not null default now()
);
alter table public.contenido enable row level security;
alter table public.productos enable row level security;
revoke all on public.contenido, public.productos from anon, authenticated;
grant select on public.contenido, public.productos to anon, authenticated;
grant insert, update, delete on public.contenido, public.productos to authenticated;
create policy leer on public.contenido for select to anon, authenticated using (true);
create policy leer on public.productos for select to anon, authenticated using (true);
create policy crear on public.contenido for insert to authenticated with check (privado.es_admin());
create policy editar on public.contenido for update to authenticated using (privado.es_admin()) with check (privado.es_admin());
create policy borrar on public.contenido for delete to authenticated using (privado.es_admin());
create policy crear on public.productos for insert to authenticated with check (privado.es_admin());
create policy editar on public.productos for update to authenticated using (privado.es_admin()) with check (privado.es_admin());
create policy borrar on public.productos for delete to authenticated using (privado.es_admin());

-- Cada quien puede poner el nombre de su personaje (solo esa columna y su fila).
grant update (nombre) on public.perfiles to authenticated;

-- El pedido es un ticket de pagos; producto y precio salen de la base, no del navegador.
create function public.pedir_producto(p_producto bigint, p_personaje text) returns bigint
language plpgsql set search_path = '' as $$
declare p public.productos; n text := btrim(coalesce(p_personaje, ''));
begin
  select * into p from public.productos where id = p_producto;
  if p.id is null then raise exception 'Ese producto ya no está disponible'; end if;
  if n !~ '^[A-Za-z0-9_]{3,24}$' then raise exception 'Escribe el nombre de tu personaje, como Nombre_Apellido'; end if;
  return public.abrir_ticket('pagos', left('Pedido: ' || p.nombre, 100),
    format(E'Producto: %s\nPrecio: %s\nPersonaje: %s', p.nombre, coalesce(nullif(btrim(p.precio), ''), 'por confirmar'), n));
end $$;
revoke execute on function public.pedir_producto(bigint, text) from public, anon;
grant execute on function public.pedir_producto(bigint, text) to authenticated;

insert into public.contenido (tipo, categoria, titulo, texto) values
 ('regla','Ejemplo: convivencia','Respeto','Nada de insultos fuera del personaje.'),
 ('regla','Ejemplo: juego de rol','No DM (DeathMatch)','No mates sin una razón de rol.'),
 ('regla','Ejemplo: juego de rol','No PG (PowerGaming)','No hagas cosas irreales con tu personaje.'),
 ('regla','Ejemplo: juego de rol','No MG (MetaGaming)','No uses en el juego información de fuera del rol.'),
 ('guia','Recién llegado','Instala el juego','Necesitas GTA San Andreas y el cliente de SA-MP en tu PC.'),
 ('guia','Recién llegado','Agrega el servidor','Guarda la IP 162.35.51.99:7002 en tus favoritos de SA-MP.'),
 ('guia','Recién llegado','Crea tu personaje','Entra al servidor, regístrate dentro del juego y empieza tu historia.');
