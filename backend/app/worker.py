from celery import Celery
import whisper
import sqlite3
import os

# Create Celery app
celery = Celery(
    "worker",
    broker="redis://localhost:6379/0",
    backend="redis://localhost:6379/0"
)

# Configuration for backend path
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(os.path.dirname(BASE_DIR), "jubensha.db")

# Global whisper model inside worker
_whisper_model = None

def get_model():
    global _whisper_model
    if _whisper_model is None:
        print("Worker: Loading Whisper model (small)...")
        _whisper_model = whisper.load_model("small")
    return _whisper_model

@celery.task(name="process_transcription_task")
def process_transcription_task(file_path: str, message_id: str):
    try:
        model = get_model()
        # Use auto-detection and a Cantonese-focused prompt for better accuracy
        hk_prompt = "廣東話對話：喂喂喂，聽唔聽到？"
        result = model.transcribe(file_path, initial_prompt=hk_prompt, fp16=False)
        text = result["text"].strip()
        
        if not text:
            text = "[Inaudible or No Speech]"
        
        conn = sqlite3.connect(DB_PATH)
        conn.execute("UPDATE messages SET transcription = ? WHERE id = ?", (text, message_id))
        conn.commit()
        conn.close()
        return f"Success: {text[:50]}"
    except Exception as e:
        conn = sqlite3.connect(DB_PATH)
        conn.execute("UPDATE messages SET transcription = '[Transcription Failed]' WHERE id = ?", (message_id,))
        conn.commit()
        conn.close()
        return f"Failed: {str(e)}"
