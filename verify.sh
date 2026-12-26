#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
target="site"
skip_install=false
skip_audit=false

usage() {
  printf '%s\n' "Usage: ./verify.sh [--target site] [--skip-install] [--skip-audit]"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)
      target="${2:-}"
      shift 2
      ;;
    --skip-install)
      skip_install=true
      shift
      ;;
    --skip-audit)
      skip_audit=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      exit 2
      ;;
  esac
done

case "$target" in
  site) ;;
  *) usage >&2; exit 2 ;;
esac

run_and_log() {
  local label="$1"
  local log_file="$2"
  shift 2
  printf '[verify] %s\n' "$label"
  "$@" > >(tee "$log_file") 2>&1
}

verify_site() {
  local report_root="$project_root/reports/site"
  mkdir -p "$report_root"
  cd "$project_root"

  if [[ "$skip_install" == false ]]; then
    npm ci
    python -m pip install -r requirements.txt "pip-audit==2.10.1"
  fi

  run_and_log "run frontend unit tests" "$report_root/frontend-unit-tests.log" npm run test:frontend
  run_and_log "run strict site build" "$report_root/build.log" npm run build
  # 生成物测试依赖本轮构建的 site/，避免在新工作区跳过或误读上一次的页面。
  run_and_log "run site build unit tests" "$report_root/unit-tests.log" npm run test:build

  if [[ "$skip_audit" == false ]]; then
    npm audit --include=dev --audit-level=high --json | tee "$report_root/npm-audit.json"
    # pip-audit 偶尔在报告正常时返回 1。以本次报告为准，重定向确保失败时不会沿用旧报告。
    PYTHONUTF8=1 python -m pip_audit --requirement requirements.txt \
      --format json --progress-spinner off > "$report_root/pip-audit.json" || true
    PYTHONUTF8=1 python scripts/security/check_pip_audit.py "$report_root/pip-audit.json"
  fi
}

verify_site
