-- A `private` schema for helpers (ADR 0003). It is not in config.toml's exposed API schemas,
-- so nothing in it can be called through the Data API. Policies still call its helpers, so
-- signed-in users get `usage` on it, and each function grants `execute` explicitly.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
