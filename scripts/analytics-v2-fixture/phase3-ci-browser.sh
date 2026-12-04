#!/usr/bin/env bash
set -euo pipefail
test "$CI" = true
test "$VERCEL_ENV" = preview
test "$SUPABASE_SERVICE_ROLE_KEY" = ci-placeholder-not-a-real-key
test "$STRIPE_SECRET_KEY" = sk_test_ci_placeholder
test "$SPENDSHIFT_ALLOW_PREVIEW_PAYMENTS" = false
test -z "${VERCEL:-}"
test "$(ip -o link show | wc -l)" -eq 1
test -z "$(ip route show)"
echo 'PASS loopback-only test network'
case "$SS_ENGINE" in chromium|webkit) ;; *) exit 1;; esac
case "$SS_SUITE" in analytics|product) ;; *) exit 1;; esac
# Change only the test browser engine in this disposable checkout.
python3 - <<'PY'
from pathlib import Path
for name in ['test-browser.py','test-app.py','test-first-party-browser.py']:
 p=Path('scripts/analytics-v2-fixture')/name
 s=p.read_text()
 if name=='test-browser.py':
  old="p.chromium.launch(executable_path=os.environ.get('SPENDSHIFT_CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox'])"
 else:
  old='p.chromium.launch(headless=True)'
 assert s.count(old)==1,name
 p.write_text(s.replace(old,"getattr(p,os.environ['SS_ENGINE']).launch(headless=True)"))
p=Path('scripts/check-phase1-browser.mjs')
s=p.read_text()
old="const {chromium}=createRequire(process.env.PLAYWRIGHT_INSTALL_PATH||process.cwd()+'/package.json')('playwright');"
assert s.count(old)==1
s=s.replace(old,"const chromium=createRequire(process.env.PLAYWRIGHT_INSTALL_PATH||process.cwd()+'/package.json')('playwright')[process.env.SS_ENGINE];")
# WebKit Playwright does not implement intercepted 302 fulfill. Use a synthetic
# HTML navigation at the exact mocked report URL, retaining all assertions.
import os
if os.environ['SS_ENGINE']=='webkit':
 old="status:302,headers:{location:base+'/plan-preview'}"
 new="""status:200,contentType:'text/html',body:'<!doctype html><meta http-equiv="refresh" content="0;url='+base+'/plan-preview">'"""
 assert s.count(old)==2
 s=s.replace(old,new)
p.write_text(s)
PY
echo "Testing real $SS_ENGINE engine / $SS_SUITE"
if [ "$SS_SUITE" = product ]; then
 test "$NEXT_PUBLIC_SITE_URL" = http://127.0.0.1:3000
 node scripts/check-phase1.mjs
 node scripts/test-analytics-endpoints.mjs
 PLAYWRIGHT_INSTALL_PATH=/tmp/ss-node-pw/package.json node scripts/check-phase1-browser.mjs
else
 test "$NEXT_PUBLIC_SITE_URL" = http://127.0.0.1:3162
 export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=synthetic_only PGDATABASE=analytics_v2_test
 pg_bin="$(find /usr/lib/postgresql -type f -name initdb | sort -V | tail -n 1 | xargs dirname)"
 test -x "$pg_bin/initdb"
 export PATH="$pg_bin:$PATH"
 scratch="$(mktemp -d)"
 trap 'pg_ctl -D "$scratch/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$scratch"' EXIT
 printf '%s\n' "$PGPASSWORD" > "$scratch/pw"
 initdb -D "$scratch/db" -U postgres --auth-local=trust --auth-host=scram-sha-256 --pwfile="$scratch/pw" >/dev/null
 rm "$scratch/pw"
 mkdir "$scratch/socket"
 if ! pg_ctl -D "$scratch/db" -o "-h 127.0.0.1 -p 5432 -k $scratch/socket" -l "$scratch/postgres.log" -w start; then
  cat "$scratch/postgres.log"
  exit 1
 fi
 createdb analytics_v2_test
 psql -X -v ON_ERROR_STOP=1 -f scripts/analytics-v2-fixture/test-db.sql
 psql -X -v ON_ERROR_STOP=1 -c 'TRUNCATE public.spendshift_metrics_v2_daily;'
 psql -X -v ON_ERROR_STOP=1 -f scripts/analytics-v2-fixture/seed-operations.sql
 /tmp/ss-pw/bin/python scripts/analytics-v2-fixture/test-browser.py
 /tmp/ss-pw/bin/python scripts/analytics-v2-fixture/test-app.py
 /tmp/ss-pw/bin/python scripts/analytics-v2-fixture/test-first-party-browser.py
fi
