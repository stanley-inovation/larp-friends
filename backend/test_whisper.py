import whisper
import os

audio_path = "/Users/stanleytam/projects/jubensha-lite/upload/cc4dade3-c56a-4b91-92bf-c7f99ce675a8.webm"
print(f"Testing Whisper on: {audio_path}")

try:
    print("Loading model...")
    model = whisper.load_model("small")
    print("Transcribing...")
    result = model.transcribe(audio_path, fp16=False)
    print(f"Result: {result['text']}")
except Exception as e:
    print(f"ERROR: {e}")
