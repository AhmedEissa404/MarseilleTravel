# Supabase

The database schema lives in exactly one file: **`../supabase_schema.sql`**
(repository root). Run it once in the Supabase SQL Editor; it is safe to
re-run and ends in the same secure state every time.

Do not add numbered SQL files here again — conflicting schema paths were the
root cause of the access-control risk this replaced. The only thing that
belongs in this folder is Edge Functions (`functions/`).
