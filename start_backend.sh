#!/bin/bash
source backend/venv/bin/activate
uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8010 \
    --app-dir backend \
    --ssl-keyfile /Users/stanleytam/clawd/certs/apps.stanley-ai.com.key \
    --ssl-certfile /Users/stanleytam/clawd/certs/apps.stanley-ai.com.crt \
    --log-level debug \
    > backend_final.log 2>&1
