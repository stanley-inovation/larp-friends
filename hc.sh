#!/bin/bash
# Jubensha Lite Update & Health Check

echo "🚀 Starting Update and Health Check..."

# Check if we are in the right directory
if [ ! -d "backend" ] || [ ! -d "frontend" ]; then
    echo "❌ Error: Please run this script from the project root."
    exit 1
fi

# Ensure virtual environment is used
if [ -f "backend/venv/bin/activate" ]; then
    source backend/venv/bin/activate
else
    echo "❌ Error: backend/venv not found. Please set up the environment first."
    exit 1
fi

# Optional: You could add script re-import logic here if needed
# echo "📦 Refreshing scripts..."
# (cd play-script/illness && zip -r ../illness.zip . > /dev/null)
# (cd play-script/night && zip -r ../night.zip . > /dev/null)

echo "🔍 Running Playwright Health Check..."
python scripts/health_check.py

if [ $? -eq 0 ]; then
    echo "✨ All systems nominal."
else
    echo "❌ Health check failed. Check debug screenshots if available."
    exit 1
fi
