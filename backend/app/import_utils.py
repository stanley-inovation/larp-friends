import unicodedata
import os
import shutil
import sqlite3
import opencc
import json
import re
from uuid import uuid4
import zipfile

# Initialize OpenCC for Simplified to Traditional Chinese conversion
converter = opencc.OpenCC('s2t')


def decode_filename(filename):
    try:
        # If it's already valid UTF-8 and contains CJK characters, don't touch it
        if any('\u4e00' <= char <= '\u9fff' for char in filename):
            return filename
        return filename.encode('cp437').decode('utf-8')
    except:
        try:
            return filename.encode('cp437').decode('gbk')
        except:
            return filename

def to_trad(text):
    if not text: return ""
    if not isinstance(text, str): text = str(text)
    text = unicodedata.normalize("NFC", text)
    if not text: return ""
    return unicodedata.normalize("NFC", converter.convert(text))

def parse_info_md(file_path):
    if not os.path.exists(file_path):
        return None, None, None, {}
    with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
        content = f.read()
    
    # Clean up citations like [cite: 123] or [cite_start]
    content = re.sub(r'\[cite(_start)?:.*?\]', '', content)
    content = re.sub(r'\[cite_start\]', '', content)

    # Extract Title
    title = "Unknown Script"
    title_match = re.search(r"# 劇本殺《(.*?)》", content)
    if not title_match:
        title_match = re.search(r"^# (.*?)($|\n)", content, re.MULTILINE)
    if title_match:
        title = title_match.group(1).strip()
    
    # Extract Background / Intro
    intro = ""
    intro_match = re.search(r"## \d+\. (故事)?情景.*?\n(.*?)(?=\n##|$)", content, re.DOTALL)
    if intro_match:
        intro = intro_match.group(2).strip()
    
    # Extract Flow Table
    stages = []
    # More flexible match for flow table
    flow_match = re.search(r"## \d+\. (遊戲|詳細)?流程.*?\n\|.*?\n\| :---.*?\n(.*?)(?=\n\n>|\n##|$)", content, re.DOTALL)
    if flow_match:
        table_rows = flow_match.group(2).strip().split('\n')
        for row in table_rows:
            cols = [c.strip() for c in row.split('|') if c.strip()]
            if len(cols) >= 3:
                name = cols[0].replace('**', '').strip()
                
                time_str = cols[1]
                action = cols[2]
                
                minutes = 0
                time_match = re.search(r"(\d+)", time_str)
                if time_match:
                    minutes = int(time_match.group(1))
                
                rules = cols[3] if len(cols) >= 4 else ""
                stages.append({
                    "name": to_trad(name),
                    "action": to_trad(action),
                    "rules": to_trad(rules),
                    "time": minutes * 60
                })
    
    # Extract Character Descriptions
    char_descs = {}
    char_table_match = re.search(r"## \d+\. 角色(介紹|列表).*?\n\|.*?\n\| :---.*?\n(.*?)(?=\n##|$)", content, re.DOTALL)
    
    if char_table_match:
        rows = char_table_match.group(2).strip().split('\n')
        for row in rows:
            if '|' not in row or ':---' in row: continue
            cols = [c.strip() for c in row.split('|') if c.strip()]
            if len(cols) >= 4:
                name = cols[0].replace('**', '').strip()
                
                desc = cols[3].strip()
                char_descs[to_trad(name)] = to_trad(desc)

    return to_trad(title), to_trad(intro), stages, char_descs

def process_zip_import(zip_path, db_path, upload_dir):
    """
    Extracts zip, parses content, updates DB, and moves assets to upload_dir.
    Returns the new script ID.
    """
    

    # 1. Extract ZIP to a temp location
    temp_extract_dir = os.path.join(os.path.dirname(zip_path), f"extract_{uuid4()}")
    os.makedirs(temp_extract_dir, exist_ok=True)
    
    try:
        with zipfile.ZipFile(zip_path, 'r') as zip_ref:
            for member in zip_ref.infolist():
                # Correctly decode filename
                filename = member.filename
                if member.flag_bits & 0x800:
                    filename = filename
                else:
                    try:
                        filename = filename.encode('cp437').decode('utf-8')
                    except:
                        try:
                            filename = filename.encode('cp437').decode('gbk')
                        except:
                            pass
                
                # Sanitize filename (remove leading slashes, etc.)
                filename = os.path.normpath(filename)
                if filename.startswith('..') or os.path.isabs(filename):
                    continue
                
                target_path = os.path.join(temp_extract_dir, filename)
                if member.is_dir():
                    os.makedirs(target_path, exist_ok=True)
                else:
                    os.makedirs(os.path.dirname(target_path), exist_ok=True)
                    with zip_ref.open(member) as source, open(target_path, 'wb') as target:
                        shutil.copyfileobj(source, target)

        # Locate the root of the content (handle if zip contains a single folder wrapper)
        root_dir = temp_extract_dir
        contents = [c for c in os.listdir(temp_extract_dir) if not c.startswith('__MACOSX') and not c.startswith('.')]
        if len(contents) == 1 and os.path.isdir(os.path.join(temp_extract_dir, contents[0])):
            root_dir = os.path.join(temp_extract_dir, contents[0])
            
        # Connect to DB
        conn = sqlite3.connect(db_path)
        
        # 2. Parse info.md
        info_path = os.path.join(root_dir, "info.md")
        title, intro, flow_data, char_descs = parse_info_md(info_path)
        
        # Check for existing script with same title to prevent duplication
        existing = conn.execute("SELECT id FROM scripts WHERE title = ?", (title,)).fetchone()
        
        if existing:
            script_id = existing[0]
            # Delete children but KEEP the script row to preserve room associations
            conn.execute("DELETE FROM script_pages WHERE script_id = ?", (script_id,))
            conn.execute("DELETE FROM script_clues WHERE script_id = ?", (script_id,))
            conn.execute("DELETE FROM script_characters WHERE script_id = ?", (script_id,))
            
            # Update meta
            flow_json = json.dumps(flow_data) if flow_data else None
            conn.execute("UPDATE scripts SET intro=?, flow=? WHERE id=?", (intro, flow_json, script_id))
        else:
            script_id = str(uuid4())
            flow_json = json.dumps(flow_data) if flow_data else None
            conn.execute("INSERT INTO scripts (id, title, intro, flow) VALUES (?, ?, ?, ?)", 
                         (script_id, title, intro, flow_json))
        
        # Create scripts subdir in upload_dir if not exists
        scripts_upload_dir = os.path.join(upload_dir, "scripts")
        os.makedirs(scripts_upload_dir, exist_ok=True)

        # 3. Roles (PDFs)
        role_dir = os.path.join(root_dir, "Role")
        if os.path.exists(role_dir):
            for f in os.listdir(role_dir):
                if not f.lower().endswith(".pdf"): continue
                if f.startswith("._") or f.startswith("."): continue 

                role_name_simp = os.path.splitext(decode_filename(f))[0]
                # Clean up "01_Name" -> "Name"
                role_name_simp = re.sub(r'^[\d_]+', '', role_name_simp)
                role_name_trad = to_trad(role_name_simp)
                
                # Copy PDF to upload/scripts/
                src_pdf = os.path.join(role_dir, f)
                dest_pdf = os.path.join(scripts_upload_dir, f)
                shutil.copy(src_pdf, dest_pdf)

                cid = str(uuid4())
                
                print(f"DEBUG: role_name_trad={role_name_trad!r} hex={role_name_trad.encode().hex()}")
                for k in char_descs: print(f"DEBUG: char_descs key={k!r} hex={k.encode().hex()}")
                desc = char_descs.get(role_name_trad, "Imported Character")
                conn.execute("INSERT INTO script_characters (id, script_id, name, desc, avatar) VALUES (?, ?, ?, ?, ?)",
                             (cid, script_id, role_name_trad, desc, "👤"))
                
                # Character Description Page
                if role_name_trad in char_descs:
                    pid_desc = str(uuid4())
                    html_desc = f"<div class='p-4 bg-zinc-100 rounded shadow-inner mb-4'><h2 class='text-xl font-bold mb-2'>{role_name_trad}</h2><p class='italic'>{char_descs[role_name_trad]}</p></div>"
                    conn.execute("INSERT INTO script_pages (id, script_id, character_id, title, content, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
                                 (pid_desc, script_id, cid, "角色簡介", html_desc, 0))

                # Create Page with PDF link
                pid = str(uuid4())
                pdf_url = f"/upload/scripts/{f}#view=FitH"
                html_content = f"<div class='h-[90vh]'><iframe src='{pdf_url}' class='w-full h-full' style='height:90vh' frameborder='0'></iframe><div class='p-2'><a href='{pdf_url}' target='_blank' class='text-blue-600 underline'>Open PDF in new tab</a></div></div>"
                
                conn.execute("INSERT INTO script_pages (id, script_id, character_id, title, content, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
                             (pid, script_id, cid, "劇本手冊 (PDF)", html_content, 1))

        # 4. Intro (Rules)
        intro_dir = os.path.join(root_dir, "Intro")
        if os.path.exists(intro_dir):
            for f in os.listdir(intro_dir):
                if not f.lower().endswith(".pdf"): continue
                if f.startswith("._") or f.startswith("."): continue
                
                src_pdf = os.path.join(intro_dir, f)
                dest_pdf = os.path.join(scripts_upload_dir, f)
                shutil.copy(src_pdf, dest_pdf)

                pid = str(uuid4())
                pdf_url = f"/upload/scripts/{f}#view=FitH"
                html = f"<div class='h-[90vh]'><iframe src='{pdf_url}' class='w-full h-full' style='height:90vh' frameborder='0'></iframe><div class='p-2'><a href='{pdf_url}' target='_blank' class='text-blue-600 underline'>Open PDF in new tab</a></div></div>"
                conn.execute("INSERT INTO script_pages (id, script_id, character_id, title, content, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
                             (pid, script_id, 'all', "遊戲規則 (PDF)", html, 0))

        # 5. Hints (Images)
        hints_dir = os.path.join(root_dir, "Hints")
        if not os.path.exists(hints_dir):
            hints_dir = os.path.join(root_dir, "Clues")
        if not os.path.exists(hints_dir):
            hints_dir = os.path.join(root_dir, "Evidence")
        
        # Room Hints
        room_hint_dir = os.path.join(hints_dir, "Room")
        if os.path.exists(room_hint_dir):
            for root, dirs, files in os.walk(room_hint_dir):
                if root == room_hint_dir:
                    for f in files:
                        if f.startswith("._") or f.startswith(".") or not f.lower().endswith((".jpg", ".png", ".jpeg")): continue
                        loc_name_simp = os.path.splitext(decode_filename(f))[0]
                        loc_name_trad = to_trad(loc_name_simp)
                        ext = os.path.splitext(f)[1]
                        new_filename = f"clue_{uuid4()}{ext}"
                        dest_path = os.path.join(upload_dir, new_filename)
                        shutil.copy(os.path.join(root, f), dest_path)
                        clid = str(uuid4())
                        conn.execute("INSERT INTO script_clues (id, script_id, name, content, location) VALUES (?, ?, ?, ?, ?)",
                                     (clid, script_id, loc_name_trad, f"IMAGE:{new_filename}", loc_name_trad))
                else:
                    loc_name_simp = decode_filename(os.path.basename(root))
                    loc_name_trad = to_trad(loc_name_simp)
                    for f in files:
                        if f.startswith("._") or f.startswith(".") or not f.lower().endswith((".jpg", ".png", ".jpeg")): continue
                        ext = os.path.splitext(f)[1]
                        new_filename = f"clue_{uuid4()}{ext}"
                        dest_path = os.path.join(upload_dir, new_filename)
                        shutil.copy(os.path.join(root, f), dest_path)
                        clid = str(uuid4())
                        clue_name_simp = os.path.splitext(decode_filename(f))[0]
                        clue_name_trad = to_trad(clue_name_simp)
                        conn.execute("INSERT INTO script_clues (id, script_id, name, content, location) VALUES (?, ?, ?, ?, ?)",
                                     (clid, script_id, clue_name_trad, f"IMAGE:{new_filename}", loc_name_trad))

        # Role Hints (Belongings)
        role_hints_dir = os.path.join(hints_dir, "Role")
        if os.path.exists(role_hints_dir):
            for folder in os.listdir(role_hints_dir):
                if folder.startswith("._") or folder.startswith("."): continue
                folder_path = os.path.join(role_hints_dir, folder)
                if not os.path.isdir(folder_path): continue
                owner_name_trad = to_trad(folder)
                for f in os.listdir(folder_path):
                    if f.startswith("._") or f.startswith(".") or not f.lower().endswith((".jpg", ".png", ".jpeg")): continue
                    ext = os.path.splitext(f)[1]
                    new_filename = f"clue_{uuid4()}{ext}"
                    dest_path = os.path.join(upload_dir, new_filename)
                    shutil.copy(os.path.join(folder_path, f), dest_path)
                    clid = str(uuid4())
                    clue_name_simp = os.path.splitext(decode_filename(f))[0]
                    clue_name_trad = to_trad(clue_name_simp)
                    conn.execute("INSERT INTO script_clues (id, script_id, name, content, location) VALUES (?, ?, ?, ?, ?)",
                                 (clid, script_id, clue_name_trad, f"IMAGE:{new_filename}", owner_name_trad))

        conn.commit()
        conn.close()
        return script_id
    except Exception as e:
        print(f"Import Error: {e}")
        raise e
    finally:
        if os.path.exists(temp_extract_dir):
            shutil.rmtree(temp_extract_dir)
