# Graph Report - .  (2026-04-18)

## Corpus Check
- Large corpus: 995 files · ~7,677,942 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder, or use --no-semantic to run AST-only.

## Summary
- 2284 nodes · 9966 edges · 27 communities detected
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Module 0|Module 0]]
- [[_COMMUNITY_Module 1|Module 1]]
- [[_COMMUNITY_Module 2|Module 2]]
- [[_COMMUNITY_Module 3|Module 3]]
- [[_COMMUNITY_Module 4|Module 4]]
- [[_COMMUNITY_Module 5|Module 5]]
- [[_COMMUNITY_Module 6|Module 6]]
- [[_COMMUNITY_Module 7|Module 7]]
- [[_COMMUNITY_Module 8|Module 8]]
- [[_COMMUNITY_Module 9|Module 9]]
- [[_COMMUNITY_Module 10|Module 10]]
- [[_COMMUNITY_Module 11|Module 11]]
- [[_COMMUNITY_Module 12|Module 12]]
- [[_COMMUNITY_Module 13|Module 13]]
- [[_COMMUNITY_Module 14|Module 14]]
- [[_COMMUNITY_Module 15|Module 15]]
- [[_COMMUNITY_Module 16|Module 16]]
- [[_COMMUNITY_Module 17|Module 17]]
- [[_COMMUNITY_Module 18|Module 18]]
- [[_COMMUNITY_Module 19|Module 19]]
- [[_COMMUNITY_Module 20|Module 20]]
- [[_COMMUNITY_Module 21|Module 21]]
- [[_COMMUNITY_Module 22|Module 22]]
- [[_COMMUNITY_Module 23|Module 23]]
- [[_COMMUNITY_Module 24|Module 24]]
- [[_COMMUNITY_Module 25|Module 25]]
- [[_COMMUNITY_Module 26|Module 26]]

## God Nodes (most connected - your core abstractions)
1. `i()` - 68 edges
2. `i()` - 68 edges
3. `i()` - 66 edges
4. `i()` - 66 edges
5. `error()` - 62 edges
6. `error()` - 62 edges
7. `nc()` - 62 edges
8. `error()` - 61 edges
9. `error()` - 60 edges
10. `nc()` - 60 edges

## Surprising Connections (you probably didn't know these)
- None detected - all connections are within the same source files.

## Communities

### Community 0 - "Module 0"
Cohesion: 0.02
Nodes (512): $(), a(), aa(), ac(), accessor(), ad(), add(), addChild() (+504 more)

### Community 1 - "Module 1"
Cohesion: 0.02
Nodes (510): $(), a(), aa(), ac(), accessor(), ad(), add(), addChild() (+502 more)

### Community 2 - "Module 2"
Cohesion: 0.02
Nodes (510): $(), a(), aa(), ac(), accessor(), ad(), add(), addChild() (+502 more)

### Community 3 - "Module 3"
Cohesion: 0.02
Nodes (506): $(), a(), aa(), ac(), accessor(), ad(), add(), addChild() (+498 more)

### Community 4 - "Module 4"
Cohesion: 0.08
Nodes (43): BaseModel, add_character(), add_clue(), add_page(), AdminChar, AdminClue, AdminPage, AdminScript (+35 more)

### Community 5 - "Module 5"
Cohesion: 0.11
Nodes (13): DFlashAttention, DFlashConfig, DFlashDecoderLayer, DFlashDraftModel, _GDNStateCapture, GenerationResponse, _get_layers(), _LayerHook (+5 more)

### Community 6 - "Module 6"
Cohesion: 0.46
Nodes (6): App(), fetcher(), fixHtmlUrls(), speakCantonese(), Timer(), usePersistentState()

### Community 7 - "Module 7"
Cohesion: 0.6
Nodes (5): decode_filename(), parse_info_md(), process_zip_import(), Extracts zip, parses content, updates DB, and moves assets to upload_dir.     Re, to_trad()

### Community 8 - "Module 8"
Cohesion: 1.0
Nodes (2): get_model(), process_transcription_task()

### Community 9 - "Module 9"
Cohesion: 1.0
Nodes (2): get_grid(), process_file()

### Community 10 - "Module 10"
Cohesion: 1.0
Nodes (2): parse_flow(), process_script()

### Community 11 - "Module 11"
Cohesion: 1.0
Nodes (0): 

### Community 12 - "Module 12"
Cohesion: 1.0
Nodes (0): 

### Community 13 - "Module 13"
Cohesion: 1.0
Nodes (0): 

### Community 14 - "Module 14"
Cohesion: 1.0
Nodes (0): 

### Community 15 - "Module 15"
Cohesion: 1.0
Nodes (0): 

### Community 16 - "Module 16"
Cohesion: 1.0
Nodes (0): 

### Community 17 - "Module 17"
Cohesion: 1.0
Nodes (0): 

### Community 18 - "Module 18"
Cohesion: 1.0
Nodes (0): 

### Community 19 - "Module 19"
Cohesion: 1.0
Nodes (0): 

### Community 20 - "Module 20"
Cohesion: 1.0
Nodes (0): 

### Community 21 - "Module 21"
Cohesion: 1.0
Nodes (0): 

### Community 22 - "Module 22"
Cohesion: 1.0
Nodes (0): 

### Community 23 - "Module 23"
Cohesion: 1.0
Nodes (0): 

### Community 24 - "Module 24"
Cohesion: 1.0
Nodes (0): 

### Community 25 - "Module 25"
Cohesion: 1.0
Nodes (0): 

### Community 26 - "Module 26"
Cohesion: 1.0
Nodes (0): 

## Knowledge Gaps
- **1 isolated node(s):** `Extracts zip, parses content, updates DB, and moves assets to upload_dir.     Re`
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Module 11`** (2 nodes): `check()`, `check_orphans.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 12`** (2 nodes): `check()`, `check_db.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 13`** (2 nodes): `whisper_worker.py`, `process_pending()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 14`** (2 nodes): `test_audio_logic.py`, `test_transcription()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 15`** (2 nodes): `run_health_check()`, `health_check.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 16`** (2 nodes): `import_script()`, `import_script.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 17`** (1 nodes): `tailwind.config.js`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 18`** (1 nodes): `vite.config.js`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 19`** (1 nodes): `main.jsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 20`** (1 nodes): `__init__.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 21`** (1 nodes): `test_whisper.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 22`** (1 nodes): `__init__.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 23`** (1 nodes): `debug_rules.py`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 24`** (1 nodes): `vite.config.js`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 25`** (1 nodes): `eslint.config.js`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Module 26`** (1 nodes): `main.jsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What connects `Extracts zip, parses content, updates DB, and moves assets to upload_dir.     Re` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Module 0` be split into smaller, more focused modules?**
  _Cohesion score 0.02 - nodes in this community are weakly interconnected._
- **Should `Module 1` be split into smaller, more focused modules?**
  _Cohesion score 0.02 - nodes in this community are weakly interconnected._
- **Should `Module 2` be split into smaller, more focused modules?**
  _Cohesion score 0.02 - nodes in this community are weakly interconnected._
- **Should `Module 3` be split into smaller, more focused modules?**
  _Cohesion score 0.02 - nodes in this community are weakly interconnected._
- **Should `Module 4` be split into smaller, more focused modules?**
  _Cohesion score 0.08 - nodes in this community are weakly interconnected._
- **Should `Module 5` be split into smaller, more focused modules?**
  _Cohesion score 0.11 - nodes in this community are weakly interconnected._