#!/bin/bash
# Start script for Jubensha Whisper Worker

PROJECT_ROOT="/Users/stanleytam/projects/jubensha-lite"
BACKEND_DIR="$PROJECT_ROOT/backend"
VENV_PYTHON="$BACKEND_DIR/venv/bin/python3"

# Ensure Homebrew bin is in PATH for ffmpeg
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

echo "🚀 Starting Whisper Background Worker..."
cd "$PROJECT_ROOT"

# Use python -u for unbuffered output to log
# Kill existing worker if any
pkill -f whisper_worker.py || true

nohup "$VENV_PYTHON" -u "$BACKEND_DIR/whisper_worker.py" >> "$PROJECT_ROOT/worker.log" 2>&1 &

echo "✅ Worker started in background. Logs: worker.log"
