-- Run group allocation with the function owner's privileges.
-- The function still scopes all changes using auth.uid() and the caller's own team.
ALTER FUNCTION public.save_group_allocation(jsonb) SECURITY DEFINER;
ALTER FUNCTION public.save_group_allocation(jsonb) SET search_path = '';
ALTER FUNCTION public.save_group_allocation(jsonb) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.save_group_allocation(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_group_allocation(jsonb) TO authenticated;
