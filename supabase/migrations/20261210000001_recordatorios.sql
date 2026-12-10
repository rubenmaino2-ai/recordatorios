-- App Recordatorios: secretaria personal por voz (recordatorios.resortesnv.com.ar).
-- Se graba un audio, se crea el recordatorio, a la hora avisa al celular y
-- vuelve a preguntar "¿ya lo hiciste?" cada N minutos (dentro del horario de
-- la persona) hasta que lo marque hecho. Cada mañana manda la agenda del día.
-- Esquema propio en el mismo proyecto Supabase que Gestión, Producción,
-- Finanzas y Ventas. Cada persona ve y toca SOLO sus recordatorios.
--
-- Igual que el resto de las apps: authenticated solo tiene SELECT y toda
-- escritura pasa por funciones SECURITY DEFINER que validan auth.uid().

create schema if not exists recordatorios;
grant usage on schema recordatorios to authenticated, service_role;

-- ---------------------------------------------------------------- tablas

create table recordatorios.tareas (
  id             uuid primary key default gen_random_uuid(),
  id_usuario     uuid not null references auth.users(id) on delete cascade,
  titulo         text not null check (length(btrim(titulo)) between 1 and 300),
  -- Lo que dijo la persona, tal cual salió de la transcripción.
  transcripcion  text,
  -- Cuándo avisar (instante real; se muestra en hora de Argentina).
  avisar_at      timestamptz not null,
  estado         text not null default 'pendiente' check (estado in ('pendiente', 'hecha')),
  -- Próximo aviso pendiente. Arranca igual a avisar_at y, después de cada
  -- aviso, se corre "insistir_cada_min" (dentro del horario) hasta que esté hecha.
  proximo_aviso_at timestamptz not null,
  avisos_enviados  int not null default 0,
  ultimo_aviso_at  timestamptz,
  creada_at      timestamptz not null default now(),
  hecha_at       timestamptz
);

create index tareas_usuario_idx on recordatorios.tareas (id_usuario, avisar_at);
create index tareas_por_avisar_idx on recordatorios.tareas (proximo_aviso_at)
  where estado = 'pendiente';

-- Cómo quiere que lo persiga cada persona. Sin fila = valores por defecto.
create table recordatorios.preferencias (
  id_usuario         uuid primary key references auth.users(id) on delete cascade,
  insistir_cada_min  int  not null default 30 check (insistir_cada_min between 5 and 1440),
  hora_inicio        time not null default '08:00',
  hora_fin           time not null default '21:00',
  hora_resumen       time not null default '08:00',
  ultimo_resumen     date,
  check (hora_inicio < hora_fin)
);

-- Un celular (navegador) suscripto a notificaciones push.
create table recordatorios.suscripciones (
  endpoint     text primary key,
  id_usuario   uuid not null references auth.users(id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  dispositivo  text,
  creada_at    timestamptz not null default now()
);

create index suscripciones_usuario_idx on recordatorios.suscripciones (id_usuario);

alter table recordatorios.tareas enable row level security;
alter table recordatorios.suscripciones enable row level security;
alter table recordatorios.preferencias enable row level security;

create policy tareas_propias on recordatorios.tareas
  for select to authenticated using (id_usuario = auth.uid());
create policy suscripciones_propias on recordatorios.suscripciones
  for select to authenticated using (id_usuario = auth.uid());
create policy preferencias_propias on recordatorios.preferencias
  for select to authenticated using (id_usuario = auth.uid());

revoke all on recordatorios.tareas, recordatorios.suscripciones, recordatorios.preferencias from anon, authenticated;
grant select on recordatorios.tareas, recordatorios.suscripciones, recordatorios.preferencias to authenticated;
grant all on recordatorios.tareas, recordatorios.suscripciones, recordatorios.preferencias to service_role;

-- --------------------------------------------------------- horario de aviso

-- Lleva un instante al horario de la persona (hora de Argentina): si cae
-- antes del inicio, al inicio de ese día; si cae después del fin, al inicio
-- del día siguiente.
create or replace function recordatorios.ajustar_a_horario(p_ts timestamptz, p_inicio time, p_fin time)
returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  v_local timestamp := p_ts at time zone 'America/Argentina/Buenos_Aires';
begin
  if v_local::time < p_inicio then
    return (v_local::date + p_inicio) at time zone 'America/Argentina/Buenos_Aires';
  elsif v_local::time > p_fin then
    return (v_local::date + 1 + p_inicio) at time zone 'America/Argentina/Buenos_Aires';
  end if;
  return p_ts;
end $$;

-- ------------------------------------------------------------- funciones

create or replace function recordatorios.crear_tarea(
  p_titulo text,
  p_avisar_at timestamptz,
  p_transcripcion text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  if p_titulo is null or length(btrim(p_titulo)) = 0 then
    raise exception 'Falta el texto del recordatorio';
  end if;
  if p_avisar_at is null then
    raise exception 'Falta la fecha del recordatorio';
  end if;

  insert into recordatorios.tareas (id_usuario, titulo, avisar_at, proximo_aviso_at, transcripcion)
  values (auth.uid(), btrim(p_titulo), p_avisar_at, p_avisar_at, nullif(btrim(p_transcripcion), ''))
  returning id into v_id;

  return v_id;
end $$;

create or replace function recordatorios.editar_tarea(
  p_id uuid,
  p_titulo text,
  p_avisar_at timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_titulo is null or length(btrim(p_titulo)) = 0 then
    raise exception 'Falta el texto del recordatorio';
  end if;

  update recordatorios.tareas
     set titulo = btrim(p_titulo),
         proximo_aviso_at = case when avisar_at is distinct from p_avisar_at then p_avisar_at else proximo_aviso_at end,
         avisos_enviados = case when avisar_at is distinct from p_avisar_at then 0 else avisos_enviados end,
         avisar_at = p_avisar_at
   where id = p_id and id_usuario = auth.uid();

  if not found then
    raise exception 'Recordatorio inexistente';
  end if;
end $$;

-- Posponer: el próximo aviso sale en N minutos (no cambia el "para cuándo").
create or replace function recordatorios.posponer_tarea(p_id uuid, p_minutos int)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_minutos is null or p_minutos < 1 or p_minutos > 60 * 24 * 30 then
    raise exception 'Minutos inválidos';
  end if;

  update recordatorios.tareas
     set proximo_aviso_at = now() + make_interval(mins => p_minutos),
         estado = 'pendiente',
         hecha_at = null
   where id = p_id and id_usuario = auth.uid();

  if not found then
    raise exception 'Recordatorio inexistente';
  end if;
end $$;

create or replace function recordatorios.marcar_hecha(p_id uuid, p_hecha boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update recordatorios.tareas
     set estado = case when p_hecha then 'hecha' else 'pendiente' end,
         hecha_at = case when p_hecha then now() else null end,
         -- Si la desmarca, vuelve a avisar enseguida si ya estaba vencida.
         proximo_aviso_at = case when p_hecha then proximo_aviso_at else greatest(avisar_at, now()) end
   where id = p_id and id_usuario = auth.uid();

  if not found then
    raise exception 'Recordatorio inexistente';
  end if;
end $$;

create or replace function recordatorios.borrar_tarea(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from recordatorios.tareas where id = p_id and id_usuario = auth.uid();
  if not found then
    raise exception 'Recordatorio inexistente';
  end if;
end $$;

create or replace function recordatorios.guardar_suscripcion(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_dispositivo text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' then
    raise exception 'Suscripción inválida';
  end if;

  insert into recordatorios.suscripciones (endpoint, id_usuario, p256dh, auth, dispositivo)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_dispositivo, 200))
  on conflict (endpoint) do update
     set id_usuario = excluded.id_usuario,
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         dispositivo = excluded.dispositivo;
end $$;

create or replace function recordatorios.borrar_suscripcion(p_endpoint text)
returns void
language sql security definer set search_path = '' as $$
  delete from recordatorios.suscripciones
   where endpoint = p_endpoint and id_usuario = auth.uid();
$$;

create or replace function recordatorios.guardar_preferencias(
  p_insistir_cada_min int,
  p_hora_inicio time,
  p_hora_fin time,
  p_hora_resumen time
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  if p_hora_inicio >= p_hora_fin then
    raise exception 'El horario de inicio tiene que ser antes que el de fin';
  end if;

  insert into recordatorios.preferencias (id_usuario, insistir_cada_min, hora_inicio, hora_fin, hora_resumen)
  values (auth.uid(), p_insistir_cada_min, p_hora_inicio, p_hora_fin, p_hora_resumen)
  on conflict (id_usuario) do update
     set insistir_cada_min = excluded.insistir_cada_min,
         hora_inicio = excluded.hora_inicio,
         hora_fin = excluded.hora_fin,
         hora_resumen = excluded.hora_resumen;
end $$;

-- Solo para el despachador de avisos (service_role). Toma los recordatorios
-- pendientes cuyo próximo aviso ya llegó, y en el mismo paso agenda el
-- siguiente ("¿ya lo hiciste?") según la preferencia de la persona. Así dos
-- corridas que se pisen no mandan el mismo aviso dos veces.
create or replace function recordatorios.tomar_avisos(p_limite int default 300)
returns table (id uuid, id_usuario uuid, titulo text, avisar_at timestamptz, avisos_enviados int)
language sql security definer set search_path = '' as $$
  with vencidas as (
    select x.id,
           coalesce(p.insistir_cada_min, 30) as cada,
           coalesce(p.hora_inicio, '08:00'::time) as inicio,
           coalesce(p.hora_fin, '21:00'::time) as fin
      from recordatorios.tareas x
      left join recordatorios.preferencias p on p.id_usuario = x.id_usuario
     where x.estado = 'pendiente'
       and x.proximo_aviso_at <= now()
     order by x.proximo_aviso_at
     limit p_limite
     for update of x skip locked
  )
  update recordatorios.tareas t
     set avisos_enviados = t.avisos_enviados + 1,
         ultimo_aviso_at = now(),
         proximo_aviso_at = recordatorios.ajustar_a_horario(
           now() + make_interval(mins => v.cada), v.inicio, v.fin)
    from vencidas v
   where t.id = v.id
  returning t.id, t.id_usuario, t.titulo, t.avisar_at, t.avisos_enviados;
$$;

-- Solo para el despachador (service_role). Personas con el celular
-- suscripto a las que ya les toca el resumen de hoy y todavía no lo
-- recibieron. Las marca como enviadas en el mismo paso.
create or replace function recordatorios.tomar_resumenes()
returns table (id_usuario uuid, para_hoy int, atrasadas int, titulos text[])
language plpgsql security definer set search_path = '' as $$
declare
  v_ahora timestamp := now() at time zone 'America/Argentina/Buenos_Aires';
  v_hoy date := v_ahora::date;
begin
  -- Quien tiene celular suscripto y todavía no tiene preferencias: valores por defecto.
  insert into recordatorios.preferencias (id_usuario)
  select distinct s.id_usuario from recordatorios.suscripciones s
  on conflict do nothing;

  return query
  with toca as (
    update recordatorios.preferencias p
       set ultimo_resumen = v_hoy
     where v_ahora::time >= p.hora_resumen
       and (p.ultimo_resumen is null or p.ultimo_resumen < v_hoy)
       and exists (select 1 from recordatorios.suscripciones s where s.id_usuario = p.id_usuario)
    returning p.id_usuario
  )
  select toca.id_usuario,
         count(*) filter (where (t.avisar_at at time zone 'America/Argentina/Buenos_Aires')::date = v_hoy)::int,
         count(*) filter (where (t.avisar_at at time zone 'America/Argentina/Buenos_Aires')::date < v_hoy)::int,
         (array_agg(t.titulo order by t.avisar_at))[1:6]
    from toca
    join recordatorios.tareas t
      on t.id_usuario = toca.id_usuario
     and t.estado = 'pendiente'
     and (t.avisar_at at time zone 'America/Argentina/Buenos_Aires')::date <= v_hoy
   group by toca.id_usuario;
end $$;

revoke all on all functions in schema recordatorios from public, anon;
grant execute on function
  recordatorios.crear_tarea(text, timestamptz, text),
  recordatorios.editar_tarea(uuid, text, timestamptz),
  recordatorios.posponer_tarea(uuid, int),
  recordatorios.marcar_hecha(uuid, boolean),
  recordatorios.borrar_tarea(uuid),
  recordatorios.guardar_suscripcion(text, text, text, text),
  recordatorios.borrar_suscripcion(text),
  recordatorios.guardar_preferencias(int, time, time, time)
to authenticated;
revoke execute on function recordatorios.tomar_avisos(int), recordatorios.tomar_resumenes(),
  recordatorios.ajustar_a_horario(timestamptz, time, time) from authenticated;
grant execute on function recordatorios.tomar_avisos(int), recordatorios.tomar_resumenes() to service_role;
