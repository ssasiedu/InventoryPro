-- 0023_posting_flag.sql
-- Hosted Supabase does not let the project owner attach a custom setting to a function
-- ("alter function … set inventorypro.posting = on" needs superuser), so posting functions now switch the flag on
-- themselves through begin_posting(). The flag records the current statement and the posting function that set it.
-- posting_active() — used by the immutability triggers — is true only while that statement is running AND that posting
-- function is still on the call stack, so the flag ends when the posting function returns, exactly as before.
-- begin_posting() is not executable by app users (revoked in 0099), so they cannot switch the flag on.
set search_path to public, extensions;

create or replace function begin_posting() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_ctx text; v_caller text; v_flag text; v_ts text := statement_timestamp()::text;
begin
  get diagnostics v_ctx = pg_context;
  select m[1] into v_caller
    from regexp_matches(v_ctx, 'function (?:public\.)?([a-z0-9_]+)\(', 'g') as m
   where m[1] <> 'begin_posting' limit 1;
  if v_caller is null then
    raise exception 'begin_posting() must be called from a posting function';
  end if;
  v_flag := coalesce(current_setting('inventorypro.posting', true), '');
  if split_part(v_flag, '|', 1) = v_ts then
    if not (v_caller = any (string_to_array(split_part(v_flag, '|', 2), ','))) then
      v_flag := v_flag || ',' || v_caller;
    end if;
  else
    v_flag := v_ts || '|' || v_caller;
  end if;
  perform set_config('inventorypro.posting', v_flag, true);
end $$;

create or replace function posting_active() returns boolean
language plpgsql stable set search_path = public, extensions as $$
declare v_flag text := coalesce(current_setting('inventorypro.posting', true), ''); v_ctx text; v_fn text;
begin
  if split_part(v_flag, '|', 1) is distinct from statement_timestamp()::text then
    return false;
  end if;
  get diagnostics v_ctx = pg_context;
  foreach v_fn in array string_to_array(split_part(v_flag, '|', 2), ',') loop
    if v_ctx ~ ('function (public\.)?' || v_fn || '\(') then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- Rewrite every trigger function that still tests the old 'on' value so it uses posting_active().
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname not in ('posting_active', 'begin_posting')
             and p.prosrc like '%current_setting(''inventorypro.posting'', true) is distinct from ''on''%' loop
    execute replace(pg_get_functiondef(f.oid),
                    'current_setting(''inventorypro.posting'', true) is distinct from ''on''',
                    'not posting_active()');
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.prosrc like '%inventorypro.posting%' and p.prosrc like '%is distinct from ''on''%') then
    raise exception 'posting flag rewrite incomplete';
  end if;
end $$;
