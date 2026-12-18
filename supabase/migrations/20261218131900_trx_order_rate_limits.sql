-- Durable abuse protection for the public guest order endpoint.
create table if not exists public.trx_order_rate_limits (
  scope text not null check (scope in ('ip','session')),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (scope,fingerprint,window_started_at)
);
alter table public.trx_order_rate_limits enable row level security;
revoke all on table public.trx_order_rate_limits from public, anon, authenticated;
grant all on table public.trx_order_rate_limits to service_role;

create or replace function public.trx_consume_order_rate_limit(
  p_ip_fingerprint text,
  p_session_fingerprint text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_window timestamptz;
  v_ip_count integer := 0;
  v_session_count integer := 0;
  v_retry_after integer;
begin
  if p_session_fingerprint is null
     or p_session_fingerprint !~ '^[0-9a-f]{64}$'
     or (p_ip_fingerprint is not null and p_ip_fingerprint !~ '^[0-9a-f]{64}$') then
    raise exception using errcode = '22023', message = 'INVALID_RATE_LIMIT_FINGERPRINT';
  end if;

  v_window := to_timestamp(floor(extract(epoch from clock_timestamp()) / 600) * 600);

  if p_ip_fingerprint is not null then
    insert into public.trx_order_rate_limits(scope,fingerprint,window_started_at,request_count)
    values ('ip',p_ip_fingerprint,v_window,1)
    on conflict (scope,fingerprint,window_started_at)
    do update set request_count = public.trx_order_rate_limits.request_count + 1,
                  updated_at = now()
    returning request_count into v_ip_count;
  end if;

  insert into public.trx_order_rate_limits(scope,fingerprint,window_started_at,request_count)
  values ('session',p_session_fingerprint,v_window,1)
  on conflict (scope,fingerprint,window_started_at)
  do update set request_count = public.trx_order_rate_limits.request_count + 1,
                updated_at = now()
  returning request_count into v_session_count;

  delete from public.trx_order_rate_limits
  where window_started_at < v_window - interval '2 hours';

  v_retry_after := greatest(1,ceil(extract(epoch from (v_window + interval '10 minutes' - clock_timestamp())))::integer);

  if v_ip_count > 20 or v_session_count > 5 then
    return jsonb_build_object(
      'allowed',false,
      'retry_after_seconds',v_retry_after,
      'ip_limit',20,
      'session_limit',5
    );
  end if;

  return jsonb_build_object(
    'allowed',true,
    'retry_after_seconds',0,
    'ip_limit',20,
    'session_limit',5
  );
end;
$function$;

revoke all on function public.trx_consume_order_rate_limit(text,text) from public, anon, authenticated;
grant execute on function public.trx_consume_order_rate_limit(text,text) to service_role;
