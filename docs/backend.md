# Procurement service and deployment

The browser talks to the same-origin `/api` routes. Next runs the API directly in the default installation. A separate Nest host is available for deployments that route `/api/*` to an independent service. Both entry points call the same role checks, reducer and storage transaction.

## Quick local verification

Run at the repository root with Node 22.16 or newer and pnpm. The default demonstration starts without provider credentials, Redis or Docker. A new visitor gets an isolated workspace on the first request for state.

```sh
node infra/setup.mjs
pnpm dev
```

Use `node infra/setup.mjs --installed` to skip installation after a previous install. The seed command creates an optional private training workspace and preserves it on repeated runs. The public demo has its own deterministic seed. Reset in the workspace creates a fresh session and removes just that session's data.

```sh
node --import tsx --test tests/api*.test.ts
node --import tsx apps/worker/index.ts --once
node --import tsx apps/api/server.ts
```

The Nest host listens on 127.0.0.1 port 3101 by default. The usual Next port is 3100. Check [liveness](http://localhost:3100/api/health) and [database readiness](http://localhost:3100/api/ready). An experimental SQLite warning is expected on Node 22. [Node SQLite reference](https://nodejs.org/download/release/v22.16.0/docs/api/sqlite.html).

## Local infrastructure

1. Copy `.env.example` to `.env` at the project root. Set `PACT_STORAGE=postgres`, `PACT_MAIL=mailpit` and `REDIS_URL=redis://127.0.0.1:6379`. Leave the bundled local database URL unchanged. Keep one active entry per key.
2. Copy the same configuration into `apps/web/.env.local` for Next, or inject environment variables into all processes. The CLI, Nest and worker read the root file. Keep secrets out of source control.
3. Start Docker, then run `node infra/setup.mjs --services`. It checks the local database target before starting PostgreSQL, Redis and Mailpit. Use `--installed` to keep existing dependencies.
4. Before starting a separate worker, run `node --import tsx infra/verify-services.ts` against the bundled local services. It attempts two concurrent PostgreSQL writes at the same revision, checks that one commits, starts a short-lived queue processor and delivers one approved fixture to local SMTP. It removes its test workspace on exit.
5. Start `pnpm worker` and `pnpm dev` in separate terminals. Approve a clarification in the demo, then inspect [Mailpit](http://127.0.0.1:8025). This opt-in test mode opens an SMTP connection to loopback port 1025. Use a dedicated local capture service with forwarding disabled. [Nodemailer transport](https://nodemailer.com/smtp).
6. Stop local services with `docker compose -f infra/compose.yaml down`. Persistent volumes remain.

Equivalent individual commands after configuring the environment:

```sh
docker compose -f infra/compose.yaml config --quiet
docker compose -f infra/compose.yaml up -d --wait
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm worker
```

## Data and scheduling

The transactional boundary is one versioned workspace aggregate. PostgreSQL stores it as JSONB through Prisma, with a foreign key from sessions, expiry indexes, GIN indexes, and read-only views for queues, supplier contacts, commitments, receipts, approvals, messages, jobs and audit. SQLite uses the same logical aggregate locally. Each update matches both the workspace and its previous internal revision. Acceptance, evidence, audit and outbox either commit together or return a conflict. SQL projections are operational aids. Every operator query must include the tenant identifier. The public API derives the tenant solely from its session or the authenticated gateway.

The typed reducer persists the next action, deadline, evidence, order version and status. It ends when a buyer, supplier or date is needed. The worker scans durable state every five seconds and rebuilds missing Redis jobs. Without Redis the worker evaluates the same schedule directly. Deadlines wake at 10 a.m. India time, and monitoring becomes overdue the morning after the promise. The demo advances only through explicit clock commands. Workspace and order revisions prevent superseded jobs from acting. A follow-up deadline proposes another draft or escalates. Only an approved payload can enter delivery. [BullMQ job identity](https://docs.bullmq.io/guide/jobs/job-ids) and [Prisma transaction patterns](https://www.prisma.io/docs/orm/prisma-client/queries/transactions).

The sender rechecks the content digest, exact approval, order revision, verified contact, opt-out and channel. Simulated delivery creates one receipt in the approval transaction. External sends claim work durably before network I/O. Explicit temporary refusals retry at most twice with backoff. A lost response or abandoned claim becomes uncertain and needs human reconciliation. Inspect provider logs using the tenant-scoped key before creating a fresh approval. Failed deliveries can be replayed through the API after fixing configuration. BullMQ retains up to 500 failed wake jobs. These controls reduce duplicate risk, with no exactly-once guarantee across external providers.

## Identity, roles and HTTP contract

Public sessions expire after eight hours. The cookie is HTTP-only, strict same-site and scoped to `/api`. Configure `PACT_PUBLIC_ORIGIN` with the exact HTTPS origin and no trailing slash behind a reverse proxy. Set `PACT_TRUST_PROXY=1` only when the proxy overwrites the client IP header. Request limits are per process, with a shared fallback bucket of 600 calls and 12 sign-in attempts per minute. Deploy a shared gateway limit before broad external exposure.

Private sign-in uses high-entropy access tokens. Generate a token locally and store it in a password manager. Keep only its digest in the service configuration. Run the following in a private terminal.

```sh
node -e "const c=require('node:crypto'),t=c.randomBytes(32).toString('base64url');console.log(t,c.createHash('sha256').update(t).digest('hex'))"
```

Set `PACT_MEMBERS` to a JSON array of objects like `{"workspace":"training","name":"Buyer One","role":"buyer","tokenHash":"<64 hex characters>"}`. Restart the service. Use the first value in the sign-in form. Private training data follows the server clock, so the dated example can be overdue. Removing a member prevents new sign-ins. Invalidate existing sessions in the session table when revoking access immediately.

| Role | Scope |
| --- | --- |
| Demo | All sandbox operations in that visitor's own workspace, including clock, reset and scenarios |
| Buyer | Review, edit, import, correct, link, receive and simulate ERP acknowledgement |
| Approver | Accept, edit, approve, reject, approve meetings or close a case with a reason |
| Admin | Private workspace decisions, settings and replay controls |
| Auditor | Read records and download permitted attachments |

| Route | Request or result |
| --- | --- |
| GET /api/state | Current view, version and integration mode. Creates a demo if the session is absent |
| POST /api/command | JSON `{version, command}` validated by `packages/contracts/validate.ts` |
| POST /api/attachments | JSON `{version, orderId, messageId, name, text}` for inert UTF-8 text. Up to 64 KiB per document and 1 MiB or 32 files per tenant |
| GET /api/attachments/{id} | Scoped attachment download. File contents stay out of the model and outbound mail |
| POST /api/role | JSON `{role:"auditor"}` or `{role:"demo"}` in a demo |
| POST /api/login | JSON `{token}` for a configured private member |
| POST /api/logout | Drop this session and enter a fresh demo |
| POST /api/reset | Reset this demo. Private workspaces cannot reset |
| POST /api/replay | JSON `{version, id}` for a confirmed failure, admin or demo only |
| POST /api/inbound | Authenticated server event described below |

Send `X-Workspace-Id` with the current workspace on mutations to catch a switch in another tab. Invalid input yields 422, authorization failures 401 or 403, stale writes 409 and storage failures 503. Reload the current view after a conflict and review the exact text again. Responses include `X-Request-Id`. Never log message bodies, tokens or cookies.

## Signed inbound gateway and optional inference

Set `PACT_HOOK_WORKSPACE` to one private workspace slug and `PACT_HOOK_SECRET` to a random secret of at least 32 characters. The gateway must independently verify the provider's signature, sender and conversation metadata, then sign a normalized JSON payload for this service. Do not trust a sender supplied only in the message body. Direct third-party webhooks require that gateway translation.

```json
{"eventId":"provider-628","id":"PO-10482","from":"orders@alder.example","thread":"thread-PO-10482","text":"Please confirm the receiving window."}
```

Send the Unix epoch in seconds as `X-Event-Timestamp` and the lowercase hex HMAC-SHA256 digest of `timestamp + "." + rawUtf8Body` as `X-Event-Signature`. The timestamp window is five minutes. Retain the event ID on retries. Duplicate events log a skip. Mismatched messages go to the unmatched queue. See `tests/api.test.ts` for a complete signed replay exercise.

The default extractor is deterministic. Set all of `PACT_MODEL_URL` (full HTTPS chat-completions endpoint), `PACT_MODEL_NAME` and `PACT_MODEL_KEY` only for a reviewed, authorized provider. Only private signed inbound events can request inference. The model receives the new text, clock, time zone, order number and open quantity. Each request allows seven seconds and up to 950 output tokens. The service checks up to 20 recorded model attempts per UTC day before calling. Set a hard provider budget too, since concurrent requests can overlap. Validate model proposals against the deterministic evidence parser. Inconsistent or malformed responses, quotas and timeouts go to manual review. Provider-reported usage appears in the audit. The deterministic evaluation makes no claims about model accuracy.

## External communications and ERP

The live email path is disabled by default. Validate the Mailpit path first. For a separately authorized production deployment, configure the following on both API and worker.

- Set `PACT_LIVE_WORKSPACE` and `PACT_SEED_WORKSPACE` to the same new private slug. Use a dedicated database. The live seed creates an empty order book. Avoid reusing any training workspace.
- Set `PACT_ALLOWED_EMAILS` to a comma-separated list of individually verified recipients. Set `PACT_VERIFIED_CONTACTS` to a JSON array with `name` (supplier), `contact`, `email` and IANA `timezone` for each independently verified recipient. Run `pnpm db:seed` once. Existing tenants are never overwritten.
- Set `NODE_ENV=production`, `PACT_MAIL=resend`, `PACT_VERIFIED_FROM` and `RESEND_API_KEY`. Configure private members for that slug. Import only authorized orders using the exact supplier names, then have an approver review the draft, recipient and source. Keep the worker running. Verify provider acceptance and delivery separately. [Resend email API](https://resend.com/docs/api-reference/emails/send-email) and [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys).
- Calls and meetings in the demo are simulated. The optional `testVoiceCredentials()` function in `packages/adapters/voice.ts` uses test-only Twilio input numbers when `PACT_VOICE_TEST=enabled` and the test SID and token are set. It is separate from all order actions. [Twilio test credentials](https://www.twilio.com/docs/iam/test-credentials). Calendar export creates a local file. Live voice, video hosting and meeting delivery are unconfigured.
- CSV import is functional. ERP operations use a local version and acknowledgement. For SAP or Oracle, map purchasing organization, PO, item, schedule line, material unit and supplier identity at ingestion. Preserve the ERP revision for conditional writes. Import goods receipt movements with a stable document, fiscal year and line key. Reconcile reversals and unit conversion rules with a buyer. Keep proposed delivery changes separate from posted goods receipts. No commercial connector is commissioned here.

## Hosted deployment and rollback

Run the web service with the in-process route, or route the same-origin API prefix to a dedicated Nest process. Use a private PostgreSQL database and managed Redis with eviction disabled. Inject secrets at runtime and restrict database access to the API and worker. Run migrations once per release before starting new processes.

```sh
docker build -f infra/Dockerfile -t procurement-service:local .
docker run --rm --env-file .env.hosted procurement-service:local node node_modules/prisma/build/index.js migrate deploy --schema infra/schema.prisma
docker run --rm --env-file .env.hosted -p 127.0.0.1:3101:3101 procurement-service:local
docker run --rm --env-file .env.hosted procurement-service:local node --import tsx apps/worker/index.ts
```

Use a private runtime environment file with reachable service hostnames, `PACT_STORAGE=postgres`, `DATABASE_URL`, `REDIS_URL`, `PACT_PUBLIC_ORIGIN` and `PACT_BIND=0.0.0.0`. Run the final two commands in separate terminals or services. The capture transport uses loopback and is designed for a local, host-based API. Verify health, readiness, an isolated demo mutation and a private test deadline before routing traffic.

Back up PostgreSQL before migration. To roll back, pause ingress and worker dispatch, inspect pending and uncertain deliveries, restore a compatible application version, and restore a tested backup if schema changes require it. Reconcile external provider receipts before restoring worker dispatch. Rebuild scheduled jobs from durable state.

**Operational limits.** This implementation updates a whole small-workspace aggregate, scans active tenants and stores a bounded set of text attachments inside that aggregate. For high volume, partition cases and index a separate wake table before scaling out. Private retention settings capture the policy value. Enforce organizational archival and deletion rules separately. The private token bridge lacks federated SSO, and audit records need write-once archival for compliance use. This release covers one independently tracked line per imported purchase order.

