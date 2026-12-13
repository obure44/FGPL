-- Trigger-side integrity checks must run with the function owner's privileges.
-- This prevents authenticated users from needing direct EXECUTE access to the
-- internal validation helper called by the trigger.
create or replace function public.check_squad_integrity_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old_squad_id uuid;
  v_new_squad_id uuid;
begin
  if tg_table_name = 'squads' then
    if tg_op <> 'INSERT' then v_old_squad_id := old.id; end if;
    if tg_op <> 'DELETE' then v_new_squad_id := new.id; end if;
  else
    if tg_op <> 'INSERT' then v_old_squad_id := old.squad_id; end if;
    if tg_op <> 'DELETE' then v_new_squad_id := new.squad_id; end if;
  end if;

  if v_old_squad_id is not null then
    perform public.validate_submitted_squad(v_old_squad_id);
  end if;
  if v_new_squad_id is not null and v_new_squad_id is distinct from v_old_squad_id then
    perform public.validate_submitted_squad(v_new_squad_id);
  end if;

  return null;
end;
$function$;

revoke execute on function public.validate_submitted_squad(uuid) from public, anon, authenticated;
