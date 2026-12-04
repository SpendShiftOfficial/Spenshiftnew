#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_REF:-}" = "refs/heads/internal-analytics-phase3-ci-2026-12-04"
node -e "if(require('./vercel.json').git.deploymentEnabled['internal-analytics-phase3-ci-2026-12-04']!==false)process.exit(1)"
test "$(git hash-object 'app/api/analytics-v2/route.ts')" = 'd393587245407cc07ff412cd932f3f982efde826'
test "$(git hash-object 'app/audit/page.tsx')" = 'eb9352c467be1de58d3f7e6fbdb3c054d164d863'
test "$(git hash-object 'app/results/page.tsx')" = 'f8b54fffa196168112b59b23ab1c947ca8c79fe3'
test "$(git hash-object 'components/BasicAnalytics.tsx')" = 'ba92a5dd7b7560c88cdfe8b1b4534d13f126fe11'
test "$(git hash-object 'lib/analytics-v2/browser.d.mts')" = 'ff0ee194458c0bbe15b22d7ff07befe3a06fec36'
test "$(git hash-object 'lib/analytics-v2/browser.mjs')" = '5ea678f1ae7e1cb204675ec32430a62092c564ad'
test "$(git hash-object 'lib/analytics-v2/core.d.mts')" = '731f213cc5afe2da2146dd46c75715b703172ba6'
test "$(git hash-object 'lib/analytics-v2/core.mjs')" = '0e14024cd8ad82de97d0963204e18ba7a1f2e237'
test "$(git hash-object 'lib/analytics-v2/dashboard.mjs')" = 'dc08243cecd08f25db36a7d2183caa22651b1bd7'
test "$(git hash-object 'lib/analytics-v2/delivery.mjs')" = 'adf7b18a960552e2c6b32359bb8e8b9ff817c12a'
test "$(git hash-object 'lib/analytics-v2/ingest.mjs')" = '3eca946b5f2e8d32bd2f04fd49522a4faa628dc8'
test "$(git hash-object 'lib/analytics-v2/offer-visibility.d.mts')" = 'bc35c96e4e66a9e112150b6416e027df83f4e9ec'
test "$(git hash-object 'lib/analytics-v2/offer-visibility.mjs')" = '61754515234a5f9dc75cb88d8d6190f42cf95961'
test "$(git hash-object 'scripts/analytics-v2-fixture/browser-server.mjs')" = '6fe38db0ee859298e154a6398381423012d14a99'
test "$(git hash-object 'scripts/analytics-v2-fixture/server.mjs')" = 'f80d9541793da9fd1ff7d92adada096e32070ea8'
test "$(git hash-object 'scripts/analytics-v2-fixture/test-ingest.mjs')" = '1deb56152ea90055984a3bf96ce72f85c2f9815e'
echo 'PASS all 16 reviewed Phase 3 blobs match'
