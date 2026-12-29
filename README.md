# Pactline

**AI supplier coordination and purchase order follow-up**  
Author · Pratham Singh Bisht

A buyer can have a supplier’s written promise and still be short on assembly day. Pactline links each proposed quantity and delivery date to the supplier’s exact words, asks a buyer to approve the response, and keeps an order open until the warehouse records what arrived. Its built-in example follows 500 machined housings from an overdue order through a split delivery and planning escalation.

[Open the local overview](http://127.0.0.1:3100/) · [Try the demo](http://127.0.0.1:3100/app/today?demo=1) · [Interview script](docs/demo.md) · [Screenshots](docs/screenshots) · [Evaluation](eval/report.md) · [Deployment](docs/deploy.md)

![The Pactline overview with the read-only sample order](docs/screenshots/overview-1440.png)

## Run locally

Use Node.js 22.16 or later and pnpm 10.11.0. The default demonstration persists to SQLite on this machine. No account, paid service or Docker container is needed. The local server must be running for these links to work.

**On Windows**, open `Start Pactline.cmd`. It checks for Node, installs dependencies through npx on first use if needed, and opens the local site. Leave its terminal open. The launcher reuses an existing local instance, or runs a built production copy if present. For source changes, use the development command below. Avoid running a build while the development server uses the same output directory.

**From a clean checkout**, run these commands in the directory containing this README.

```sh
npm install --global pnpm@10.11.0
pnpm install --frozen-lockfile
node infra/setup.mjs --installed
pnpm dev
```

The global install is unnecessary if pnpm is already present. To install without a global package manager, use `npx --yes pnpm@10.11.0 install --frozen-lockfile`, then `node infra/setup.mjs --installed` and `npm run dev`. Use a drive with room for dependencies and build caches. The server listens on port 3100. To run an optimized build instead, stop development with Ctrl+C and use `pnpm build` followed by `pnpm start`.

The local setup script creates a private training seed if missing. The public demo independently creates an eight-hour session the first time it reads state. Use **Reset** in the top bar to recreate only the current demo. This deletes that demo’s changes, including its imports and attachments. Reloading a page keeps its data. The root page always opens the public overview. Sign-in for private workspaces requires a configured token.

## Demonstrate the case

The demo starts on **14 September 2026 at 10 AM IST**. Alder Works was due to deliver 500 machined housings on 11 September. Assembly needs all 500 by 17 September. Nothing has arrived.

> We’ll deliver 300 housings on 16 September. The remaining 200 may arrive on 21 September. I’ll confirm tomorrow.

1. In the overview, select either quantity to highlight its source. Inspect **Reply**, **Review** and **Next action**. The supplier’s “tomorrow” means 15 September for a follow-up.
2. Open **Today → Alder Works · PO-10482**. Select **Accept 300 units**. The balance now reads **300 promised by 17 Sep · 200 at risk · 0 received**.
3. Check the exact recipient and text, edit if needed and select **Approve follow-up**. With **Confirm remaining units late** selected, choose **Simulate reply**. A firm date of 21 September still leaves a 200-unit gap for 17 September. Leah Kim owns the planning escalation.
4. Record separate receipts for 300 and 200 units. Check the closed case and audit history after refresh. No supplier message can record a receipt. An explicit issue closure requires a reason and preserves the unreceived balance.
5. Reset for the [alternate no-response rehearsal](docs/demo.md). After the first clarification, simulate no response. Advance one day, approve the reminder and advance one more day. The cap forces a human handoff.

![Buyer work queue with coverage and recorded activity](docs/screenshots/today-1440.png)

![Order evidence and proposed changes](docs/screenshots/review-1440.png)

The [approval](docs/screenshots/approval-1440.png), [escalation](docs/screenshots/escalation-1440.png), [completed case](docs/screenshots/completed-1440.png), [mobile review](docs/screenshots/review-390.png), [call simulation](docs/screenshots/call-390.png), [supplier globe](docs/screenshots/network-1440.png) and [interactive architecture](docs/screenshots/architecture-1440.png) are actual browser captures.

## Architecture

```mermaid
flowchart LR
  A[Buyer browser] --> B[Next.js overview and workspace]
  B --> C[Same-origin API or Nest host]
  D[Verified inbound gateway] --> C
  C --> E[Typed commands and role checks]
  E --> F[Rules and source validation]
  F -. Private opt-in .-> G[Inference adapter]
  E --> H[(SQLite or PostgreSQL)]
  H --> I[Durable deadlines and outbox]
  I --> J[Worker]
  J <--> K[BullMQ and Redis]
  J --> H
  J --> L[Mailbox simulator or approved transport]
```

The [typed workflow](packages/agent/README.md) stores state, evidence, versions, deadlines and approved payloads together. A single bounded transition can finish and release the process while a buyer considers a proposal. On restart the worker reads pending work from durable storage and rebuilds missing wake-ups. It checks the latest case before dispatch. Concurrent stale commands return a conflict. Ambiguous provider outcomes require reconciliation.

| Area | Implementation |
| --- | --- |
| Web | Next App Router, React, TypeScript, Tailwind utilities and shared CSS, native dialogs, Geist, Lucide, GSAP and Framer Motion |
| Public experience | Three original aerial scenes, animated background, fine-pointer feedback, evidence preview, workflow and architecture explorer, a rotatable 3D globe with projected supplier routes |
| Workspace | Today, order list and detail, CSV mapping, inbox, approvals, supplier contacts, audit and settings. Charts reflect order quantities. The activity panel rotates recent events and refreshes them while visible. |
| Backend | Next route handlers and a standalone Nest entry point share the transaction and access layer. Prisma and PostgreSQL are available for hosted storage. SQLite is the default local store. |
| Jobs | A direct scan supports local execution. Redis and BullMQ schedule wakes in a separate worker when configured. The demo clock advances through explicit actions. |

## Roles and integration boundaries

| Role | Allowed work |
| --- | --- |
| Demo buyer | Sample decisions, clock, reset, scenarios, imports, receipts and switching to read-only audit |
| Buyer | Inspect, accept commitments, correct and link evidence, edit drafts, import and receive according to command policy |
| Approver | Review supplier changes, approve text, reject, approve meetings and close issues with a reason |
| Administrator | Private decisions, settings and replay controls |
| Auditor | Read data and permitted attachments |

The server enforces [command permissions](packages/contracts/validate.ts). Private workspaces use a configured access-token bridge. The [backend guide](docs/backend.md) describes private sign-in, trusted gateway normalization, deployment secrets and provider reconciliation.

| Connection | State in this installation |
| --- | --- |
| CSV, text notes, calendar files | Functional locally. Order mapping, validation, duplicate detection and scoped attachment retrieval were exercised. |
| Supplier email | Simulated in the public demo. A loopback SMTP listener was verified. Mailpit is optional. Live Resend requires a separately provisioned private tenant, allowed addresses and an approved payload. |
| Extraction and drafts | Deterministic English rules by default. A private, opt-in inference adapter accepts evidence-linked proposals. No model was called for these measurements. |
| Voice and video | Disclosed silent call simulation, waveform, transcript review, meeting slots and local calendar export. Twilio support is a separate test-credential probe. Live calls and conferencing are unconfigured. |
| ERP and shipment routes | Simulated version checks, receipts and acknowledgements. The globe shows sample routes to Bengaluru. SAP, Oracle and live freight tracking are unconfigured. |

This implementation tracks one order line per PO. The workspace is a versioned aggregate for small teams. Private retention preferences need an external enforcement and archival process. Federated identity, compliance archiving and high-volume scheduling have not been validated. No third-party communication or external deployment took place.

## Checks and measurements

```sh
pnpm typecheck
pnpm test
pnpm eval
pnpm build
pnpm exec playwright install chromium
pnpm test:browser
```

The browser suite reuses the local server or starts an existing production build. On Windows it can use installed Chrome. Set `APP_URL=http://127.0.0.1:3100` to point to an already running local instance. Set `CAPTURE=1` to refresh the case screenshots. Use `node --import tsx eval/run.ts --write` to regenerate the [full offline report](eval/report.md).

| Check | Observed result |
| --- | --- |
| TypeScript and Next production build | Passed |
| Domain, API, policy and worker checks | 30 passed, 0 skipped |
| Production Chrome | 13 passed. The main case ran at 390, 768, 1280 and 1440 px. Additional tests cover CSV, inbox, meetings, ERP conflicts, voice, audit roles, private entry, stale approval, no reply and the architecture diagram. |
| Deterministic extraction | 65/68 exact, including 9/12 reserved. Baseline 17/68 exact. Field precision 231/231, recall 231/251. False confirmations 0/27. Correct escalation decisions 66/68. |
| Safety exercise | 6/6 unauthorized attempts blocked and 0 duplicate effects across 41 repeated domain actions |
| Infrastructure | Prisma schema and generated client, Nest read/write, worker scan, SQLite and Compose configuration verified. The Docker daemon was offline. PostgreSQL, Redis and Mailpit were not run together. |
| Reinstall | The initial pnpm install succeeded. A second clean install ran out of disk space. After removing temporary caches, the frozen lockfile validated in a clean source copy and the full production suite passed. |

The 68 examples are synthetic. Three reserved messages with unusual phrasing went to manual review. The results measure this rules engine on this dataset and do not establish real-world accuracy or economic impact. The [report](eval/report.md) includes latency and separate field denominators.

## Operate and customise

- Check readiness with `curl http://127.0.0.1:3100/api/ready` and liveness with `curl http://127.0.0.1:3100/api/health`. If a browser cannot connect, check the terminal and port. If pnpm tries to relink an already installed tree on Windows, use `npm run dev`, `npm run typecheck` and `node --import tsx --test tests/*.test.ts`.
- Private seed and worker commands are `pnpm db:seed`, `pnpm api`, `pnpm worker` and `node --import tsx apps/worker/index.ts --once`. A Node 22 experimental SQLite warning is expected. See [local services](docs/backend.md) for Mailpit, Redis, migrations and the guarded smoke test.
- To deploy, follow the [container release checklist](docs/deploy.md). Build the web and worker images, inject isolated PostgreSQL and Redis configuration, migrate once and verify the preview. Keep all live credentials out of a public demo.
- Edit [brand.ts](packages/ui/brand.ts) for the name, metadata, signature, links and shared wordmark paths. The favicon uses the same paths. Change the palette, fonts and timing in [tokens.css](packages/ui/tokens.css). The deep navy and photographic freight views draw on the ocean reference. Lime signals interactive actions. Light workspace surfaces keep dense order evidence readable. The [original image prompts](docs/imagery.md) cover all three scenes.
- The globe’s point cloud derives from [world-atlas](https://github.com/topojson/world-atlas) land geometry. Rebuild it with `node scripts/land.mjs`. See the [route handler](https://nextjs.org/docs/15/app/api-reference/file-conventions/route), [GSAP ScrollTrigger](https://gsap.com/docs/v3/Plugins/ScrollTrigger/) and [Motion](https://motion.dev/docs/react-animate-presence) references for the web runtime.
