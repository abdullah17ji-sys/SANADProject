-- The courses SELECT policy is also evaluated for signed-out visitors; the helper returns false for them.
-- The private schema is not exposed through the Data API, so this is not callable as an RPC.
grant usage on schema private to anon;
grant execute on function private.is_enrolled(uuid) to anon;
