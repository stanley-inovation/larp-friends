from pypdf import PdfReader
import os

pdf_path = "projects/jubensha-lite/play-script/Intro/游戏规则.pdf"

if not os.path.exists(pdf_path):
    print("PDF not found")
else:
    try:
        reader = PdfReader(pdf_path)
        text = ""
        for page in reader.pages:
            text += page.extract_text() + "\n"
        
        print(f"Extracted length: {len(text)}")
        print(f"First 100 chars: {text[:100]}")
    except Exception as e:
        print(f"Error: {e}")
