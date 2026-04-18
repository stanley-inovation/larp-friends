import os
import sys
import shutil
import sqlite3
import opencc
import json
import re
from pdfminer.high_level import extract_text
from uuid import uuid4

# ... (skipping some lines) ...

def parse_flow(file_path):
    if not os.path.exists(file_path):
        return None
    with open(file_path, 'r') as f:
        content = f.read()
    
    stages = []
    pattern = r"## Stage: (.*?)\nAction: (.*?)\nTime: (.*?)(?=\n##|$)"
    matches = re.findall(pattern, content, re.DOTALL)
    for m in matches:
        t_str = m[2].strip()
        sec = 0
        if ":" in t_str:
            p = t_str.split(":")
            sec = int(p[0])*60 + int(p[1])
        else:
            try: sec = int(t_str)
            except: pass
        stages.append({"name": m[0].strip(), "action": m[1].strip(), "time": sec})
    return stages

def process_script():
    conn = setup_db()
    
    title = "Murder Mystery (Imported)"
    existing = conn.execute("SELECT id FROM scripts WHERE title=?", (title,)).fetchone()
    if existing:
        print(f"Script with title '{title}' already exists (ID: {existing[0]}). Skipping import.")
        conn.close()
        return

    script_id = str(uuid4())
    
    # Parse flow
    flow_data = parse_flow(os.path.join(BASE_DIR, "info.md"))
    flow_json = json.dumps(flow_data) if flow_data else None

    print(f"Creating Script: {title} (ID: {script_id})")
    conn.execute("INSERT INTO scripts (id, title, intro, flow) VALUES (?, ?, ?, ?)", 
                 (script_id, title, "Imported from PDF package", flow_json))
    
    # 1. Roles (PDFs)
    role_dir = os.path.join(BASE_DIR, "Role")
    char_map = {} # Filename (minus ext) -> Char ID
    
    if os.path.exists(role_dir):
        for f in os.listdir(role_dir):
            if not f.lower().endswith(".pdf"): continue
            if f.startswith("._"): continue # Mac metadata
            
            role_name_simp = os.path.splitext(f)[0]
            role_name_trad = to_trad(role_name_simp)
            
            print(f"Processing Role: {role_name_trad}")
            
            # Create Character
            cid = str(uuid4())
            char_map[role_name_simp] = cid # Map simplified name to ID for hints mapping
            
            conn.execute("INSERT INTO script_characters (id, script_id, name, desc, avatar) VALUES (?, ?, ?, ?, ?)",
                         (cid, script_id, role_name_trad, "Imported Character", "👤"))
            
            # Store PDF link
            try:
                # Create Page with PDF link
                pid = str(uuid4())
                pdf_url = f"/upload/scripts/{f}"
                html_content = f"<div class='h-[90vh]'><iframe src='{pdf_url}' class='w-full h-full' style='height:90vh' frameborder='0'></iframe><div class='p-2'><a href='{pdf_url}' target='_blank' class='text-blue-600 underline'>Open PDF in new tab</a></div></div>"
                
                conn.execute("INSERT INTO script_pages (id, script_id, character_id, title, content) VALUES (?, ?, ?, ?, ?)",
                             (pid, script_id, cid, "Character Script (PDF)", html_content))
            except Exception as e:
                print(f"Error processing PDF {f}: {e}")

    # 2. Intro (Rules)
    intro_dir = os.path.join(BASE_DIR, "Intro")
    if os.path.exists(intro_dir):
        for f in os.listdir(intro_dir):
            if not f.lower().endswith(".pdf"): continue
            if f.startswith("._"): continue
            
            print(f"Processing Intro: {f}")
            try:
                pid = str(uuid4())
                pdf_url = f"/upload/scripts/{f}"
                html = f"<div class='h-[90vh]'><iframe src='{pdf_url}' class='w-full h-full' style='height:90vh' frameborder='0'></iframe><div class='p-2'><a href='{pdf_url}' target='_blank' class='text-blue-600 underline'>Open PDF in new tab</a></div></div>"
                conn.execute("INSERT INTO script_pages (id, script_id, character_id, title, content) VALUES (?, ?, ?, ?, ?)",
                             (pid, script_id, 'all', "Game Rules (PDF)", html))
            except: pass

    # 3. Hints (Images)
    hints_dir = os.path.join(BASE_DIR, "Hints")
    
    # Room Hints
    room_dir = os.path.join(hints_dir, "Room")
    if os.path.exists(room_dir):
        for f in os.listdir(room_dir):
            if f.startswith("._") or not f.lower().endswith(('.jpg', '.png', '.jpeg')): continue
            
            loc_name_simp = os.path.splitext(f)[0]
            loc_name_trad = to_trad(loc_name_simp)
            
            print(f"Processing Room Clue: {loc_name_trad}")
            
            # Copy Image
            ext = os.path.splitext(f)[1]
            new_filename = f"clue_{uuid4()}{ext}"
            dest_path = os.path.join(UPLOAD_DIR, new_filename)
            shutil.copy(os.path.join(room_dir, f), dest_path)
            
            # DB Entry
            clid = str(uuid4())
            # We store the image path in 'content' for now, frontend needs to handle it
            # Or we can put it in a new column. For MVP, let's put "IMAGE:path" in content.
            content_str = f"IMAGE:{REL_UPLOAD_DIR}/{new_filename}"
            
            conn.execute("INSERT INTO script_clues (id, script_id, name, content, location) VALUES (?, ?, ?, ?, ?)",
                         (clid, script_id, loc_name_trad, content_str, loc_name_trad))

    # Role Hints (Belongings)
    role_hints_dir = os.path.join(hints_dir, "Role")
    if os.path.exists(role_hints_dir):
        for folder in os.listdir(role_hints_dir):
            if folder.startswith("._"): continue
            folder_path = os.path.join(role_hints_dir, folder)
            if not os.path.isdir(folder_path): continue
            
            # Folder name is usually "Name's Belongings" (e.g. 惡龍的隨身物品)
            # Try to match with character
            owner_name_trad = to_trad(folder)
            
            print(f"Processing Role Clues: {owner_name_trad}")
            
            for f in os.listdir(folder_path):
                if f.startswith("._") or not f.lower().endswith(('.jpg', '.png')): continue
                
                # Copy Image
                ext = os.path.splitext(f)[1]
                new_filename = f"clue_{uuid4()}{ext}"
                dest_path = os.path.join(UPLOAD_DIR, new_filename)
                shutil.copy(os.path.join(folder_path, f), dest_path)
                
                clid = str(uuid4())
                content_str = f"IMAGE:{REL_UPLOAD_DIR}/{new_filename}"
                
                conn.execute("INSERT INTO script_clues (id, script_id, name, content, location) VALUES (?, ?, ?, ?, ?)",
                             (clid, script_id, "Personal Item", content_str, owner_name_trad))

    conn.commit()
    conn.close()
    print("Import Complete!")

if __name__ == "__main__":
    process_script()
