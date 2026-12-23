# Codista ADMS Workers

Cloudflare Worker for the ZKTeco K40 Pro. Codista Admin stays on Vercel. This Worker owns `/iclock/*`, the D1 allowlist, and the command queue.

## Setup

1. `npm install`
2. `npx wrangler login`
3. `npx wrangler d1 create codista-adms`
4. Put the returned `database_id` in `wrangler.toml`
5. `npm run d1:migrate`
6. `npx wrangler secret put ADMS_SHARED_SECRET`
7. Set `ADMIN_INGEST_URL` in `wrangler.toml` if Admin is not `https://admin.codista.in`
8. `npm run deploy`

The Worker is served at `https://codista-adms.codista-tech.workers.dev`. Use the same `ADMS_SHARED_SECRET` and set `ADMS_WORKER_URL=https://codista-adms.codista-tech.workers.dev` on Admin.

Local:

```bash
copy .dev.vars.example .dev.vars
npm run d1:migrate:local
npm run dev
```
