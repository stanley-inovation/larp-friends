import os
import time
import sqlite3
import whisper

# Configuration
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "jubensha.db")
UPLOAD_DIR = os.path.join(os.path.dirname(BASE_DIR), "upload")

print(f"Starting Whisper Worker...")
print(f"Database: {DB_PATH}")
print(f"Uploads: {UPLOAD_DIR}")

# Load model once
print("Loading Whisper model (small)...")
model = whisper.load_model("small")

def process_pending():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    # Find messages marked as [PENDING]
    cursor.execute("SELECT id, audio_path FROM messages WHERE type='audio' AND (transcription IS NULL OR transcription = '[PENDING]')")
    pending = cursor.fetchall()
    
    if not pending:
        conn.close()
        return False

    for row in pending:
        msg_id = row['id']
        audio_file = row['audio_path']
        full_path = os.path.join(UPLOAD_DIR, audio_file)
        
        print(f"Processing message {msg_id}: {audio_file}")
        
        if not os.path.exists(full_path):
            print(f"Error: File not found {full_path}")
            cursor.execute("UPDATE messages SET transcription = '[File Not Found]' WHERE id = ?", (msg_id,))
            continue

        try:
            # Mark as processing
            cursor.execute("UPDATE messages SET transcription = '[Transcribing...]' WHERE id = ?", (msg_id,))
            conn.commit()
            
            # Transcription
            hk_prompt = "廣東話對話：喂喂喂，聽唔聽到？"
            result = model.transcribe(full_path, initial_prompt=hk_prompt, fp16=False)
            text = result["text"].strip() or "[Inaudible]"
            
            cursor.execute("UPDATE messages SET transcription = ? WHERE id = ?", (text, msg_id))
            print(f"Done: {text[:50]}...")
        except Exception as e:
            import traceback
            error_msg = f"Failed: {str(e)}\n{traceback.format_exc()}"
            print(error_msg)
            # Update DB with error info
            cursor.execute("UPDATE messages SET transcription = '[Transcription Failed]' WHERE id = ?", (msg_id,))
        
        conn.commit()
    
    conn.close()
    return True

if __name__ == "__main__":
    while True:
        try:
            work_done = process_pending()
            if not work_done:
                time.sleep(2) # Wait 2 seconds if no work
        except Exception as e:
            print(f"Worker Error: {e}")
            time.sleep(5)
