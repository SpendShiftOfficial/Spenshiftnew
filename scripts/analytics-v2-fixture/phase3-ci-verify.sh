#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_REF:-}" = "refs/heads/internal-analytics-phase3-ci-2026-12-04"
node -e "if(require('./vercel.json').git.deploymentEnabled['internal-analytics-phase3-ci-2026-12-04']!==false)process.exit(1)"
test "$(git hash-object 'app/api/analytics-v2/route.ts')" = 'd393587245407cc07ff412cd932f3f982efde826'
test "$(git hash-object 'app/audit/page.tsx')" = '77e4c04f9722bfa3c1e7bbb19cde8f6253accaef'
test "$(git hash-object 'app/results/page.tsx')" = '6a338fc399df5ec0a1ee3f2e663bcbc6ea4449ce'
test "$(git hash-object 'components/BasicAnalytics.tsx')" = '140b5e838dca8255fe1b029e044783bb704d68c3'
test "$(git hash-object 'lib/analytics-v2/browser.d.mts')" = 'ff07bc95951cd51f155237a8cb35e0de9e771b29'
test "$(git hash-object 'lib/analytics-v2/browser.mjs')" = '0ae6979cd9ba1e7be60a4ea1f427b7413530b432'
test "$(git hash-object 'lib/analytics-v2/core.d.mts')" = '731f213cc5afe2da2146dd46c75715b703172ba6'
test "$(git hash-object 'lib/analytics-v2/core.mjs')" = '0e14024cd8ad82de97d0963204e18ba7a1f2e237'
test "$(git hash-object 'lib/analytics-v2/dashboard.mjs')" = 'dc08243cecd08f25db36a7d2183caa22651b1bd7'
test "$(git hash-object 'lib/analytics-v2/delivery.mjs')" = '4f7e882a27c4f49ef0c8fd33ed5bbd65a0bf3d5c'
test "$(git hash-object 'lib/analytics-v2/ingest.mjs')" = '3eca946b5f2e8d32bd2f04fd49522a4faa628dc8'
test "$(git hash-object 'lib/analytics-v2/offer-visibility.d.mts')" = 'bc35c96e4e66a9e112150b6416e027df83f4e9ec'
test "$(git hash-object 'lib/analytics-v2/offer-visibility.mjs')" = '61754515234a5f9dc75cb88d8d6190f42cf95961'
test "$(git hash-object 'scripts/analytics-v2-fixture/browser-server.mjs')" = '6fe38db0ee859298e154a6398381423012d14a99'
test "$(git hash-object 'scripts/analytics-v2-fixture/server.mjs')" = 'f80d9541793da9fd1ff7d92adada096e32070ea8'
test "$(git hash-object 'scripts/analytics-v2-fixture/test-ingest.mjs')" = '1deb56152ea90055984a3bf96ce72f85c2f9815e'
test "$(git hash-object 'components/SavingsOffer.tsx')" = '17aba77a16add2ed1efa972d46a528d9bf281420'
test "$(git hash-object 'scripts/analytics-v2-fixture/phase3-ci-smoke.mjs')" = '963ca6e5cdeea2982d4aaec273d56a09fe875f8c'
test "$(git hash-object 'scripts/analytics-v2-fixture/test-app.py')" = 'c268cb9153c9e2b962b28eb5db8a8726b393d950'
echo 'PASS reviewed candidate and navigation-regression blobs match'
