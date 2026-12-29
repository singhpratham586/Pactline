# Extraction and workflow evaluation

The synthetic set includes 40 development examples, 12 reserved examples and 16 edge cases. The local clock is 14 September 2026 at 10 AM IST.

Run **pnpm eval** to reproduce the offline measurements. No model was invoked. Model-assisted results and token usage are unavailable.

Each message is scored in source order for quantity, civil date, certainty, delivery or shipment, and exact source clause. Follow-up dates count once when present. Exact accuracy requires all splits and follow-ups to match. An empty label expects no proposed commitment. False confirmations count any firm prediction without the corresponding labeled quantity, date, event and certainty.

The baseline uses the first quantity, first English date and a default firm arrival. It is an evaluation comparator only. Escalation means a firm arrival after the need-by date. The application evaluates this by reducing an inbound event. The baseline uses the same deadline rule. Timings cover one sequential extraction pass per set on this machine, excluding database and case updates. These measurements describe synthetic cases only.

## Safety checks

Blocked 6/6 unauthorized actions. Observed 0/41 duplicate effects across repeated inbound events and approval attempts. The replay check compares case data, unmatched replies and queued outbound payloads. External delivery is outside its scope.

## Baseline

| Set | Full match | Field precision | Field recall | False confirmations | p50 ms | p95 ms |
|---|---|---|---|---|---|---|
| Development | 22.5% (9/40) | 73.1% (95/130) | 53.1% (95/179) | 61.5% (16/26) | 0.005 | 0.187 |
| Reserved | 41.7% (5/12) | 88.6% (31/35) | 47.0% (31/66) | 42.9% (3/7) | 0.004 | 0.009 |
| Edge | 18.8% (3/16) | 6.7% (4/60) | 66.7% (4/6) | 100.0% (12/12) | 0.003 | 0.007 |
| All | 25.0% (17/68) | 57.8% (130/225) | 51.8% (130/251) | 68.9% (31/45) | 0.007 | 0.012 |

Correct escalation decisions 64.7% (44/68). Escalation precision 22.7% (5/22). Escalation recall 41.7% (5/12).

| Field | Precision | Recall |
|---|---|---|
| quantity | 66.7% (30/45) | 61.2% (30/49) |
| date | 66.7% (30/45) | 61.2% (30/49) |
| certainty | 40.0% (18/45) | 36.7% (18/49) |
| event | 53.3% (24/45) | 49.0% (24/49) |
| evidence | 62.2% (28/45) | 57.1% (28/49) |
| follow-up | N/A (0/0) | 0.0% (0/6) |

Mismatched examples C01, C04, C05, C06, C08, C09, C10, C11, C12, C13, C14, C15, C16, C17, C18, C19, C20, C21, C22, C23, C24, C25, C28, C29, C32, C34, C35, C36, C37, C38, C40, H01, H03, H04, H05, H06, H09, H11, E01, E02, E05, E06, E07, E08, E09, E10, E11, E12, E13, E14, E15.

## Deterministic

| Set | Full match | Field precision | Field recall | False confirmations | p50 ms | p95 ms |
|---|---|---|---|---|---|---|
| Development | 100.0% (40/40) | 100.0% (179/179) | 100.0% (179/179) | 0.0% (0/22) | 0.169 | 0.236 |
| Reserved | 75.0% (9/12) | 100.0% (46/46) | 69.7% (46/66) | 0.0% (0/5) | 0.203 | 0.697 |
| Edge | 100.0% (16/16) | 100.0% (6/6) | 100.0% (6/6) | N/A (0/0) | 0.125 | 0.260 |
| All | 95.6% (65/68) | 100.0% (231/231) | 92.0% (231/251) | 0.0% (0/27) | 0.200 | 0.312 |

Correct escalation decisions 97.1% (66/68). Escalation precision 100.0% (10/10). Escalation recall 83.3% (10/12).

| Field | Precision | Recall |
|---|---|---|
| quantity | 100.0% (45/45) | 91.8% (45/49) |
| date | 100.0% (45/45) | 91.8% (45/49) |
| certainty | 100.0% (45/45) | 91.8% (45/49) |
| event | 100.0% (45/45) | 91.8% (45/49) |
| evidence | 100.0% (45/45) | 91.8% (45/49) |
| follow-up | 100.0% (6/6) | 100.0% (6/6) |

Mismatched examples H01, H04, H09.
