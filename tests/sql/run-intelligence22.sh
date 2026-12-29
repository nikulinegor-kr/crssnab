#!/usr/bin/env bash
# Disposable local PostgreSQL only; requires the postgres:16-alpine image.
set -euo pipefail
cd "$(dirname "$0")/../.."
name="crss22-fixture-$(date +%s)-$$"
tmp=$(mktemp -d)
trap 'docker stop "$name" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
docker run --pull=never --network none --rm -d --name "$name" -e POSTGRES_PASSWORD=local-test-only postgres:16-alpine >/dev/null
for i in $(seq 1 30); do docker exec "$name" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
python3 - <<'PY' >"$tmp/base.sql"
from pathlib import Path
s=Path('supabase/migrations/20261229090000_crss_intelligence_gateway.sql').read_text()
print(s[:s.index('CREATE FUNCTION public.append_intelligence_instruction')])
s=Path('supabase/migrations/20261230090000_procurement_agent_jobs.sql').read_text()
print(s[s.index('ALTER TABLE public.ai_intelligence_usage ADD COLUMN tool_fee_micro_usd'):s.index('-- Audio is charged')])
print(s[s.index('CREATE FUNCTION public.reserve_intelligence_audio('):])
PY
sed '/^DO \$\$ BEGIN/,$d' supabase/migrations/20261231110000_crm_logistics_automation.sql >"$tmp/automation.sql"
for file in tests/sql/intelligence22-fixture.sql "$tmp/base.sql" supabase/migrations/20261231100000_intelligence_hybrid.sql "$tmp/automation.sql" tests/sql/intelligence22-assertions.sql; do
  docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 <"$file" >"$tmp/result" 2>&1 || { cat "$tmp/result"; exit 1; }
done
echo 'Intelligence 2.2 SQL fixture passed (pg_cron/pg_net scheduling excluded).'
