/*
# Add secure design-request moderation

1. Plain-English summary
Adds the server-authorized action used by SHREEJI staff to review a customer design request and record an internal note.

2. Security
- Only owner, manager, and order_staff roles can moderate requests.
- The caller is taken from the signed-in session.
- Every moderation action is written to the admin audit log.
- No customer can call this action or change an internal note directly.
*/

CREATE OR REPLACE FUNCTION public.admin_update_design_request(
  p_request_id uuid,
  p_status text,
  p_internal_note text DEFAULT ''
)
RETURNS public.design_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.design_requests;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_status NOT IN ('new', 'reviewing', 'approved', 'rejected', 'completed') THEN
    RAISE EXCEPTION 'Invalid request status';
  END IF;

  UPDATE public.design_requests
  SET status = p_status,
      internal_note = left(COALESCE(p_internal_note, ''), 1000),
      updated_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_request;

  IF v_request.id IS NULL THEN
    RAISE EXCEPTION 'Design request not found';
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'update_status', 'design_request', p_request_id, jsonb_build_object('status', p_status));
  RETURN v_request;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_design_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_design_request(uuid, text, text) TO authenticated;
