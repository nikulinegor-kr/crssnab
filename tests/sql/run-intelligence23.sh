#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
name="crss-23-test-$(date +%s)-$$"; tmp=$(mktemp -d)
trap 'docker stop "$name" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
docker run --pull=never --network none --rm -d --name "$name" -e POSTGRES_PASSWORD=local-test-only postgres:16-alpine >/dev/null
for i in $(seq 1 30); do docker exec "$name" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
sed '/^DO \$\$ BEGIN/,$d' supabase/migrations/20261231110000_crm_logistics_automation.sql >"$tmp/automation.sql"
for file in tests/sql/intelligence22-fixture.sql tests/sql/max-report-delivery-fixture.sql tests/sql/logistics-correction-fixture.sql tests/sql/intelligence23-fixture.sql "$tmp/automation.sql" supabase/migrations/20270101120000_ai_report_max_delivery.sql supabase/migrations/20270102120000_logistics_digest_correction.sql tests/sql/intelligence23-settings.sql supabase/migrations/20270103120000_intelligence_executive.sql tests/sql/intelligence23-assertions.sql; do
 docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 <"$file" >"$tmp/result" 2>&1 || { cat "$tmp/result"; exit 1; }
done
echo 'Intelligence 2.3 SQL checks passed.'
