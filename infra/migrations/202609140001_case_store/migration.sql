CREATE TABLE "Workspace" (
  id TEXT PRIMARY KEY, rev INTEGER NOT NULL, expires DOUBLE PRECISION,
  data JSONB NOT NULL CHECK (jsonb_typeof(data->'state'->'orders')='array' AND jsonb_typeof(data->'jobs')='array')
);
CREATE INDEX "Workspace_expires_idx" ON "Workspace"(expires);
CREATE INDEX "Workspace_orders_idx" ON "Workspace" USING gin ((data->'state'->'orders') jsonb_path_ops);
CREATE INDEX "Workspace_jobs_idx" ON "Workspace" USING gin ((data->'jobs') jsonb_path_ops);
CREATE TABLE "Session" (
  id TEXT PRIMARY KEY, "workspaceId" TEXT NOT NULL REFERENCES "Workspace"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  expires DOUBLE PRECISION NOT NULL, actor JSONB NOT NULL
);
CREATE INDEX "Session_expires_idx" ON "Session"(expires);
CREATE INDEX "Session_workspaceId_idx" ON "Session"("workspaceId");

-- Read-only relational projections over each aggregate, updated in the same commit.
CREATE VIEW case_queue AS
SELECT w.id AS tenant, o->>'id' AS po, o->>'lineId' AS line,
  o->>'supplier' AS supplier, o->>'owner' AS owner, o->>'status' AS step,
  o->>'deadline' AS wake_date, o->>'nextAction' AS next_action, o AS order_data
FROM "Workspace" w CROSS JOIN LATERAL jsonb_array_elements(w.data->'state'->'orders') o;
CREATE VIEW commitment AS
SELECT tenant, po, line, item FROM case_queue CROSS JOIN LATERAL jsonb_array_elements(order_data->'splits') item;
CREATE VIEW receipt AS
SELECT tenant, po, line, item FROM case_queue CROSS JOIN LATERAL jsonb_array_elements(order_data->'receipts') item;
CREATE VIEW approval AS
SELECT tenant, po, item FROM case_queue CROSS JOIN LATERAL jsonb_array_elements(order_data->'approvals') item;
CREATE VIEW thread_message AS
SELECT tenant, po, item FROM case_queue CROSS JOIN LATERAL jsonb_array_elements(order_data->'messages') item;
CREATE VIEW supplier_contact AS
SELECT id AS tenant, item FROM "Workspace" CROSS JOIN LATERAL jsonb_array_elements(data->'state'->'suppliers') item;
CREATE VIEW audit_event AS
SELECT id AS tenant, item FROM "Workspace" CROSS JOIN LATERAL jsonb_array_elements(data->'state'->'events') item;
CREATE VIEW delivery_job AS
SELECT id AS tenant, item FROM "Workspace" CROSS JOIN LATERAL jsonb_array_elements(data->'jobs') item;
