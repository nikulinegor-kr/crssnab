# Project Architecture Rules

- Keep request numbers internal. Use the request title in visible UI, notifications, generated documents, labels, and user-facing reports and exports. Preserve technical IDs and independently issued document numbers.

- Keep the default organization entry route in mobileNavigation; apply it only at organization selection so explicit request and warehouse QR links retain their destinations and existing route permissions remain enforced.
- Keep the simplified navigation in sidebarMenu.ts; retired screens use permission-aware legacyRoutes.ts redirects, one Auth component handles all sign-in entries with safe internal next=/requests fallback, and personal menu preferences are sanitized across structure versions.
- Do not mount global quick-add controls on mobile; guard FloatingAiChat itself so alternate layouts cannot reintroduce the floating chat.

- Keep request staleness logic in `src/lib/requestStaleness.ts` so counters, filters, and row indicators cannot diverge.
- Keep dashboard operational queues in dedicated widgets fed by the unfiltered request list so period controls do not alter actionable totals.
- Keep executive-panel queries organization-scoped and independent in `useExecutivePanel`, with exact head-only counts and paginated aggregate rows; reuse the planner task dialog for drill-down to avoid inconsistent editing behavior.
- Keep the shared closed-request status list in `requestStaleness.ts`; executive aggregates use it without changing existing staleness predicates.
- Keep planner status normalization and labels in a pure shared module, re-exported by usePlannerTasks, so compatibility mappings can be tested without browser dependencies.
- Enforce planner transitions and activity reasons in database triggers; preserve notification logic and use the existing user-first organization access function signatures.
- Keep /tasks server-filtered and paginated over planner_tasks with pure taskHub tab/action logic; reuse PlannerTaskDialog and enforce collaborator visibility through RLS rather than client-side filtering.
- Keep executive drill-down links in executivePanel.ts and delivery/open predicates in requestStaleness.ts; URL drill-down filters are temporary and restore saved user filters to keep counts and lists identical.

- Keep home-screen installability manifest-only; the existing notification worker remains messaging-only without app-shell caching so previews and fresh releases are not trapped in offline caches.

- Scope personal-cabinet queries explicitly to auth user and reuse PlannerTaskDialog, TaskStatusActions and ProfilePage so personal views never fork task or profile editing.
- Verify push-hook headers through a service-role-only boolean RPC against private DB config; rotate the DB value without returning it, avoiding shared secret literals and environment synchronization.
- Keep notification links normalized in a pure client helper and the messaging worker, and suppress local browser notifications when a real Web Push subscription exists to avoid duplicate delivery.
- Queue request deletion/transfer MAX snapshots transactionally in a request trigger using auth.uid() and profile account details, so cascades retain attribution and failed operations never send notifications.
- Share the public VAPID key from the edge shared config through Vite's VITE_VAPID_PUBLIC_KEY define so browser subscriptions and server signing use the same key; private credentials remain secret-store-only.
- Use the pure pluralRu helper for Russian count labels so executive summaries and object rows share the same declension rules.
- Keep direct model calls and provider/model selection (OpenAI key first, Anthropic fallback) in functions/_shared/claude.ts with callers using the Anthropic message shape, so a provider switch is one file; request-assistant tools use only the authenticated user's RLS client and return proposals without business-data writes.
- Store request-assistant history in existing AI conversations titled by request number; task proposals use the existing planner mutation only after user confirmation and the shared dialog for edits.
- Keep trust-letter templates and completed files in separate private buckets; browser rendering uses shared pure grouping/validation, and a permission-checked transactional RPC alone finalizes numbers, attachments and activities to prevent partial journals.
- Parse attached invoices through the authenticated Claude assistant and its user-token storage client; persist extraction caches and verified supplier directors separately from read-only chat tools.
- Expose request receiving and stock moves/issues through receive_warehouse_request and simple_warehouse_operation; both atomically reuse post_warehouse_document internally, keeping draft documents hidden and stock read-only to clients. Receipt is open to any active org member who can view the request; moves/issues and warehouse management stay behind user_can_use_qr_warehouse.
- Route partial receipts, issue confirmation/usage/returns/reversals, warehouse archiving and inventory only through their locked security-definer RPCs layered on post_warehouse_document and the existing ledger, so stock is debited once, history is never rewritten and stale inventory snapshots cannot post.
- Keep receipt UI only in RequestReceiptButton in the side panel; use shared LabelExporter and local canvas PNG generation for receipt and TMC reprinting so permanent IDs and export behavior never diverge.
- Keep label geometry in the pure labelLayout module (fixed 50x80 mm portrait, measured by real canvas metrics in labelPng, PNG tagged with pHYs) and semantic grouping in labelText, so previews, PNG exports, reprints and boundary tests share one layout; label dialogs export PNG/share only, never browser print.
- Simple receipt units are a fixed canonical list in receiptDraft, enforced again in receive/manual receipt RPCs; new simple receipts are always single quantity positions while historical units/kinds stay untouched.
- Read label people from the source request and original posted receipt (manual receipts use their creator), never the current printing user, so reprints preserve the actual receiver.
- Route every user-facing "save this image/file" action through src/lib/saveImage.ts so touch devices get the system share sheet (Save to Photos) and desktops get a real file download, instead of per-screen download code that silently fails on iPhone.
- Store fallback receipts against the source request without inventing request_items; lock requests and record confirmed lines atomically so concurrent retries cannot change quantities or duplicate stock.
- Open receipt UI only after a successful delivered-status save; synchronize the selected request with refreshed request data so the side panel never keeps a stale status.
- Serve the warehouse directory and warehouse-scoped TMC balances at /warehouse and its /warehouse/qr alias; retain /warehouse/legacy separately and never combine its legacy movements with warehouse_balances to avoid double counting.
- Store optional warehouse contact details in the existing description field with a versioned encoding, preserving legacy free text; use the explicit warehouses_object_id_fkey for object embeds to avoid ambiguous reverse relationships.
- Derive request QR links from the existing immutable primary UUID, using RequestQrButton and LabelExporter; keep request links distinct from permanent individual TMC QR tokens so no backfill or duplicate identifiers are needed.
- Dispatch request QR entries through RequestQrWorkflow using a fresh organization-scoped row; confirm shipment and actual delivery through the locked confirm_request_qr_logistics RPC, preserving existing logistics fields, permissions and stock-free status transitions.
- Show object issues only from posted warehouse_issues via the pure objectIssues helper in one shared ObjectIssuesView (warehouse tab and object card), grouping by stable unit id and never merging units.
- Reuse the warehouse form for create/edit; guard deletion on the server by inspecting incoming foreign keys so cascade and set-null cannot erase inventory history or request links.
- Registry service column widths are fixed in useTableColumnWidths; description/comments keep user-resizable preferred proportions (header drag + «Колонки» sliders, synced via localStorage), while calculateRequestTableLayout assigns all spare container width to those visible columns or a row filler and preserves inner horizontal scrolling when space is insufficient.
- Keep mobile request/shipment list grouping, arrival-date fallback and mobile hide-delivered rule in the pure mobileRequestList module; mobile views reuse RequestSidePanel and the existing editor instead of forking card logic.
- Gate scheduled/internal edge functions with isSchedulerCall (service key or x-cron-hook verified in the DB) and pass that header from every cron job, so public function URLs cannot trigger cross-organization jobs.
- max-webhook processes only requests carrying the subscription secret (X-Max-Bot-Api-Secret); re-subscribe through its scheduler-only resubscribe action after rotating MAX_WEBHOOK_SECRET.
- Fetch user-supplied sites only through _shared/publicUrl.ts, and pass client chat history to models via _shared/chatHistory.ts as reference text, never as model/system turns.
- Keep material purchase linking in the atomic create_material_purchase RPC with explicit active-organization and request-creation checks before privileged writes; direct link writes remain trigger-blocked so forged links cannot bypass purchase validation.
- Gate org-wide request reads through user_can_read_org_requests (owner/admin, or editor with a granted requests/analytics section and enabled parent); user_can_view_request and the requests SELECT policy share it so menu permissions are enforced server-side.
- import-sheets-data reads only spreadsheets listed in organization_import_sheets (server-written, admin-readable), because the shared Google account can open any sheet shared with it.
