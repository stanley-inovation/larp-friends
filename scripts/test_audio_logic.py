import whisper
import os

def test_transcription():
    audio_path = "/Users/stanleytam/clawd/projects/jubensha-lite/scripts/testing-audio.m4a"
    
    if not os.path.exists(audio_path):
        print(f"Error: File not found at {audio_path}")
        return

    print(f"Loading Whisper model (small)...")
    model = whisper.load_model("small")
    
    hk_prompt = "廣東話對話：喂喂喂，聽唔聽到？"
    
    print(f"Transcribing {audio_path}...")
    try:
        # Try without forcing language to see if auto-detect works better for short clips
        result = model.transcribe(
            audio_path, 
            initial_prompt=hk_prompt, 
            fp16=False
        )
        text = result["text"].strip()
        print("-" * 30)
        print(f"Result: {text}")
        print("-" * 30)
    except Exception as e:
        print(f"Transcription failed: {e}")

if __name__ == "__main__":
    test_transcription()
