#!/usr/bin/env bash
# Poll GitHub device-flow for authorization, then fast-forward push main.
# The access token exists ONLY inside this process; it is never printed or stored.
set -u
cd /home/z/my-project
STATE=scripts/.device-flow.json
CLIENT_ID=178c6fc778ccc68e1d6a

DEVICE_CODE=$(python3 -c "import json;print(json.load(open('$STATE'))['device_code'])")
INTERVAL=$(python3 -c "import json;print(json.load(open('$STATE')).get('interval',5))")

TOKEN=""
for i in $(seq 1 24); do
  RESP=$(curl -s -X POST -H "Accept: application/json" \
    --data-urlencode "client_id=$CLIENT_ID" \
    --data-urlencode "grant_type=urn:ietf:params:oauth:grant-type:device_code" \
    --data-urlencode "device_code=$DEVICE_CODE" \
    https://github.com/login/oauth/access_token)
  ERR=$(printf '%s' "$RESP" | python3 -c "import json,sys;d=json.load(sys.stdin);print(d.get('error',''))")
  if [ -z "$ERR" ]; then
    TOKEN=$(printf '%s' "$RESP" | python3 -c "import json,sys;print(json.load(sys.stdin).get('access_token',''))")
    echo "AUTHORIZED (poll $i)"
    break
  fi
  case "$ERR" in
    authorization_pending) ;;
    slow_down) INTERVAL=$((INTERVAL+5));;
    expired_token) echo "DEVICE_CODE_EXPIRED"; exit 2;;
    *) echo "FLOW_ERROR:$ERR"; exit 3;;
  esac
  sleep "$INTERVAL"
done

if [ -z "$TOKEN" ]; then
  echo "STILL_PENDING"
  exit 4
fi

B64=$(printf "x-access-token:%s" "$TOKEN" | base64 | tr -d '\n')
echo "---PUSH---"
GIT_TERMINAL_PROMPT=0 git -c http.extraheader="AUTHORIZATION: basic ${B64}" push origin main 2>&1 \
  | sed -E 's/(bearer|basic) [A-Za-z0-9_=-]+/REDACTED/g; s#x-access-token:[^@ ]*@#REDACTED@#g'
PUSH_RC=${PIPESTATUS[0]}
echo "PUSH_EXIT:$PUSH_RC"
echo "---REMOTE-TIP---"
GIT_TERMINAL_PROMPT=0 git ls-remote origin refs/heads/main
if [ "$PUSH_RC" = "0" ]; then
  rm -f "$STATE"
  echo "STATE-CLEANED"
fi
