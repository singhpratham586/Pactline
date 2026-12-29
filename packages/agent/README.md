# Supplier commitments and evidence

A supplier can give a firm answer for part of a purchase order and hedge on the balance. The buyer needs to see both clauses, keep the original order terms and approve the next action. A receipt remains a separate warehouse fact.

## PO-10482

Alder Works owes 500 machined housings. The original due date is 11 September 2026. Assembly needs all 500 by 17 September. The demo starts on 14 September at 10 AM in India.

> We’ll deliver 300 housings on 16 September. The remaining 200 may arrive on 21 September. I’ll confirm tomorrow.

The first delivery is a supplier commitment awaiting buyer acceptance. The second is tentative. The last sentence promises an update on 15 September. It adds no delivery quantity.

| Decision | Open orders and evidence | Promised by 17 Sep | At risk | Received |
|---|---|---:|---:|---:|
| Review the source | 300 firm and 200 tentative, both proposed | 0 | 500 | 0 |
| Accept 300 | Buyer accepts 16 September | 300 | 200 | 0 |
| Approve clarification | One exact message and verified recipient | 300 | 200 | 0 |
| Simulate late confirmation | New evidence for 200 on 21 September and escalation to planning | 300 | 200 | 0 |
| Receive 300 | Earliest accepted delivery consumed | 0 | 200 | 300 |
| Receive 200 | Complete and close the case | 0 | 0 | 500 |

The calculation in [quantities.ts](../domain/quantities.ts) subtracts receipts and authorized cancellations from the original quantity, then subtracts the unreceived balance of accepted arrivals due by the need-by date. A shipping event, a tentative split and a late delivery each contribute zero to on-time coverage. The result never falls below zero. A buyer can close a case with a reason without adding a receipt. Each demo order models one purchase order line.

## Workflow boundaries

[Contracts](../contracts/index.ts) describe the state and permitted commands. The [strict command parser](../contracts/validate.ts) rejects unknown fields, invalid dates, fractional unit counts, invalid versions and oversized messages. The API separately checks the caller, tenant and current workspace version. [The reducer](../domain/reduce.ts) creates a new snapshot for the API to commit atomically.

| Operation | Implementation | Decision boundary |
|---|---|---|
| Inspect order and supplier | `contactFor`, `summarize`, `priority` | Read from the current workspace only |
| Match and extract | `ingest`, `receive`, `extract`, `validateProposal` | Verify sender, thread, order and exact excerpts |
| Change a proposal | `correct`, `accept` | A buyer reviews the evidence. Corrections cannot promote tentative wording |
| Ask for clarification | `draftFollowUp`, `scheduleReview`, `approveDraft` | A new approval binds the reviewed version, content and recipient |
| Check a deadline | `advanceTo`, `escalate` | A due timer can request human review or escalation. It has no authority to send |
| Record a receipt | `receipt` | An authorized user supplies the quantity. A supplier message cannot update it |
| Dispatch mail | [Worker outbox](../../apps/worker/outbox.ts) | Recheck version, consent, approved payload and provider mode before claiming a job |

A typed workflow keeps decisions reproducible. Each request follows a bounded branch and exits once it needs a buyer, a reply or a deadline. The [worker scheduler](../../apps/worker/scheduler.ts) reconstructs wakes from the durable snapshot. Advancing the demo clock is an explicit command. Production timers use the buyer calendar in Asia/Kolkata. Date-only supplier promises use the supplier calendar. Message and audit instants use UTC.

The default follow-up limit is two. To test it, accept 300, approve the clarification and simulate no response. Advance one day, approve the new reminder, then advance another day. The case escalates with an owner and a deadline. The buyer controls both messages.

## Extraction limits

The [offline extractor](index.ts) recognizes a narrow English vocabulary for each-unit quantities, arrival and shipment, calendar dates and certainty. It expects a single quantity and event per clause, permits up to ten splits in a 4,000-character message and rejects unsupported units, ambiguous quantities, conflicting references, quoted history and suspicious instructions. It uses the year of the message for dates without a year. A past or invalid date needs manual verification. Source clauses are preserved verbatim.

The [optional provider](../adapters/model.ts) receives only the current order ID, timestamp, timezone, open balance and supplier message. It can suggest structured data and a short draft. The local validator checks its output against source text, certainty, quantities, dates and events. A discrepancy, malformed response, timeout or quota limit sends the case to manual review. The provider cannot choose an address, approve mail, write a receipt or schedule a task.

The rules are conservative. A compound commitment in one sentence, an unusual date phrase and a spelled-out number led to three misses in the [measured synthetic evaluation](../../eval/report.md). Unresolved cases need a buyer. The evaluation does not establish accuracy on real supplier email.

## Reproduce the checks

From the repository root with dependencies installed, run the following commands.

```sh
node --import tsx --test tests/domain.test.ts
node --import tsx eval/run.ts
node --import tsx eval/run.ts --write
```

The last command refreshes the measured offline report. Only use `node --import tsx eval/run.ts --model --write` after configuring the server environment and approving the cost of up to 68 provider requests. It sends synthetic examples to the configured model endpoint and writes a separate model report. No model credentials are required for the default evaluation.

