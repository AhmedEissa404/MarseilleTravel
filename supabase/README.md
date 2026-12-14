# Supabase

The database schema lives in exactly one file: **`../supabase_schema.sql`**
(repository root). Run it once, as a new query in the Supabase SQL Editor,
at setup. It starts with a **full reset**: every object previous queries
created in the `public` schema is dropped and all `public` data is wiped,
then the final secure schema is rebuilt from scratch so nothing old can
conflict. ⚠️ Re-running it wipes data entered since the first run — run it
once at setup, and only re-run if you intend to reset everything.

Do not add numbered SQL files here again — conflicting schema paths were the
root cause of the access-control risk this replaced. The only thing that
belongs in this folder is Edge Functions (`functions/`).

For a project that is already live with data, never re-run the full schema:
later database changes ship as a small, idempotent incremental migration
that is run alone in a new query after a backup, and the full schema file
is updated in the same change so a fresh setup still builds everything.

## Edge Function: invite-user

Sends invitation emails. It verifies the caller's JWT, requires
`is_admin()` (owner or an active admin row in `app_users`) before using the
service-role key, only accepts POST, echoes CORS only for allowlisted
origins, validates the redirect target against an allowlist, rate-limits
bursts in-function (best effort; Supabase Auth email limits still apply),
and returns generic Arabic errors — provider error text never reaches the
browser, and the response does not reveal whether an account exists.

Required secrets (Supabase Dashboard → Edge Functions → Secrets, or
`supabase secrets set`). Without `ALLOWED_ORIGINS` the function fails
closed and refuses every browser call:

```bash
supabase secrets set ALLOWED_ORIGINS="https://your-site.example,http://localhost:3000"
# Optional; defaults to ALLOWED_ORIGINS. Each entry must be https
# (http only for localhost), and the same URLs must also be listed under
# Authentication → URL Configuration → Redirect URLs.
supabase secrets set ALLOWED_REDIRECT_URLS="https://your-site.example"
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are
provided to functions automatically — never set or copy the service-role
key anywhere else.

Deploy from the repository root:

```bash
supabase functions deploy invite-user --project-ref <project-ref>
```

The `@supabase/supabase-js` import is pinned exactly
(`jsr:@supabase/supabase-js@2.120.0`, matching `package-lock.json`).
Update it deliberately, together with the app dependency, never to a
floating range.
