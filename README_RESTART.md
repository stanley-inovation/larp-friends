# 🎭 Jubensha Lite - Restart Guide

If the game stops working or ports are busy, follow these steps to restart the services.

## 1. Stop Everything
First, kill any running processes on ports 8000 and 8001.

```bash
# Find Process IDs (PIDs)
lsof -i :8000
lsof -i :8001

# Kill them (Replace <PID> with the number)
kill -9 <PID>
```

*Or use the nuclear option (kills all python/node servers):*
```bash
pkill -f uvicorn
pkill -f vite
```

## 2. Start the Backend (API)
The backend runs on Port **8000**.

```bash
# Go to project root (adjust path if needed)
cd /Users/stanleytam/clawd

# Activate Virtual Env & Run
projects/jubensha-lite/backend/venv/bin/uvicorn app.main:app \
  --host 0.0.0.0 \
  --port 8000 \
  --app-dir projects/jubensha-lite/backend
```

**Check:** Open `http://localhost:8000/api/scripts` in your browser. You should see a JSON list.

## 3. Start the Frontend (Web App)
The frontend runs on Port **8001**.

```bash
# Go to frontend folder
cd /Users/stanleytam/clawd/projects/jubensha-lite/frontend

# Run Vite
npm run dev
```

**Check:** Open `http://192.168.1.21:8001` (or whatever IP it shows) on your phone or browser.

## 4. Troubleshooting

**"Port already in use"**
- Run Step 1 again to kill the old process.

**"Images not loading"**
- Ensure the backend is running (Step 2).
- Check if `projects/jubensha-lite/upload` exists and contains `.jpg` files.

**"Loading scripts..." hangs**
- Ensure backend is running.
- Ensure your phone is on the same Wi-Fi as your Mac.
