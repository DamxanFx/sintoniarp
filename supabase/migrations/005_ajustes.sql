-- Límite de tickets por hora y usuario único de Discord para no confundir rangos.
alter table public.perfiles add column discord_usuario text;
create function privado.limitar_tickets() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.tickets where autor = new.autor and creado > now() - interval '1 hour') >= 5 then
    raise exception 'Llegaste al límite de 5 tickets por hora. Inténtalo más tarde.';
  end if;
  return new;
end $$;
revoke execute on function privado.limitar_tickets() from public, anon, authenticated;
create trigger limitar_tickets before insert on public.tickets for each row execute function privado.limitar_tickets();
