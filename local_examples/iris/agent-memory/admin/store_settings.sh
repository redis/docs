# EXAMPLE: iris_agent_memory_store_settings
# STEP_START store-settings
set -euo pipefail
STORE_API="${AGENT_MEMORY_CONTROL_PLANE_URL%/}/iris/v1/agent-memory/stores/$STORE_ID"
AUTH="Authorization: Bearer $AGENT_MEMORY_SERVICE_TOKEN"

curl --fail-with-body --silent --show-error -X PATCH "$STORE_API" \
  -H "$AUTH" -H 'Content-Type: application/json' \
  --data '{"ownership":{"mode":"INHERIT"},"extractionEnabled":true,"builtinExtractionEnabled":false}' |
  jq '{ownership, extractionEnabled, builtinExtractionEnabled}'
# STEP_END
