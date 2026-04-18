import sqlite3

DB_PATH = "backend/jubensha.db"

def check():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    
    print("--- Rooms vs Scripts ---")
    c.execute("SELECT code, script_id, phase FROM rooms")
    rooms = c.fetchall()
    
    c.execute("SELECT id, title FROM scripts")
    scripts = {r['id']: r['title'] for r in c.fetchall()}
    
    for r in rooms:
        sid = r['script_id']
        if sid in scripts:
            print(f"Room {r['code']} (Phase: {r['phase']}) -> Script '{scripts[sid]}'")
        else:
            print(f"⚠️ Room {r['code']} (Phase: {r['phase']}) -> ORPHANED Script ID {sid}")

if __name__ == "__main__":
    check()
