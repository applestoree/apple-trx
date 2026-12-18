create extension if not exists pgcrypto;
do $roles$ begin create role anon nologin; exception when duplicate_object then null; end $roles$;
do $roles$ begin create role authenticated nologin; exception when duplicate_object then null; end $roles$;
do $roles$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $roles$;
