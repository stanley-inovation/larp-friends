from fastapi import FastAPI, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles # Import StaticFiles
from pydantic import BaseModel
from typing import List, Optional, Dict
from contextlib import contextmanager
import sqlite3
import json
import os
import time
from uuid import uuid4
from .import_utils import process_zip_import # Import the utility

app = FastAPI()

# Note: Whisper logic has been moved to whisper_worker.py to prevent blocking the main process.

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Determine paths relative to this file (backend/app/main.py)
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) # backend
PROJECT_ROOT = os.path.dirname(BASE_DIR) # jubensha-lite

DB_PATH = os.path.join(BASE_DIR, "jubensha.db")
# Use absolute path to shared upload
UPLOAD_DIR = os.path.join(PROJECT_ROOT, "upload")
TEMP_DIR = os.path.join(PROJECT_ROOT, "temp_uploads") # Temp dir for zips
os.makedirs(TEMP_DIR, exist_ok=True)

os.makedirs(UPLOAD_DIR, exist_ok=True)

# Mount Uploads
app.mount("/upload", StaticFiles(directory=UPLOAD_DIR), name="upload")

# --- v2 Frontend Hosting ---
V2_STATIC_DIR = os.path.join(BASE_DIR, "static/v2")
if os.path.exists(V2_STATIC_DIR):
    app.mount("/v2", StaticFiles(directory=V2_STATIC_DIR, html=True), name="v2")

@app.get("/")
def read_root():
    return {"status": "ok", "message": "Jubensha Lite API is running"}

@app.get("/health")
def health_check():
    return {"status": "ok", "submodules": {"db": "up", "whisper": "up"}}

# --- Database Migration & Init ---
def init_db():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    
    # ... existing tables ...
    c.execute('''CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        script_id TEXT,
        phase TEXT DEFAULT 'LOBBY',
        current_stage INTEGER DEFAULT 0,
        created_at REAL,
        timer_end REAL,
        timer_paused_at REAL
    )''')
    
    c.execute('''CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        room_code TEXT,
        name TEXT,
        character_id TEXT,
        ap INTEGER DEFAULT 3,
        is_host BOOLEAN DEFAULT 0
    )''')
    
    c.execute('''CREATE TABLE IF NOT EXISTS room_clues (
        room_code TEXT,
        clue_id TEXT,
        owner_id TEXT,
        is_public BOOLEAN DEFAULT 0,
        PRIMARY KEY (room_code, clue_id)
    )''')
    
    c.execute('''CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        room_code TEXT,
        sender_id TEXT,
        content TEXT,
        type TEXT DEFAULT 'text',
        audio_path TEXT,
        transcription TEXT,
        timestamp REAL,
        team_id TEXT
    )''')

    c.execute('''CREATE TABLE IF NOT EXISTS teams (
        id TEXT PRIMARY KEY,
        room_code TEXT,
        name TEXT,
        created_by TEXT
    )''')

    c.execute('''CREATE TABLE IF NOT EXISTS team_members (
        team_id TEXT,
        player_id TEXT,
        PRIMARY KEY (team_id, player_id)
    )''')

    c.execute('''CREATE TABLE IF NOT EXISTS scripts (
        id TEXT PRIMARY KEY,
        title TEXT,
        intro TEXT,
        flow TEXT
    )''')

    c.execute('''CREATE TABLE IF NOT EXISTS script_characters (
        id TEXT PRIMARY KEY,
        script_id TEXT,
        name TEXT,
        desc TEXT,
        avatar TEXT
    )''')

    c.execute('''CREATE TABLE IF NOT EXISTS script_clues (
        id TEXT PRIMARY KEY,
        script_id TEXT,
        name TEXT,
        content TEXT,
        location TEXT
    )''')

    c.execute('''CREATE TABLE IF NOT EXISTS script_pages (
        id TEXT PRIMARY KEY,
        script_id TEXT,
        character_id TEXT,
        title TEXT,
        content TEXT,
        sort_order INTEGER DEFAULT 0
    )''')

    c.execute('''CREATE TABLE IF NOT EXISTS votes (
        room_code TEXT,
        voter_id TEXT,
        target_id TEXT,
        PRIMARY KEY (room_code, voter_id)
    )''')

    # Migration: Add team_id to messages if it doesn't exist
    try:
        c.execute("ALTER TABLE messages ADD COLUMN team_id TEXT")
    except sqlite3.OperationalError:
        pass # Already exists

    try:
        c.execute("ALTER TABLE messages ADD COLUMN transcription TEXT")
    except sqlite3.OperationalError:
        pass

    try:
        c.execute("ALTER TABLE rooms ADD COLUMN timer_end REAL")
        c.execute("ALTER TABLE rooms ADD COLUMN timer_paused_at REAL")
    except sqlite3.OperationalError:
        pass

    try:
        c.execute("ALTER TABLE scripts ADD COLUMN flow TEXT")
    except sqlite3.OperationalError:
        pass

    try:
        c.execute("ALTER TABLE rooms ADD COLUMN current_stage INTEGER DEFAULT 0")
    except sqlite3.OperationalError:
        pass

    conn.commit()
    conn.close()

init_db()

# --- Helper ---
@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()

# --- Models ---
class NextStage(BaseModel):
    room_code: str
    player_id: str

class AdminScript(BaseModel):
    title: str
    intro: str

class AdminChar(BaseModel):
    script_id: str
    name: str
    desc: str
    avatar: str

class AdminClue(BaseModel):
    script_id: str
    name: str
    content: str
    location: str

class AdminPage(BaseModel):
    script_id: str
    character_id: str
    title: str
    content: str

class CreateRoom(BaseModel):
    script_id: str
    host_name: str

class JoinRoom(BaseModel):
    room_code: str
    player_name: str

class SelectCharacter(BaseModel):
    room_code: str
    player_id: str
    character_id: str

class StartGame(BaseModel):
    room_code: str
    player_id: str

class SendText(BaseModel):
    room_code: str
    sender_id: str
    content: str
    team_id: Optional[str] = None

class CreateTeam(BaseModel):
    room_code: str
    player_id: str
    name: str

class InviteMember(BaseModel):
    team_id: str
    player_id: str

class SearchClue(BaseModel):
    room_code: str
    player_id: str
    location: str

class DiscloseClue(BaseModel):
    room_code: str
    player_id: str
    clue_id: str

class CastVote(BaseModel):
    room_code: str
    voter_id: str
    target_id: str

class SetTimer(BaseModel):
    room_code: str
    player_id: str
    duration_seconds: Optional[int] = None # None to stop/clear

class Revote(BaseModel):
    room_code: str
    player_id: str

class LeaveRoom(BaseModel):
    room_code: str
    player_id: str

class CloseRoom(BaseModel):
    room_code: str
    player_id: str

# --- Admin API ---

@app.get("/api/scripts")
def list_scripts():
    with get_db() as conn:
        c = conn.cursor()
        c.execute("SELECT * FROM scripts")
        scripts = [dict(r) for r in c.fetchall()]
        
        for s in scripts:
            # Count characters
            c.execute("SELECT COUNT(*) FROM script_characters WHERE script_id=?", (s['id'],))
            s['character_count'] = c.fetchone()[0]
            
            # Calculate duration
            duration = 0
            if s['flow']:
                try:
                    stages = json.loads(s['flow'])
                    if isinstance(stages, list):
                        duration = sum(stage.get('time', 0) for stage in stages)
                except:
                    pass
            s['estimated_duration_minutes'] = duration // 60
            
        return scripts

@app.get("/api/script/{script_id}")
def get_script_details(script_id: str):
    with get_db() as conn:
        c = conn.cursor()
        
        c.execute("SELECT * FROM scripts WHERE id=?", (script_id,))
        script = c.fetchone()
        if not script: raise HTTPException(404, "Script not found")
        
        c.execute("SELECT * FROM script_characters WHERE script_id=?", (script_id,))
        chars = [dict(r) for r in c.fetchall()]
        
        c.execute("SELECT * FROM script_clues WHERE script_id=?", (script_id,))
        clues = [dict(r) for r in c.fetchall()]
        
        c.execute("SELECT * FROM script_pages WHERE script_id=?", (script_id,))
        pages = [dict(r) for r in c.fetchall()]
        
        return {
            "meta": dict(script),
            "characters": chars,
            "clues": clues,
            "pages": pages
        }

@app.post("/api/admin/script")
def create_script(req: AdminScript):
    sid = str(uuid4())
    with get_db() as conn:
        conn.execute("INSERT INTO scripts (id, title, intro) VALUES (?, ?, ?)", (sid, req.title, req.intro))
        conn.commit()
    return {"id": sid}

@app.post("/api/admin/character")
def add_character(req: AdminChar):
    cid = str(uuid4())
    with get_db() as conn:
        conn.execute("INSERT INTO script_characters (id, script_id, name, desc, avatar) VALUES (?, ?, ?, ?, ?)",
                     (cid, req.script_id, req.name, req.desc, req.avatar))
        conn.commit()
    return {"id": cid}

@app.post("/api/admin/clue")
def add_clue(req: AdminClue):
    cid = str(uuid4())
    with get_db() as conn:
        conn.execute("INSERT INTO script_clues (id, script_id, name, content, location) VALUES (?, ?, ?, ?, ?)",
                     (cid, req.script_id, req.name, req.content, req.location))
        conn.commit()
    return {"id": cid}

@app.post("/api/admin/page")
def add_page(req: AdminPage):
    pid = str(uuid4())
    with get_db() as conn:
        conn.execute("INSERT INTO script_pages (id, script_id, character_id, title, content) VALUES (?, ?, ?, ?, ?)",
                     (pid, req.script_id, req.character_id, req.title, req.content))
    conn.commit()
    return {"id": pid} # Fixed typo: was returning sid

@app.post("/api/admin/import")
async def import_script_zip(file: UploadFile = File(...)):
    # Save uploaded zip to temp
    zip_filename = f"{uuid4()}.zip"
    zip_path = os.path.join(TEMP_DIR, zip_filename)
    
    try:
        with open(zip_path, "wb") as buffer:
            buffer.write(await file.read())
        
        # Process Import
        script_id = process_zip_import(zip_path, DB_PATH, UPLOAD_DIR)
        
        return {"ok": True, "script_id": script_id}
    except Exception as e:
        raise HTTPException(500, f"Import failed: {str(e)}")
    finally:
        # Cleanup zip
        if os.path.exists(zip_path):
            os.remove(zip_path)

# --- Team API ---

@app.post("/api/teams")
def create_team(req: CreateTeam):
    tid = str(uuid4())
    with get_db() as conn:
        conn.execute("INSERT INTO teams (id, room_code, name, created_by) VALUES (?, ?, ?, ?)",
                     (tid, req.room_code, req.name, req.player_id))
        # Auto-join creator
        conn.execute("INSERT INTO team_members (team_id, player_id) VALUES (?, ?)", (tid, req.player_id))
        conn.commit()
    return {"id": tid}

@app.post("/api/teams/invite")
def invite_member(req: InviteMember):
    with get_db() as conn:
        # Check if already member
        existing = conn.execute("SELECT * FROM team_members WHERE team_id=? AND player_id=?", 
                               (req.team_id, req.player_id)).fetchone()
        if not existing:
            conn.execute("INSERT INTO team_members (team_id, player_id) VALUES (?, ?)", (req.team_id, req.player_id))
            conn.commit()
    return {"ok": True}

# --- Game API ---

@app.post("/api/rooms")
def create_room(req: CreateRoom):
    if not req.host_name.strip():
        raise HTTPException(400, "Host name cannot be empty")
        
    room_code = str(uuid4())[:4].upper()
    with get_db() as conn:
        c = conn.cursor()
        c.execute("INSERT INTO rooms (code, script_id, created_at) VALUES (?, ?, ?)", 
                  (room_code, req.script_id, time.time()))
        
        host_id = str(uuid4())
        c.execute("INSERT INTO players (id, room_code, name, is_host) VALUES (?, ?, ?, 1)",
                  (host_id, room_code, req.host_name.strip()))
        conn.commit()
    return {"room_code": room_code, "player_id": host_id}

@app.post("/api/join")
def join_room(req: JoinRoom):
    if not req.player_name.strip():
        raise HTTPException(400, "Player name cannot be empty")

    with get_db() as conn:
        c = conn.cursor()
        c.execute("SELECT * FROM rooms WHERE code=?", (req.room_code,))
        if not c.fetchone(): raise HTTPException(404, "Room not found")
        
        # Check for duplicate name
        c.execute("SELECT * FROM players WHERE room_code=? AND name=? COLLATE NOCASE", (req.room_code, req.player_name.strip()))
        if c.fetchone():
            raise HTTPException(400, "Name already taken in this room")
            
        player_id = str(uuid4())
        c.execute("INSERT INTO players (id, room_code, name) VALUES (?, ?, ?)",
                  (player_id, req.room_code, req.player_name.strip()))
        conn.commit()
    return {"player_id": player_id, "room_code": req.room_code}

@app.post("/api/character")
def select_character(req: SelectCharacter):
    with get_db() as conn:
        c = conn.cursor()
        # Check if taken
        c.execute("SELECT * FROM players WHERE room_code=? AND character_id=?", (req.room_code, req.character_id))
        existing = c.fetchone()
        if existing and existing['id'] != req.player_id:
            raise HTTPException(400, "Character already taken")
        
        c.execute("UPDATE players SET character_id=? WHERE id=? AND room_code=?", 
                  (req.character_id, req.player_id, req.room_code))
        conn.commit()
    return {"ok": True}

@app.post("/api/start")
def start_game(req: StartGame):
    with get_db() as conn:
        c = conn.cursor()
        c.execute("SELECT is_host FROM players WHERE id=? AND room_code=?", (req.player_id, req.room_code))
        row = c.fetchone()
        if not row or not row['is_host']:
            raise HTTPException(403, "Only host can start")
        
        c.execute("UPDATE rooms SET phase='GAME' WHERE code=?", (req.room_code,))
        conn.commit()
    return {"ok": True}

@app.post("/api/send_text")
def send_text(req: SendText):
    with get_db() as conn:
        c = conn.cursor()
        msg_id = str(uuid4())
        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp, team_id) VALUES (?, ?, ?, ?, 'text', ?, ?)",
                  (msg_id, req.room_code, req.sender_id, req.content, time.time(), req.team_id))
        conn.commit()
    return {"ok": True}

@app.post("/api/upload_audio")
async def upload_audio(file: UploadFile = File(...), room_code: str = "", sender_id: str = "", team_id: Optional[str] = None):
    file_id = str(uuid4())
    # Extract extension from uploaded filename
    ext = os.path.splitext(file.filename)[1] if file.filename else ".webm"
    if not ext: ext = ".webm"
    
    filename = f"{file_id}{ext}"
    full_path = os.path.join(UPLOAD_DIR, filename)
    with open(full_path, "wb") as buffer: buffer.write(await file.read())
    
    # Save to DB - marked as [PENDING] for the whisper_worker.py to pick up
    with get_db() as conn:
        conn.execute("INSERT INTO messages (id, room_code, sender_id, audio_path, type, timestamp, team_id, transcription) VALUES (?, ?, ?, ?, 'audio', ?, ?, ?)",
                     (file_id, room_code, sender_id, filename, time.time(), team_id, "[PENDING]"))
        conn.commit()
    
    return {"ok": True, "filename": filename}

@app.post("/api/search")
def search_clue(req: SearchClue):
    with get_db() as conn:
        c = conn.cursor()
        
        # Check AP
        c.execute("SELECT ap FROM players WHERE id=?", (req.player_id,))
        row = c.fetchone()
        if not row or row['ap'] < 1: raise HTTPException(400, "Not enough AP")
        
        # Find room script
        c.execute("SELECT script_id FROM rooms WHERE code=?", (req.room_code,))
        room = c.fetchone()
        if not room: raise HTTPException(404, "Room not found")
        script_id = room['script_id']
        
        # Find clues at this location that haven't been found yet
        # 1. Get all clues for script at location
        c.execute("SELECT id FROM script_clues WHERE script_id=? AND location=?", (script_id, req.location))
        possible_clues = [r['id'] for r in c.fetchall()]
        
        if not possible_clues: return {"found": False, "message": "Nothing here."}
        
        # 2. Get found clues
        c.execute("SELECT clue_id FROM room_clues WHERE room_code=?", (req.room_code,))
        found_clues = [r['clue_id'] for r in c.fetchall()]
        
        # 3. Diff
        available = [cid for cid in possible_clues if cid not in found_clues]
        
        if not available:
            return {"found": False, "message": "Everything here has been found already."}
        
        # 4. Pick one (simple: first one)
        new_clue_id = available[0]
        
        # 5. Update DB
        c.execute("INSERT INTO room_clues (room_code, clue_id, owner_id) VALUES (?, ?, ?)",
                  (req.room_code, new_clue_id, req.player_id))
        c.execute("UPDATE players SET ap = ap - 1 WHERE id=?", (req.player_id,))
        
        # 6. Notify
        # Get player name and character name for better notification
        c.execute("""
            SELECT p.name, sc.name as char_name 
            FROM players p 
            LEFT JOIN script_characters sc ON p.character_id = sc.id 
            WHERE p.id = ?
        """, (req.player_id,))
        p_info = c.fetchone()
        p_display = f"{p_info['name']} ({p_info['char_name']})" if p_info and p_info['char_name'] else (p_info['name'] if p_info else "Someone")

        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp) VALUES (?, ?, ?, ?, 'system', ?)",
                  (str(uuid4()), req.room_code, "SYSTEM", f"{p_display} investigated {req.location} and found a clue!", time.time()))
        
        conn.commit()
    return {"found": True, "clue_id": new_clue_id}


@app.post("/api/disclose")
def disclose_clue(req: DiscloseClue):
    with get_db() as conn:
        c = conn.cursor()
        # Verify ownership
        c.execute("SELECT * FROM room_clues WHERE room_code=? AND clue_id=? AND owner_id=?",
                  (req.room_code, req.clue_id, req.player_id))
        if not c.fetchone():
            raise HTTPException(403, "You don't own this clue")
        
        c.execute("UPDATE room_clues SET is_public=1 WHERE room_code=? AND clue_id=?",
                  (req.room_code, req.clue_id))
        
        # Notify
        c.execute("""
            SELECT p.name, sc.name as char_name, scl.name as clue_name
            FROM players p 
            LEFT JOIN script_characters sc ON p.character_id = sc.id 
            JOIN script_clues scl ON scl.id = ?
            WHERE p.id = ?
        """, (req.clue_id, req.player_id))
        info = c.fetchone()
        p_display = f"{info['name']} ({info['char_name']})" if info and info['char_name'] else (info['name'] if info else "Someone")
        clue_name = info['clue_name'] if info else "a clue"

        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp) VALUES (?, ?, ?, ?, 'system', ?)",
                  (str(uuid4()), req.room_code, "SYSTEM", f"{p_display} disclosed a clue: {clue_name}!", time.time()))
        
        conn.commit()
    return {"ok": True}


@app.post("/api/timer")
def set_timer(req: SetTimer):
    with get_db() as conn:
        c = conn.cursor()
        # Only host can set timer
        c.execute("SELECT is_host FROM players WHERE id=? AND room_code=?", (req.player_id, req.room_code))
        row = c.fetchone()
        if not row or not row['is_host']:
            raise HTTPException(403, "Only host can set timer")
        
        if req.duration_seconds is not None:
            timer_end = time.time() + req.duration_seconds
            c.execute("UPDATE rooms SET timer_end=?, timer_paused_at=NULL WHERE code=?", (timer_end, req.room_code))
            msg = f"Host set a timer for {req.duration_seconds // 60} minutes."
        else:
            c.execute("UPDATE rooms SET timer_end=NULL, timer_paused_at=NULL WHERE code=?", (req.room_code,))
            msg = "Host cleared the timer."

        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp) VALUES (?, ?, ?, ?, 'system', ?)",
                  (str(uuid4()), req.room_code, "SYSTEM", msg, time.time()))
        
        conn.commit()
    return {"ok": True}


@app.get("/api/state/{room_code}")
def get_state(room_code: str, player_id: str):
    with get_db() as conn:
        c = conn.cursor()
        
        # Room Info
        c.execute("SELECT * FROM rooms WHERE code=?", (room_code,))
        room = c.fetchone()
        if not room: raise HTTPException(404, "Room not found")
        
        # Players
        c.execute("SELECT id, name, character_id, is_host FROM players WHERE room_code=?", (room_code,))
        players = [dict(r) for r in c.fetchall()]
        
        # My Info
        c.execute("SELECT * FROM players WHERE id=?", (player_id,))
        me = c.fetchone()
        my_char_id = me['character_id'] if me else None
        
        # Revealed Clues (Join with definition)
        # Only show clues that are public OR owned by me
        c.execute("""
            SELECT rc.clue_id, rc.owner_id, rc.is_public, 
                   COALESCE(sc.name, 'Unknown Clue') as name, 
                   COALESCE(sc.content, 'No content available') as content, 
                   COALESCE(sc.location, 'Unknown') as location
            FROM room_clues rc
            LEFT JOIN script_clues sc ON rc.clue_id = sc.id
            WHERE rc.room_code=? AND (rc.is_public=1 OR rc.owner_id=?)
        """, (room_code, player_id))
        clues = [dict(r) for r in c.fetchall()]
        
        # Script Metadata
        script_id = room['script_id']
        
        # Fetch Characters List
        c.execute("SELECT * FROM script_characters WHERE script_id=?", (script_id,))
        chars = [dict(r) for r in c.fetchall()]
        
        # Fetch My Pages (Background)
        # Only show character-specific pages IF the game has started (phase == 'GAME')
        if room['phase'] == 'GAME' and my_char_id:
            c.execute("SELECT * FROM script_pages WHERE script_id=? AND (character_id=? OR character_id='all') ORDER BY sort_order", 
                      (script_id, my_char_id))
        else:
            # Otherwise only show global pages (rules, etc.)
            c.execute("SELECT * FROM script_pages WHERE script_id=? AND character_id='all' ORDER BY sort_order", 
                      (script_id,))
        pages = [dict(r) for r in c.fetchall()]
            
        # Fetch Locations (Unique locations from script clues)
        c.execute("SELECT DISTINCT location FROM script_clues WHERE script_id=?", (script_id,))
        locations = [r['location'] for r in c.fetchall()]
        
        # Get count of found clues per location
        c.execute("""
            SELECT sc.location, COUNT(rc.clue_id) as found_count
            FROM script_clues sc
            LEFT JOIN room_clues rc ON sc.id = rc.clue_id AND rc.room_code = ?
            WHERE sc.script_id = ?
            GROUP BY sc.location
        """, (room_code, script_id))
        location_stats = {row['location']: row['found_count'] for row in c.fetchall()}
        
        # Get total clues per location
        c.execute("""
            SELECT location, COUNT(*) as total_count
            FROM script_clues
            WHERE script_id = ?
            GROUP BY location
        """, (script_id,))
        location_totals = {row['location']: row['total_count'] for row in c.fetchall()}
    
        # Fetch My Teams
        c.execute("""
            SELECT t.id, t.name, t.created_by 
            FROM teams t
            JOIN team_members tm ON t.id = tm.team_id
            WHERE tm.player_id = ? AND t.room_code = ?
        """, (player_id, room_code))
        my_teams = [dict(r) for r in c.fetchall()]
        my_team_ids = [t['id'] for t in my_teams]
    
        # Messages (Public + Teams I am in)
        placeholders = ','.join(['?'] * len(my_team_ids))
        team_query = f"OR m.team_id IN ({placeholders})" if my_team_ids else ""
        
        query = f"""
            SELECT m.id, m.sender_id, m.content, m.type, m.timestamp, m.audio_path, m.team_id, m.transcription, p.name as sender_name
            FROM messages m
            LEFT JOIN players p ON m.sender_id = p.id
            WHERE m.room_code=? AND (m.team_id IS NULL {team_query})
            ORDER BY m.timestamp ASC
        """
        params = [room_code] + my_team_ids
        c.execute(query, params)
        messages = [dict(r) for r in c.fetchall()]

        # Script Basic Info
        c.execute("SELECT title, intro, flow FROM scripts WHERE id=?", (script_id,))
        script_row = c.fetchone()
        if script_row:
            script_info = dict(script_row)
        else:
            # Script not found, return default info
            script_info = {
                "title": "Unknown Script",
                "intro": "Script not found",
                "flow": "[]"
            }
        script_info['characters'] = chars # Attach characters to meta

        # Votes
        c.execute("SELECT voter_id, target_id FROM votes WHERE room_code=?", (room_code,))
        votes = [dict(r) for r in c.fetchall()]

    return {
        "phase": room['phase'],
        "current_stage": room['current_stage'],
        "timer_end": room['timer_end'],
        "script_info": script_info,
        "players": players,
        "my_character": my_char_id,
        "is_host": bool(me['is_host']) if me else False,
        "ap": me['ap'] if me else 0,
        "clues": clues,
        "messages": messages,
        "my_pages": pages,
        "locations": locations,
        "location_stats": location_stats,
        "location_totals": location_totals,
        "my_teams": my_teams,
        "votes": votes
    }

@app.post("/api/revote")
def revote(req: Revote):
    with get_db() as conn:
        c = conn.cursor()
        # Verify host
        c.execute("SELECT is_host FROM players WHERE id=? AND room_code=?", (req.player_id, req.room_code))
        row = c.fetchone()
        if not row or not row['is_host']:
            raise HTTPException(403, "Only host can trigger revote")
            
        c.execute("DELETE FROM votes WHERE room_code=?", (req.room_code,))
        
        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp) VALUES (?, ?, ?, ?, 'system', ?)",
                  (str(uuid4()), req.room_code, "SYSTEM", "Host has triggered a revote. All votes cleared.", time.time()))
        
        conn.commit()
    return {"ok": True}

@app.post("/api/leave")
def leave_room(req: LeaveRoom):
    with get_db() as conn:
        c = conn.cursor()
        
        # Get player name for notification
        c.execute("SELECT name FROM players WHERE id=? AND room_code=?", (req.player_id, req.room_code))
        player = c.fetchone()
        if not player:
            return {"ok": True} # Already gone
            
        # Delete player
        c.execute("DELETE FROM players WHERE id=?", (req.player_id,))
        
        # Notify room
        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp) VALUES (?, ?, ?, ?, 'system', ?)",
                  (str(uuid4()), req.room_code, "SYSTEM", f"{player['name']} has left the room.", time.time()))
        
        conn.commit()
    return {"ok": True}

@app.post("/api/close")
def close_room(req: CloseRoom):
    with get_db() as conn:
        c = conn.cursor()
        
        # Check if room exists first
        c.execute("SELECT * FROM rooms WHERE code=?", (req.room_code,))
        if not c.fetchone():
            return {"ok": True, "message": "Room already closed"} # Idempotent

        # Verify host
        c.execute("SELECT is_host FROM players WHERE id=? AND room_code=?", (req.player_id, req.room_code))
        row = c.fetchone()
        
        if not row:
             # Player not found but room exists.
             raise HTTPException(403, "Access denied")
             
        if not row['is_host']:
            raise HTTPException(403, "Only host can close the room")
            
        # Delete everything related to room
        c.execute("DELETE FROM rooms WHERE code=?", (req.room_code,))
        c.execute("DELETE FROM players WHERE room_code=?", (req.room_code,))
        c.execute("DELETE FROM messages WHERE room_code=?", (req.room_code,))
        c.execute("DELETE FROM room_clues WHERE room_code=?", (req.room_code,))
        c.execute("DELETE FROM votes WHERE room_code=?", (req.room_code,))
        c.execute("DELETE FROM teams WHERE room_code=?", (req.room_code,))
        # Need to clean up team_members too?
        # Ideally yes, but no room_code in team_members. 
        # But teams are deleted, so orphaned members don't matter much for functionality, just space.
        
        conn.commit()
    return {"ok": True}

@app.post("/api/vote")
def cast_vote(req: CastVote):
    with get_db() as conn:
        c = conn.cursor()
        # UPSERT vote
        c.execute("""
            INSERT INTO votes (room_code, voter_id, target_id) 
            VALUES (?, ?, ?)
            ON CONFLICT(room_code, voter_id) DO UPDATE SET target_id=excluded.target_id
        """, (req.room_code, req.voter_id, req.target_id))
        
        # Optional: notify room
        # Get voter name
        c.execute("SELECT name FROM players WHERE id=?", (req.voter_id,))
        voter = c.fetchone()
        voter_name = voter['name'] if voter else "Someone"
        
        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp) VALUES (?, ?, ?, ?, 'system', ?)",
                  (str(uuid4()), req.room_code, "SYSTEM", f"{voter_name} has cast a vote.", time.time()))
        
        conn.commit()
    return {"ok": True}

@app.post("/api/rooms/next")
def next_stage(req: NextStage):
    with get_db() as conn:
        c = conn.cursor()
        # Verify host
        c.execute("SELECT is_host FROM players WHERE id=? AND room_code=?", (req.player_id, req.room_code))
        if not c.fetchone()['is_host']:
            raise HTTPException(403, "Only host can advance stage")
        
        # Get current state
        c.execute("SELECT script_id, current_stage, phase FROM rooms WHERE code=?", (req.room_code,))
        room = c.fetchone()
        
        c.execute("SELECT flow FROM scripts WHERE id=?", (room['script_id'],))
        flow_json = c.fetchone()['flow']
        if not flow_json:
            raise HTTPException(400, "No flow defined for this script")
        
        flow = json.loads(flow_json)
        next_idx = room['current_stage'] + 1
        
        if next_idx >= len(flow):
            raise HTTPException(400, "Already at final stage")
        
        new_stage = flow[next_idx]
        timer_end = None
        if new_stage.get('time'):
            timer_end = time.time() + new_stage['time']
            
        c.execute("UPDATE rooms SET current_stage=?, timer_end=?, timer_paused_at=NULL WHERE code=?", 
                  (next_idx, timer_end, req.room_code))
        
        # System message
        c.execute("INSERT INTO messages (id, room_code, sender_id, content, type, timestamp) VALUES (?, ?, ?, ?, 'system', ?)",
                  (str(uuid4()), req.room_code, "SYSTEM", f"Stage advanced to: {new_stage['name']}", time.time()))
        
        conn.commit()
    return {"ok": True, "stage": new_stage['name']}

if __name__ == "__main__":

    import uvicorn

    import os

    

    cert_path = "/Users/stanleytam/clawd/certs/apps.stanley-ai.com.crt"

    key_path = "/Users/stanleytam/clawd/certs/apps.stanley-ai.com.key"

    

    if os.path.exists(cert_path) and os.path.exists(key_path):

        print(f"Starting server with SSL on port 8000...")

        uvicorn.run(

            "main:app", 

            host="0.0.0.0", 

            port=8000,

            ssl_keyfile=key_path,

            ssl_certfile=cert_path,

            reload=True

        )

    else:

        print(f"Starting server WITHOUT SSL on port 8000 (Certificates not found)...")

        uvicorn.run(

            "main:app", 

            host="0.0.0.0", 

            port=8000,

            reload=True

        )
