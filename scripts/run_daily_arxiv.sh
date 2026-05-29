#!/usr/bin/env bash
# run_daily_arxiv.sh — cron entrypoint for OmegaWiki daily arXiv collection.
#
# Phases:
#   1) prepare       — fetch arXiv feed + build recommendation context
#   2) recommend-llm — optional LLM judgement (skipped if LLM_API_KEY absent)
#   3) finalize      — build digest.md / digest.json (works without llm-decisions)
#
# Output: timestamped copy of digest.md / digest.json under raw/discovered/.
# Logs:   appended to runtime/logs/daily_arxiv.log by cron redirection.
#
# Safe to run by hand:
#   /opt/omegawiki/scripts/run_daily_arxiv.sh
#
set -uo pipefail

ROOT="/opt/omegawiki"
PY="${ROOT}/.venv/bin/python"
RUN_DIR="${ROOT}/.daily-arxiv/run"
DISCOVERED_DIR="${ROOT}/raw/discovered"
TS="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
DATE_TAG="$(date -u +%Y-%m-%d)"

cd "${ROOT}"

# Load project .env (do NOT fail if some keys empty — script tolerates that).
if [[ -f "${ROOT}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  . "${ROOT}/.env"
  set +a
fi

mkdir -p "${RUN_DIR}" "${DISCOVERED_DIR}" "${ROOT}/runtime/logs"

echo "=== daily-arxiv run @ ${TS} ==="

# 1. prepare (with external enrichment if keys are non-empty, else fall back to --no-external).
EXTERNAL_FLAGS=()
if [[ -z "${SEMANTIC_SCHOLAR_API_KEY:-}" || -z "${DEEPXIV_TOKEN:-}" ]]; then
  echo "WARN: SEMANTIC_SCHOLAR_API_KEY or DEEPXIV_TOKEN empty; running prepare with --no-external"
  EXTERNAL_FLAGS+=("--no-external")
fi

"${PY}" tools/daily_arxiv.py prepare \
  --wiki-root wiki \
  --out "${RUN_DIR}/recommendation-context.json" \
  --out-feed "${RUN_DIR}/feed.json" \
  "${EXTERNAL_FLAGS[@]}"
PREPARE_RC=$?
if [[ ${PREPARE_RC} -ne 0 ]]; then
  echo "ERROR: prepare exited with ${PREPARE_RC} — aborting"
  exit ${PREPARE_RC}
fi

# 2. recommend-llm — optional. Failure tolerated; finalize handles missing decisions.
DECISIONS_ARG=()
if [[ -n "${LLM_API_KEY:-}" && -n "${LLM_BASE_URL:-}" && -n "${LLM_MODEL:-}" ]]; then
  if "${PY}" tools/daily_arxiv.py recommend-llm \
       --context "${RUN_DIR}/recommendation-context.json" \
       --out "${RUN_DIR}/llm-decisions.json"; then
    DECISIONS_ARG+=("--decisions" "${RUN_DIR}/llm-decisions.json")
  else
    echo "WARN: recommend-llm failed; falling back to deterministic digest"
  fi
else
  echo "WARN: LLM_API_KEY/LLM_BASE_URL/LLM_MODEL missing; skipping recommend-llm (deterministic fallback)"
fi

# 3. finalize — must succeed for the run to be useful.
"${PY}" tools/daily_arxiv.py finalize \
  --context "${RUN_DIR}/recommendation-context.json" \
  "${DECISIONS_ARG[@]}" \
  --out-md "${RUN_DIR}/digest.md" \
  --out-json "${RUN_DIR}/digest.json"
FINALIZE_RC=$?
if [[ ${FINALIZE_RC} -ne 0 ]]; then
  echo "ERROR: finalize exited with ${FINALIZE_RC}"
  exit ${FINALIZE_RC}
fi

# Archive digest into raw/discovered/ with date tag (don't clobber if same day rerun).
cp "${RUN_DIR}/digest.md"   "${DISCOVERED_DIR}/arxiv-${DATE_TAG}.md"
cp "${RUN_DIR}/digest.json" "${DISCOVERED_DIR}/arxiv-${DATE_TAG}.json"

echo "OK: digest written -> ${DISCOVERED_DIR}/arxiv-${DATE_TAG}.md"
echo "=== daily-arxiv done @ $(date -u +%Y-%m-%dT%H-%M-%SZ) ==="
