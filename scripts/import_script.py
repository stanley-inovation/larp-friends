import json
import sqlite3
import sys
from uuid import uuid4

DB_PATH = "jubensha.db"

def import_script(json_path):
    with open(json_path, 'r') as f:
        data = json.load(f)
    
    conn = sqlite3.connect(DB_PATH)
    
    # Check if script title already exists
    existing = conn.execute("SELECT id FROM scripts WHERE title=?", (data['title'],)).fetchone()
    if existing:
        print(f"Script with title '{data['title']}' already exists (ID: {existing[0]}). Skipping import.")
        conn.close()
        return

    # 1. Create Script
    script_id = str(uuid4())
    conn.execute("INSERT INTO scripts (id, title, intro) VALUES (?, ?, ?)", 
                 (script_id, data['title'], data['intro']))
    
    print(f"Importing Script: {data['title']} (ID: {script_id})")
    
    # 2. Import Characters
    char_map = {} # name -> id
    for c in data.get('characters', []):
        cid = str(uuid4())
        char_map[c['name']] = cid
        conn.execute("INSERT INTO script_characters (id, script_id, name, desc, avatar) VALUES (?, ?, ?, ?, ?)",
                     (cid, script_id, c['name'], c['desc'], c.get('avatar', '👤')))
        print(f"  - Character: {c['name']}")

    # 3. Import Clues
    for c in data.get('clues', []):
        clid = str(uuid4())
        conn.execute("INSERT INTO script_clues (id, script_id, name, content, location) VALUES (?, ?, ?, ?, ?)",
                     (clid, script_id, c['name'], c['content'], c['location']))
        print(f"  - Clue: {c['name']} ({c['location']})")

    # 4. Import Pages (Backgrounds/Timelines)
    for p in data.get('pages', []):
        pid = str(uuid4())
        # Resolve character name to ID
        target_char_id = 'all'
        if p.get('character') and p['character'] in char_map:
            target_char_id = char_map[p['character']]
            
        conn.execute("INSERT INTO script_pages (id, script_id, character_id, title, content) VALUES (?, ?, ?, ?, ?)",
                     (pid, script_id, target_char_id, p['title'], p['content']))
        print(f"  - Page: {p['title']} (For: {p.get('character', 'ALL')})")

    conn.commit()
    conn.close()
    print("Done!")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python import_script.py <script.json>")
        sys.exit(1)
    import_script(sys.argv[1])
