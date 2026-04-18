import sqlite3
import json

DB_PATH = "backend/jubensha.db"

def check():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    
    print("--- Checking Script Data ---")
    c.execute("SELECT id, title FROM scripts")
    scripts = c.fetchall()
    
    for s in scripts:
        print(f"\nScript: {s['title']} ({s['id']})")
        
        # Count Characters
        c.execute("SELECT id, name FROM script_characters WHERE script_id=?", (s['id'],))
        chars = c.fetchall()
        print(f"  Characters: {len(chars)}")
        
        # Count Pages per Character
        for char in chars:
            c.execute("SELECT COUNT(*) FROM script_pages WHERE script_id=? AND character_id=?", (s['id'], char['id']))
            p_count = c.fetchone()[0]
            print(f"    - {char['name']} ({char['id']}): {p_count} pages")
            
        # Count Global Pages
        c.execute("SELECT COUNT(*) FROM script_pages WHERE script_id=? AND character_id='all'", (s['id'],))
        g_count = c.fetchone()[0]
        print(f"  Global Pages ('all'): {g_count}")

if __name__ == "__main__":
    check()