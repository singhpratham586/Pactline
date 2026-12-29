# Preview deployment checklist

The checked path is a local Next application with SQLite. For a hosted preview use a Node container for the web app with its same-origin API and a separate persistent worker. Both must use the same PostgreSQL database. This keeps worker scheduling independent of web traffic. The database, Redis, Docker images and a public URL still need environment-specific verification. The [Next.js self-hosting guide](https://nextjs.org/docs/15/app/guides/self-hosting) describes the Node runtime. [Backend configuration](backend.md) covers the optional standalone Nest API, service boundaries and rollback.

## Install and test before a release

Run the commands in the repository root on Node 22.16 or later with pnpm 10.11.0. Install Docker Engine if you want to test containers. The services check only accepts the local development database and Redis addresses.

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm typecheck
pnpm test
pnpm eval
pnpm build
pnpm exec playwright install chromium
pnpm test:browser
docker compose -f infra/compose.yaml config --quiet
docker build -f infra/web.Dockerfile -t procurement-web:preview .
docker build -f infra/Dockerfile -t procurement-service:preview .
```

## Configure a dedicated preview

1. Use managed PostgreSQL and persistent Redis with eviction disabled on a private network. Back up the target database and check that its migration history matches the deployment. Allocate an HTTPS origin to the web application. Keep the worker private.
2. Provide a secret environment file named `.env.hosted` on the host, or set the equivalent secrets in your container provider. Set `PACT_STORAGE=postgres`, `DATABASE_URL`, `REDIS_URL`, `PACT_PUBLIC_ORIGIN` (exact HTTPS origin), `PACT_MAIL=simulated` and `PACT_MEMBERS=[]`. Start without provider keys, trusted proxy flags, a live workspace or a webhook secret. The images run as the unprivileged node account. The default exposed web port is 3100.
3. Apply the migration once and run both services. A public session seeds itself. Private workspaces, if enabled, require separate provisioning. The web image already contains the API. Omit the separate Nest listener in this arrangement.

```sh
docker run --rm --env-file .env.hosted procurement-service:preview node node_modules/prisma/build/index.js migrate deploy --schema infra/schema.prisma
docker run --detach --name procurement-web --env-file .env.hosted -p 127.0.0.1:3100:3100 procurement-web:preview
docker run --detach --name procurement-worker --env-file .env.hosted procurement-service:preview node --import tsx apps/worker/index.ts
```

4. Route HTTPS traffic to the web process with a trusted reverse proxy. Preserve the host and secure origin. Configure `/api/ready` as the readiness probe and `/api/health` for liveness. Disable caching of authenticated routes. Place request limits and access controls at the ingress.
5. Test in a new browser profile. Read the order, approve 300, reload to verify the write and inspect the stored version. Check a second browser remains unchanged. Run the no-response script in the demo. For a separate worker check use a private training tenant with a due task and confirm its scheduled transition and matching audit event. Monitor failed and ambiguous jobs. No public release is verified until these pass on the hosted URL.
6. For rollback, stop new work and dispatch, review outstanding deliveries, pin the previous compatible images, then restore the pre-migration backup if necessary. Reconcile any external message status before re-enabling dispatch. Retest readiness and tenant isolation.

For a private pre-production rollout replace the token bridge with your identity provider, configure backups, rate limiting and archival, assess data volumes, review allowed contacts and perform a security review. The demo’s one-line orders, workspace-level updates and manual retention procedure are deliberate scope limits.
