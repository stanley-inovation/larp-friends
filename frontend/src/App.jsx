import React, { useState, useRef, useEffect } from 'react';
import useSWR from 'swr';
import axios from 'axios';

const API_BASE = `https://${window.location.hostname}:8000/api`;
const fetcher = url => axios.get(url).then(res => res.data);

// Helper for persistent state
const usePersistentState = (key, initialValue) => {
  const [state, setState] = useState(() => {
    const stored = localStorage.getItem(key);
    return stored !== null ? stored : initialValue;
  });

  useEffect(() => {
    if (state !== null && state !== "") localStorage.setItem(key, state);
    else localStorage.removeItem(key);
  }, [key, state]);

  return [state, setState];
};


const speakCantonese = (text) => {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  
  const performSpeech = () => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    
    // Prioritize Cantonese (zh-HK), then Macau (zh-MO), then look for "Hong Kong" in name
    const cantoneseVoice = voices.find(v => v.lang === 'zh-HK') || 
                           voices.find(v => v.lang === 'zh-MO') ||
                           voices.find(v => v.name.includes('Hong Kong')) ||
                           voices.find(v => v.name.includes('Cantonese'));
    
    if (cantoneseVoice) {
      utterance.voice = cantoneseVoice;
    }
    
    utterance.lang = 'zh-HK';
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  // If voices are not loaded yet, wait for them
  if (window.speechSynthesis.getVoices().length === 0) {
    window.speechSynthesis.onvoiceschanged = performSpeech;
  } else {
    performSpeech();
  }
};

function App() {
  const [view, setView] = usePersistentState("jubensha_view", "LOBBY"); // LOBBY, GAME, ADMIN
  const [roomCode, setRoomCode] = useState("");
  const [playerName, setPlayerName] = usePersistentState("jubensha_name", "");
  const [playerId, setPlayerId] = usePersistentState("jubensha_pid", null);
  const [activeRoom, setActiveRoom] = usePersistentState("jubensha_room", null);
  
  const [chatInput, setChatInput] = useState("");
  const [activeTab, setActiveTab] = useState(0); // For script pages
  const [activeTeamId, setActiveTeamId] = useState(null); // null means PUBLIC
  const [lastSeenStage, setLastSeenStage] = useState(-1);
  const [selectedImage, setSelectedImage] = useState(null);
  const [isChatMinimized, setIsChatMinimized] = useState(false);
  const [chatHeight, setChatHeight] = useState(250); // Default height
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastMessageCount, setLastMessageCount] = useState(0);
  const [mobileTab, setMobileTab] = useState("script"); // script, evidence
  const [scriptZoom, setScriptZoom] = useState(1);
  
  const [isMobile, setIsMobile] = useState(window.innerWidth < 1024);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);


  // Safety: If in GAME view but no player ID, force Lobby
  useEffect(() => {
      if (view === "GAME" && !playerId) setView("LOBBY");
  }, [view, playerId]);

  // Admin State
  const { data: scripts, mutate: refreshScripts } = useSWR((view === 'ADMIN' || view === 'LOBBY') ? `${API_BASE}/scripts` : null, fetcher);
  const [newScript, setNewScript] = useState({ title: "", intro: "" });
  const [selectedScriptId, setSelectedScriptId] = useState(null);
  const { data: scriptDetails } = useSWR(selectedScriptId ? `${API_BASE}/script/${selectedScriptId}` : null, fetcher);
  const fileInputRef = useRef(null); // Ref for file upload

  // Audio Recording State
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const mimeTypeRef = useRef(""); // Store the selected MIME type

  // Poll Game State
  const { data: gameState, error: gameError } = useSWR(
    playerId && activeRoom ? `${API_BASE}/state/${activeRoom}?player_id=${playerId}` : null,
    fetcher,
    { 
        refreshInterval: 1000,
        shouldRetryOnError: false 
    }
  );

  
  // Stage Briefing Effect
  useEffect(() => {
    if (gameState && gameState.current_stage !== lastSeenStage) {
      let flow = [];
      try {
        if (typeof gameState.script_info.flow === 'string') {
          flow = JSON.parse(gameState.script_info.flow);
        } else if (Array.isArray(gameState.script_info.flow)) {
          flow = gameState.script_info.flow;
        }
      } catch (e) {
        console.error("Failed to parse flow:", e);
      }

      const currentStage = flow[gameState.current_stage];
      if (currentStage && lastSeenStage !== -1) {
          const name = currentStage.name || "Unknown Stage";
          const action = currentStage.action || "";
          
          // Switch to appropriate tab
          if (name.includes("VOTING") || name.includes("投票") || name.includes("選舉")) {
              setActiveTab("voting");
          } else {
              setActiveTab("briefing");
          }
          setMobileTab("script"); // Force mobile view to script
          
          // Cantonese TTS
          const speechText = `而家進入：${name}。指令：${action}`;
          speakCantonese(speechText);
      }
      setLastSeenStage(gameState.current_stage);
    }
  }, [gameState?.current_stage, lastSeenStage, gameState?.script_info?.flow]);

  
  // Unread message tracking
  useEffect(() => {
    if (gameState?.messages) {
      if (isChatMinimized) {
        const newMessages = gameState.messages.length - lastMessageCount;
        if (newMessages > 0) {
          setUnreadCount(prev => prev + newMessages);
        }
      } else {
        setUnreadCount(0);
      }
      setLastMessageCount(gameState.messages.length);
    }
  }, [gameState?.messages, isChatMinimized]);

  // Handle Session Expiry
  useEffect(() => {
      if (gameError?.response?.status === 404) {
          alert("Session expired or room closed.");
          setPlayerId(null);
          setActiveRoom(null);
          setView("LOBBY");
      }
  }, [gameError]);

  // --- LOBBY ACTIONS ---
  const createGame = async (scriptId) => {
    if (!playerName.trim()) {
        alert("Please enter your name first.");
        return;
    }
    try {
        const res = await axios.post(`${API_BASE}/rooms`, { script_id: scriptId, host_name: playerName });
        setPlayerId(res.data.player_id);
        setActiveRoom(res.data.room_code);
        setView("GAME");
    } catch (e) {
        alert(e.response?.data?.detail || "Failed to create room.");
    }
  };

  const joinGame = async () => {
    if (!playerName.trim()) {
        alert("Please enter your name first.");
        return;
    }
    try {
        const res = await axios.post(`${API_BASE}/join`, { room_code: roomCode, player_name: playerName });
        setPlayerId(res.data.player_id);
        setActiveRoom(res.data.room_code);
        setView("GAME");
    } catch (e) { 
        alert(e.response?.data?.detail || "Room not found or join failed."); 
    }
  };

  // --- GAME ACTIONS ---
  const selectCharacter = async (charId) => {
      await axios.post(`${API_BASE}/character`, {
          room_code: activeRoom, player_id: playerId, character_id: charId
      });
  };

  const startGame = async () => {
      await axios.post(`${API_BASE}/start`, { room_code: activeRoom, player_id: playerId });
  };

  const castVote = async (targetId) => {
    try {
        await axios.post(`${API_BASE}/vote`, {
            room_code: activeRoom, voter_id: playerId, target_id: targetId
        });
    } catch (e) {
        alert("Failed to cast vote.");
    }
  };

  const handleRevote = async () => {
      try {
          await axios.post(`${API_BASE}/revote`, {
              room_code: activeRoom, player_id: playerId
          });
      } catch (e) {
          alert("Failed to trigger revote.");
      }
  };

  const handleLeave = async () => {
      if (!confirm("Are you sure you want to leave the room?")) return;
      try {
          await axios.post(`${API_BASE}/leave`, { room_code: activeRoom, player_id: playerId });
          setPlayerId(null);
          setActiveRoom(null);
          setView("LOBBY");
      } catch (e) {
          alert("Failed to leave room.");
      }
  };

  const handleClose = async () => {
      if (!confirm("WARNING: This will delete the room and all data. Are you sure?")) return;
      try {
          await axios.post(`${API_BASE}/close`, { room_code: activeRoom, player_id: playerId });
      } catch (e) {
          // If error is NOT 404 (Not Found), alert the user. 
          // If 404, it means room is already gone, so we proceed to clear local state.
          if (e.response?.status !== 404) {
              alert("Error closing room: " + (e.response?.data?.detail || e.message));
          }
      }
      // Always exit to Lobby
      setPlayerId(null);
      setActiveRoom(null);
      setView("LOBBY");
  };

  const sendText = async () => {
      if (!chatInput.trim()) return;
      await axios.post(`${API_BASE}/send_text`, {
          room_code: activeRoom, sender_id: playerId, content: chatInput, team_id: activeTeamId
      });
      setChatInput("");
  };

  const createTeam = async () => {
    const name = prompt("Team Name:");
    if (!name) return;
    const res = await axios.post(`${API_BASE}/teams`, { room_code: activeRoom, player_id: playerId, name });
    setActiveTeamId(res.data.id);
  };

  const inviteToTeam = async (teamId) => {
    const pName = prompt("Invite Player Name:");
    const target = gameState.players.find(p => p.name.toLowerCase() === pName.toLowerCase());
    if (!target) {
        alert("Player not found");
        return;
    }
    await axios.post(`${API_BASE}/teams/invite`, { team_id: teamId, player_id: target.id });
    alert(`Invited ${target.name}`);
  };

  const startRecording = async () => {
    if (!window.isSecureContext) {
      alert("Microphone access requires a secure context (HTTPS or localhost). If you are accessing via IP address, please use localhost or set up HTTPS.");
      return;
    }
    
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert("Your browser does not support audio recording.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Determine supported MIME type
      const getSupportedMimeType = () => {
        const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
        for (const type of types) {
          if (MediaRecorder.isTypeSupported(type)) return type;
        }
        return '';
      };
      
      const mimeType = getSupportedMimeType();
      mimeTypeRef.current = mimeType;
      
      const options = mimeType ? { mimeType } : undefined;
      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const type = mimeTypeRef.current || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type });
        await uploadAudio(audioBlob);
        // Stop all tracks to release the microphone
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Could not access microphone.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const uploadAudio = async (blob) => {
    const formData = new FormData();
    
    // Determine extension based on blob type
    let ext = 'webm';
    if (blob.type.includes('mp4')) ext = 'mp4';
    else if (blob.type.includes('aac')) ext = 'aac';
    else if (blob.type.includes('ogg')) ext = 'ogg';
    else if (blob.type.includes('wav')) ext = 'wav';
    
    formData.append('file', blob, `audio.${ext}`);
    
    try {
      const url = `${API_BASE}/upload_audio?room_code=${activeRoom}&sender_id=${playerId}${activeTeamId ? `&team_id=${activeTeamId}` : ''}`;
      await axios.post(url, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
    } catch (err) {
      console.error("Error uploading audio:", err);
      alert("Failed to send audio message.");
    }
  };

  const discloseClue = async (clueId) => {
    try {
        await axios.post(`${API_BASE}/disclose`, {
            room_code: activeRoom, player_id: playerId, clue_id: clueId
        });
    } catch (e) {
        alert("Failed to disclose clue.");
    }
  };

  const setTimer = async (seconds) => {
    try {
        await axios.post(`${API_BASE}/timer`, {
            room_code: activeRoom, player_id: playerId, duration_seconds: seconds
        });
    } catch (e) {
        alert("Failed to set timer.");
    }
  };

  const nextStage = async () => {
    try {
        await axios.post(`${API_BASE}/rooms/next`, {
            room_code: activeRoom, player_id: playerId
        });
    } catch (e) {
        alert(e.response?.data?.detail || "Failed to advance stage.");
    }
  };

  const investigate = async (loc) => {
      try {
          const res = await axios.post(`${API_BASE}/search`, {
              room_code: activeRoom, player_id: playerId, location: loc
          });
          if (!res.data.found) alert(res.data.message);
      } catch (e) { alert("Not enough AP!"); }
  };

  // --- ADMIN ACTIONS ---
  const createScript = async () => {
      await axios.post(`${API_BASE}/admin/script`, newScript);
      setNewScript({ title: "", intro: "" });
      refreshScripts();
  };

  const handleImportScript = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const formData = new FormData();
      formData.append("file", file);

      try {
          const res = await axios.post(`${API_BASE}/admin/import`, formData, {
              headers: { 'Content-Type': 'multipart/form-data' }
          });
          if (res.data.ok) {
              alert("Script imported successfully!");
              refreshScripts();
          }
      } catch (err) {
          console.error(err);
          alert("Import failed: " + (err.response?.data?.detail || err.message));
      } finally {
          if (fileInputRef.current) fileInputRef.current.value = "";
      }
  };

  const addCharacter = async () => {
      const name = prompt("Character Name:");
      const desc = prompt("Description:");
      const avatar = prompt("Avatar Emoji (e.g. 🕵️):");
      if (name) await axios.post(`${API_BASE}/admin/character`, { script_id: selectedScriptId, name, desc, avatar });
  };

  const addClue = async () => {
      const name = prompt("Clue Name (e.g. Bloody Knife):");
      const content = prompt("Content (e.g. Found under the bed...):");
      const loc = prompt("Location (e.g. Bedroom):");
      if (name) await axios.post(`${API_BASE}/admin/clue`, { script_id: selectedScriptId, name, content, location: loc });
  };

  const addPage = async () => {
      const charId = prompt("Character ID (or 'all'):");
      const title = prompt("Page Title (e.g. Timeline):");
      const content = prompt("Content:");
      if (title) await axios.post(`${API_BASE}/admin/page`, { script_id: selectedScriptId, character_id: charId, title, content });
  };


    // --- HELPERS ---
    const fixHtmlUrls = (html) => {
        if (!html) return "";
        const backendBase = `https://${window.location.hostname}:8000`;
        // Handle both single and double quotes for /upload/ paths
        return html.replace(/(src|href)=(['"])\/upload\//g, `$1=$2${backendBase}/upload/`);
    };

    // --- VIEW: ADMIN ---
  if (view === "ADMIN") {
      return (
          <div className="min-h-screen bg-zinc-950 font-serif text-zinc-300 p-6 flex flex-col">
              <div className="flex justify-between items-center mb-8 border-b border-zinc-800 pb-4">
                  <div>
                      <div className="text-[10px] font-black text-red-700 tracking-[0.4em] uppercase mb-1">Restricted Area</div>
                      <h1 className="text-4xl font-black text-zinc-100 uppercase italic tracking-tighter">Archives</h1>
                  </div>
                  <button onClick={() => setView("LOBBY")} className="text-[10px] bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-zinc-400 hover:text-zinc-200 px-4 py-2 rounded uppercase tracking-widest transition-all">
                      Exit Terminal
                  </button>
              </div>
              
              <div className="flex flex-col lg:flex-row gap-4 lg:gap-8 flex-1 overflow-hidden">
                  {/* Left: Script Index */}
                  <div className="w-full lg:w-1/3 flex flex-col gap-4 h-1/3 lg:h-auto shrink-0 border-b lg:border-b-0 border-zinc-800 pb-4 lg:pb-0">
                      <div className="p-4 bg-zinc-900/30 border border-zinc-800 rounded">
                          <h3 className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-4">Ingest Data</h3>
                          <input 
                              type="file" 
                              accept=".zip" 
                              ref={fileInputRef} 
                              onChange={handleImportScript} 
                              className="hidden" 
                          />
                          <button 
                              onClick={() => fileInputRef.current?.click()} 
                              className="w-full bg-red-950/30 hover:bg-red-900/50 border border-red-900/50 hover:border-red-500 text-red-500 hover:text-red-200 py-3 rounded font-black text-[10px] uppercase tracking-[0.2em] transition-all mb-4 flex items-center justify-center gap-2 group"
                          >
                              <span className="text-lg">📤</span> Import Package (.zip)
                          </button>
                          
                          <div className="space-y-2">
                              <input className="w-full bg-black/50 border border-zinc-800 text-zinc-300 p-2 rounded text-xs outline-none focus:border-red-900 transition-all placeholder:text-zinc-700" placeholder="CODENAME (TITLE)" value={newScript.title} onChange={e=>setNewScript({...newScript, title: e.target.value})} />
                              <input className="w-full bg-black/50 border border-zinc-800 text-zinc-300 p-2 rounded text-xs outline-none focus:border-red-900 transition-all placeholder:text-zinc-700" placeholder="BRIEFING (INTRO)" value={newScript.intro} onChange={e=>setNewScript({...newScript, intro: e.target.value})} />
                              <button onClick={createScript} className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 py-2 rounded font-black text-[9px] uppercase tracking-widest border border-zinc-700 transition-all">Initialize New File</button>
                          </div>
                      </div>

                      <div className="flex-1 overflow-y-auto pr-2 space-y-2">
                          <h3 className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2 sticky top-0 bg-zinc-950 py-2">Existing Files</h3>
                          {scripts?.map(s => (
                              <div key={s.id} onClick={() => setSelectedScriptId(s.id)} 
                                   className={`p-3 cursor-pointer rounded border transition-all ${selectedScriptId === s.id ? 'bg-red-950/20 border-red-900 text-red-500' : 'bg-zinc-900/20 border-zinc-800 text-zinc-500 hover:border-zinc-600 hover:text-zinc-300'}`}>
                                  <div className="font-bold text-sm uppercase tracking-tight truncate">{s.title}</div>
                                  <div className="text-[9px] font-mono opacity-50 truncate">{s.id.split('-')[0]}...</div>
                              </div>
                          ))}
                      </div>
                  </div>

                  {/* Right: Dossier View */}
                  <div className="flex-1 bg-zinc-900/20 border border-zinc-800 rounded p-6 overflow-y-auto">
                      {selectedScriptId && scriptDetails ? (
                          <div>
                              <div className="mb-6 border-b border-zinc-800 pb-6">
                                  <h2 className="text-3xl font-black text-white uppercase italic tracking-tighter mb-2">{scriptDetails.meta.title}</h2>
                                  <div className="text-zinc-500 font-mono text-xs mb-4 max-w-2xl">{scriptDetails.meta.intro}</div>
                                  
                                  <div className="flex gap-2">
                                      <button onClick={addCharacter} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-3 py-1 rounded text-[9px] font-black uppercase tracking-widest border border-zinc-700">+ Operative</button>
                                      <button onClick={addClue} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-3 py-1 rounded text-[9px] font-black uppercase tracking-widest border border-zinc-700">+ Evidence</button>
                                      <button onClick={addPage} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-3 py-1 rounded text-[9px] font-black uppercase tracking-widest border border-zinc-700">+ Intel</button>
                                  </div>
                              </div>

                              <div className="grid grid-cols-2 gap-6">
                                  <div>
                                      <h3 className="text-[10px] font-black text-red-900 uppercase tracking-widest mb-3 border-b border-red-900/30 pb-1">Operatives ({scriptDetails.characters.length})</h3>
                                      <div className="space-y-2">
                                          {scriptDetails.characters.map(c => (
                                              <div key={c.id} className="flex items-center gap-3 bg-black/40 p-2 rounded border border-zinc-800/50">
                                                  <div className="text-2xl grayscale">{c.avatar}</div>
                                                  <div>
                                                      <div className="font-bold text-zinc-200 text-xs uppercase">{c.name}</div>
                                                      <div className="text-[9px] text-zinc-600 truncate max-w-[150px]">{c.desc}</div>
                                                  </div>
                                              </div>
                                          ))}
                                          {scriptDetails.characters.length === 0 && <div className="text-zinc-700 text-xs italic">No personnel records found.</div>}
                                      </div>
                                  </div>

                                  <div>
                                      <h3 className="text-[10px] font-black text-red-900 uppercase tracking-widest mb-3 border-b border-red-900/30 pb-1">Intel & Stages</h3>
                                      <div className="space-y-4">
                                          <div>
                                              <div className="text-[9px] text-zinc-500 font-bold mb-1">DOCUMENTS ({scriptDetails.pages.length})</div>
                                              <div className="flex flex-wrap gap-1">
                                                  {scriptDetails.pages.map(p => (
                                                      <span key={p.id} className="bg-zinc-900 text-zinc-400 border border-zinc-800 px-2 py-1 rounded text-[9px] uppercase truncate max-w-[100px]" title={p.title}>{p.title}</span>
                                                  ))}
                                              </div>
                                          </div>
                                          
                                          <div>
                                              <div className="text-[9px] text-zinc-500 font-bold mb-1">EVIDENCE ({scriptDetails.clues.length})</div>
                                              <div className="flex flex-wrap gap-1">
                                                  {scriptDetails.clues.map(c => (
                                                      <span key={c.id} className="bg-zinc-900 text-zinc-400 border border-zinc-800 px-2 py-1 rounded text-[9px] uppercase truncate max-w-[100px]" title={c.name}>{c.name}</span>
                                                  ))}
                                              </div>
                                          </div>

                                          <div>
                                              <div className="text-[9px] text-zinc-500 font-bold mb-1">MISSION FLOW</div>
                                              {scriptDetails.meta.flow ? (
                                                  <div className="space-y-1">
                                                      {JSON.parse(scriptDetails.meta.flow).map((stage, i) => (
                                                          <div key={i} className="flex justify-between items-center text-[9px] bg-zinc-900/50 p-1.5 rounded border border-zinc-800/50">
                                                              <span className="text-zinc-300 font-bold">{i+1}. {stage.name}</span>
                                                              <span className="text-zinc-600 font-mono">{Math.floor(stage.time/60)}m</span>
                                                          </div>
                                                      ))}
                                                  </div>
                                              ) : <div className="text-zinc-700 text-xs italic">No mission parameters defined.</div>}
                                          </div>
                                      </div>
                                  </div>
                              </div>
                          </div>
                      ) : (
                          <div className="h-full flex items-center justify-center flex-col text-zinc-700">
                              <div className="text-6xl mb-4 opacity-20">📂</div>
                              <div className="text-xs uppercase tracking-widest font-black">Select a File to Review</div>
                          </div>
                      )}
                  </div>
              </div>
          </div>
      );
  }

  // --- VIEW: LOBBY ---
  if (view === "LOBBY") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-zinc-950 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-zinc-900 to-black font-serif">
        <div className="max-w-md w-full space-y-8 bg-zinc-900/80 p-8 rounded-lg border border-red-900/30 mystery-shadow backdrop-blur-sm">
          <div className="text-center">
            <h1 
              className="text-5xl font-black text-red-700 tracking-tighter mb-2 uppercase italic"
              style={{ textShadow: '0 2px 0px rgba(0,0,0,0.5), 0 5px 10px rgba(185, 28, 28, 0.6)' }}
            >
              Friend of Larp
            </h1>
            <p className="text-zinc-500 text-xs uppercase tracking-[0.3em]">The truth is buried in the script</p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1">
              <label className="text-[10px] font-black text-red-900/80 uppercase tracking-widest ml-1">Agent Name</label>
              <input 
                className="bg-black/50 border border-zinc-800 text-red-100 p-3 w-full rounded focus:border-red-700 outline-none transition-colors placeholder:text-zinc-700" 
                placeholder="ENTER YOUR ALIAS..." 
                value={playerName} 
                onChange={e => setPlayerName(e.target.value)} 
              />
            </div>
            
            <div className="border-t border-zinc-800 pt-10">
                <h3 className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-10 text-center italic">Archives: Selected Scripts</h3>
                <div className="flex flex-wrap justify-center gap-10">
                    {!scripts && <div className="text-sm text-zinc-600 text-center animate-pulse">Consulting archives...</div>}
                    {scripts?.map((s, idx) => (
                        <div 
                          key={s.id} 
                          onClick={() => createGame(s.id)} 
                          className="group cursor-pointer relative perspective-1000"
                        >
                            {/* Book Spine/Cover */}
                            <div className={`w-36 h-56 bg-zinc-900 border-l-[6px] ${idx % 2 === 0 ? 'border-red-900' : 'border-zinc-700'} rounded-r-md shadow-2xl transition-all duration-500 group-hover:-translate-y-6 group-hover:rotate-[-3deg] group-hover:shadow-[30px_30px_60px_rgba(0,0,0,0.7)] relative overflow-hidden flex flex-col border border-zinc-800/50`}>
                                {/* Page edge effect */}
                                <div className="absolute right-0 top-0 bottom-0 w-[2px] bg-white/5 shadow-[inset_-1px_0_0_rgba(255,255,255,0.1)]" />
                                
                                {/* Cover Texture */}
                                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/leather.png')] opacity-20 pointer-events-none" />
                                <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-transparent pointer-events-none" />
                                
                                <div className="p-4 flex-1 flex flex-col justify-between items-center text-center relative z-10">
                                    <div className={`w-10 h-[1px] ${idx % 2 === 0 ? 'bg-red-900/50' : 'bg-zinc-700/50'}`} />
                                    
                                    <div className="flex flex-col gap-1 w-full">
                                        <span className="font-serif font-black text-zinc-300 group-hover:text-red-500 transition-colors uppercase tracking-tighter text-sm leading-tight break-words px-1">
                                            {s.title}
                                        </span>
                                        <div className="text-[9px] text-zinc-600 font-mono tracking-widest uppercase mb-1">Volume {idx + 1}</div>
                                        <div className="flex flex-col gap-2 mt-3 border-t border-zinc-800/50 pt-3 w-full">
                                            {s.character_count > 0 && (
                                                <div className="flex items-center justify-between px-1">
                                                    <span className="text-[9px] text-zinc-500 uppercase font-black tracking-wider">Operatives</span>
                                                    <span className="text-xs font-black text-red-500">{s.character_count}P</span>
                                                </div>
                                            )}
                                            {s.estimated_duration_minutes > 0 && (
                                                <div className="flex items-center justify-between px-1">
                                                    <span className="text-[9px] text-zinc-500 uppercase font-black tracking-wider">Duration</span>
                                                    <span className="text-xs font-black text-zinc-300">{s.estimated_duration_minutes}m</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    
                                    <div className={`w-10 h-[1px] ${idx % 2 === 0 ? 'bg-red-900/50' : 'bg-zinc-700/50'}`} />
                                </div>
                                
                                {/* Bottom Label */}
                                <div className="h-7 bg-black/40 border-t border-zinc-800/50 flex items-center justify-center relative z-10">
                                    <div className="text-[8px] font-black text-zinc-500 uppercase tracking-[0.2em]">Open Case</div>
                                </div>
                                
                                {/* Gold Corner Accents */}
                                <div className="absolute top-0 right-0 w-4 h-4 border-t border-r border-red-900/20 rounded-tr-md" />
                                <div className="absolute bottom-6 right-0 w-4 h-4 border-b border-r border-red-900/20" />
                            </div>
                            
                            {/* Shadow/Shelf Floor Effect */}
                            <div className="absolute -bottom-4 left-2 right-2 h-2 bg-black/60 blur-md rounded-full group-hover:scale-110 group-hover:bg-black/30 transition-all duration-500" />
                        </div>
                    ))}
                </div>
            </div>

            <div className="border-t border-zinc-800 pt-6">
                <h3 className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-4 text-center italic">Join Ongoing Case</h3>
                <div className="flex gap-2">
                    <input 
                      className="bg-black/50 border border-zinc-800 text-red-500 p-3 flex-1 rounded uppercase font-mono tracking-widest focus:border-red-700 outline-none placeholder:text-zinc-700" 
                      placeholder="CODE" 
                      value={roomCode} 
                      onChange={e => setRoomCode(e.target.value)} 
                    />
                    <button 
                      onClick={joinGame} 
                      className="bg-red-900 hover:bg-red-700 text-zinc-100 px-6 py-2 rounded font-black transition-colors uppercase tracking-widest text-sm"
                    >
                      JOIN
                    </button>
                </div>
            </div>
            
            <div className="pt-6 text-center">
                <button onClick={() => setView("ADMIN")} className="text-[9px] text-zinc-600 hover:text-red-900 transition-colors uppercase tracking-[0.2em]">Archivist Access</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- VIEW: GAME ---
  if (!gameState) return <div className="p-10 text-center">Loading Game State...</div>;

  // PHASE: LOBBY (or Game Started but No Character Selected)
  if (gameState.phase === 'LOBBY' || !gameState.my_character) {
      const script = gameState.script_info;
      let totalDuration = 0;
      try {
          if (script.flow) {
              const flow = JSON.parse(script.flow);
              if (Array.isArray(flow)) {
                  totalDuration = flow.reduce((acc, stage) => acc + (stage.time || 0), 0) / 60;
              }
          }
      } catch (e) {}

      return (
        <div className="min-h-screen bg-zinc-950 font-serif text-zinc-300 p-6">
            <header className="mb-12 text-center relative">
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-px bg-gradient-to-r from-transparent via-red-900 to-transparent" />
                <div className="pt-4 text-[10px] font-black text-red-700 tracking-[0.4em] uppercase">Case File: {activeRoom}</div>
                {gameState.phase === 'GAME' && (
                    <div className="mb-4 bg-red-900 text-white px-4 py-2 rounded inline-block font-black uppercase tracking-widest animate-pulse">
                        ⚠️ Game In Progress - Select Identity to Join
                    </div>
                )}
                <h1 className="text-5xl font-black text-zinc-100 mt-2 uppercase italic tracking-tighter">{script.title}</h1>
                
                <div className="flex justify-center gap-4 mt-4 text-[10px] font-black uppercase tracking-widest">
                    <span className="px-3 py-1 bg-zinc-900 border border-zinc-800 rounded text-zinc-500">現代 / 變格 / 情感</span>
                    <span className="px-3 py-1 bg-zinc-900 border border-zinc-800 rounded text-red-900">難度: 55%</span>
                    <span className="px-3 py-1 bg-zinc-900 border border-zinc-800 rounded text-zinc-500">時長: {Math.round(totalDuration)} 分鐘</span>
                </div>

                <div className="max-w-3xl mx-auto mt-8 p-6 bg-zinc-900/30 border border-zinc-800 rounded relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-1 h-full bg-red-900/50" />
                    <span className="absolute top-2 right-4 text-[8px] font-black text-zinc-700 uppercase tracking-widest">Background Briefing</span>
                    <p className="text-zinc-400 italic text-sm leading-relaxed text-left indent-8">{script.intro}</p>
                </div>
            </header>

            {/* Game Flow Preview in Lobby */}
            {script.flow && (
                <div className="max-w-5xl mx-auto mb-12">
                    <h3 className="text-[10px] font-black text-zinc-600 uppercase mb-4 tracking-[0.2em] text-center italic">Incident Timeline</h3>
                    <div className="flex flex-wrap justify-center gap-3">
                        {JSON.parse(script.flow).map((s, i) => (
                            <div key={i} className="bg-zinc-900/50 p-4 border border-zinc-800 rounded shadow-2xl min-w-[120px] relative overflow-hidden group">
                                <div className="absolute top-0 left-0 w-1 h-full bg-zinc-800 group-hover:bg-red-900 transition-colors" />
                                <div className="text-[8px] font-black text-red-900 mb-1">STAGE {i+1}</div>
                                <div className="text-xs font-bold text-zinc-400 uppercase tracking-tight">{s.name}</div>
                                <div className="text-[10px] text-zinc-600 font-mono mt-2">{s.time > 0 ? `${Math.floor(s.time/60)}:00` : 'OPEN'}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-24">
                {script.characters.map(char => {
                    const takenBy = gameState.players.find(p => p.character_id === char.id);
                    const isMe = takenBy?.id === playerId;
                    return (
                        <div key={char.id} className={`relative group p-6 border-2 transition-all ${isMe ? 'border-red-700 bg-red-950/10' : takenBy ? 'border-zinc-900 bg-zinc-900/50 grayscale opacity-50' : 'border-zinc-800 bg-zinc-900/30 hover:border-zinc-600 shadow-xl'}`}>
                            <div className="flex items-start gap-4">
                                <div className="w-16 h-16 flex items-center justify-center text-5xl bg-black border border-zinc-800 rounded shadow-inner">
                                    {char.avatar}
                                </div>
                                <div className="flex-1">
                                    <h3 className="font-black text-xl text-zinc-200 uppercase tracking-tighter group-hover:text-red-500 transition-colors">{char.name}</h3>
                                    <div className="h-px w-8 bg-zinc-800 my-2 group-hover:w-full transition-all" />
                                    {takenBy && !isMe && <p className="text-[10px] text-red-900 font-black uppercase italic tracking-widest">In Custody: {takenBy.name}</p>}
                                </div>
                            </div>
                            <p className="text-[11px] text-zinc-500 leading-relaxed mb-6 min-h-[44px]">{char.desc}</p>
                            <div className="mt-6">
                                {!takenBy && (
                                    <button 
                                      onClick={() => selectCharacter(char.id)} 
                                      className="w-full py-3 bg-zinc-800 hover:bg-red-900 text-zinc-100 font-black text-[10px] uppercase tracking-[0.2em] transition-all border border-zinc-700 hover:border-red-700 shadow-lg"
                                    >
                                      Assume Alias
                                    </button>
                                )}
                                {isMe && <div className="text-center text-xs font-black text-red-600 uppercase tracking-[0.3em] border border-red-900/50 py-2">Alias Confirmed</div>}
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Global Pages (Rules) in Lobby */}
            {gameState.my_pages && gameState.my_pages.length > 0 && (
                <div className="max-w-4xl mx-auto mb-24 mystery-shadow border border-zinc-800">
                    <div className="flex border-b border-zinc-800 bg-zinc-900/80 overflow-x-auto">
                        {gameState.my_pages.map((page, idx) => (
                            <button 
                                key={page.id} 
                                onClick={() => setActiveTab(idx)}
                                className={`px-6 py-4 text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${activeTab === idx ? 'bg-zinc-800 text-red-500 border-b-2 border-red-700' : 'text-zinc-500 hover:bg-zinc-800/50 hover:text-zinc-300'}`}
                            >
                                {page.title}
                            </button>
                        ))}
                    </div>
                    <div className="bg-aged-paper p-8 min-h-[400px] shadow-inner text-zinc-900 prose prose-sm max-w-none">
                        <div dangerouslySetInnerHTML={{__html: fixHtmlUrls(gameState.my_pages[activeTab]?.content)}} />
                    </div>
                </div>
            )}

            <div className="fixed bottom-0 left-0 w-full bg-black/90 backdrop-blur-md p-6 border-t border-red-950 flex justify-between items-center z-50">
                <div className="flex flex-col">
                    <span className="text-[10px] font-black text-zinc-600 uppercase tracking-widest">Active Operatives</span>
                    <span className="text-xl font-black text-zinc-400 italic">{gameState.players.length} / {script.characters.length} Joined</span>
                </div>
                {gameState.is_host && (
                    <button 
                      onClick={startGame} 
                      className="bg-red-900 hover:bg-red-700 text-zinc-100 px-12 py-4 rounded font-black shadow-2xl transition-all uppercase tracking-[0.2em] border border-red-600 animate-pulse-red"
                    >
                      SEAL THE CASE
                    </button>
                )}
            </div>
        </div>
      );
  }

  // PHASE: GAME
  const myCharName = gameState.script_info.characters.find(c => c.id === gameState.my_character)?.name;
  const flow = gameState.script_info.flow ? JSON.parse(gameState.script_info.flow) : [];
  const currentStage = flow[gameState.current_stage] || null;

  return (
    <div className="min-h-screen bg-zinc-950 font-serif pb-32 text-zinc-300">
      <header className="bg-black/90 backdrop-blur-md border-b border-red-950 p-4 flex flex-wrap gap-4 justify-between items-center shadow-2xl sticky top-0 z-50">
        <div className="flex gap-6 items-center">
            <div className="border-r border-zinc-800 pr-6">
                <div className="text-xs text-zinc-600 font-black uppercase tracking-[0.3em]">Room {activeRoom}</div>
                <div className="font-black text-red-700 text-sm italic tracking-tighter uppercase">{gameState.phase}</div>
            </div>
            {currentStage && (
                <div className="pl-4">
                    <div className="text-[10px] text-zinc-500 font-black uppercase tracking-widest">Active Stage</div>
                    <div className="text-sm font-black text-zinc-100 flex items-center gap-3 uppercase tracking-tight">
                        {currentStage.name}
                        {gameState.is_host && gameState.current_stage < flow.length - 1 && (
                            <button 
                                onClick={nextStage}
                                className="bg-red-900 hover:bg-red-700 text-white px-3 py-1 rounded text-[9px] font-black uppercase transition-all border border-red-600 shadow-lg"
                            >
                                Advance →
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>

        {currentStage?.action && (
            <div className="hidden lg:block flex-1 max-w-xl bg-zinc-900/50 p-3 rounded border border-zinc-800 relative overflow-hidden group">
                <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-red-900 to-transparent opacity-50" />
                <div className="text-[10px] text-red-900 font-black uppercase tracking-widest mb-1">Required Action</div>
                <div className="text-sm text-zinc-400 italic">"{currentStage.action}"</div>
            </div>
        )}

        <div className="flex gap-6 items-center">
            <button 
                onClick={gameState.is_host ? handleClose : handleLeave}
                className="text-[9px] font-black uppercase tracking-widest text-zinc-600 hover:text-red-500 border border-zinc-800 hover:border-red-900 px-3 py-1 rounded transition-all"
            >
                {gameState.is_host ? 'Close Room' : 'Leave'}
            </button>

            <Timer 
                endTime={gameState.timer_end} 
                isHost={gameState.is_host} 
                onSetTimer={setTimer} 
            />

            <div className="text-right border-l border-zinc-800 pl-6">
                <div className="text-[10px] font-black text-zinc-600 uppercase tracking-widest">Energy</div>
                <div className="text-2xl font-black text-red-700 italic leading-none">{gameState.ap}</div>
            </div>
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1600px] mx-auto flex flex-col lg:flex-row gap-4 lg:gap-8 h-[calc(100vh-180px)] lg:h-[calc(100vh-140px)]">
        
        {/* Mobile Tab Switcher */}
        <div className="lg:hidden flex gap-2 shrink-0">
            <button 
                onClick={() => setMobileTab("script")} 
                className={`flex-1 py-3 rounded text-xs font-black uppercase tracking-widest border transition-all ${mobileTab === 'script' ? 'bg-zinc-800 border-red-700 text-red-500' : 'bg-zinc-900 border-zinc-800 text-zinc-500'}`}
            >
                Script & Actions
            </button>
            <button 
                onClick={() => setMobileTab("evidence")} 
                className={`flex-1 py-3 rounded text-xs font-black uppercase tracking-widest border transition-all ${mobileTab === 'evidence' ? 'bg-zinc-800 border-red-700 text-red-500' : 'bg-zinc-900 border-zinc-800 text-zinc-500'}`}
            >
                Evidence
            </button>
        </div>

        {/* Left Column: Script Reader (Aged Paper) */}
        <div className={`${mobileTab === 'script' ? 'flex' : 'hidden'} lg:flex w-full lg:w-3/5 bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden flex-col h-full mystery-shadow`}>
            <div className="flex border-b border-zinc-800 bg-black/50 overflow-x-auto shrink-0">
                <button 
                    onClick={() => setActiveTab("briefing")}
                    className={`px-6 py-4 text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${activeTab === "briefing" ? 'bg-zinc-800 text-red-500 border-b-2 border-red-700' : 'text-zinc-500 hover:bg-zinc-800/50 hover:text-zinc-300'}`}
                >
                    階段指令
                </button>
                {(currentStage?.name?.includes("VOTING") || currentStage?.name?.includes("投票") || currentStage?.name?.includes("選舉")) && (
                    <button 
                        onClick={() => setActiveTab("voting")}
                        className={`px-6 py-4 text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${activeTab === "voting" ? 'bg-zinc-800 text-red-500 border-b-2 border-red-700' : 'text-zinc-500 hover:bg-zinc-800/50 hover:text-zinc-300'}`}
                    >
                        投票
                    </button>
                )}
                {gameState.my_pages?.map((page, idx) => (
                    <button 
                        key={page.id} 
                        onClick={() => setActiveTab(idx)}
                        className={`px-6 py-4 text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${activeTab === idx ? 'bg-zinc-800 text-red-500 border-b-2 border-red-700' : 'text-zinc-500 hover:bg-zinc-800/50 hover:text-zinc-300'}`}
                    >
                        {page.title}
                    </button>
                ))}
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-4 px-4 py-1.5 bg-zinc-800/50 border-b border-zinc-700 text-[9px] font-black uppercase tracking-widest shrink-0 overflow-x-auto no-scrollbar">
                <span className="text-zinc-500 whitespace-nowrap">View Zoom:</span>
                <div className="flex items-center gap-2">
                    <button onClick={() => setScriptZoom(z => Math.max(0.1, z - 0.1))} className="bg-zinc-900 border border-zinc-700 px-2 py-0.5 rounded hover:text-white hover:border-zinc-500 transition-colors">OUT -</button>
                    <span className="min-w-[40px] text-center text-red-500">{Math.round(scriptZoom * 100)}%</span>
                    <button onClick={() => setScriptZoom(z => Math.min(3, z + 0.1))} className="bg-zinc-900 border border-zinc-700 px-2 py-0.5 rounded hover:text-white hover:border-zinc-500 transition-colors">IN +</button>
                    <button onClick={() => setScriptZoom(1)} className="ml-2 text-zinc-500 hover:text-white underline underline-offset-2">Reset</button>
                </div>
            </div>
            <div className="flex-1 overflow-y-auto bg-aged-paper relative">
                {activeTab === "briefing" ? (
                    <div className="p-8 animate-in fade-in duration-500 prose prose-red max-w-none">
                        <div className="text-[10px] font-black text-red-900 uppercase tracking-[0.3em] mb-2">Stage Instructions</div>
                        <h2 className="text-3xl font-black text-zinc-900 mb-6 uppercase italic tracking-tighter border-b border-zinc-300 pb-2">{currentStage?.name}</h2>
                        <div className="space-y-4 not-prose">
                            <div className="p-6 bg-white/50 rounded shadow-inner border border-zinc-200">
                                <div className="text-[8px] font-black text-zinc-400 uppercase tracking-widest mb-2">Action Required</div>
                                <p className="text-xl text-zinc-800 leading-relaxed font-medium">
                                    {currentStage?.action}
                                </p>
                            </div>
                            {currentStage?.rules && (
                                <div className="p-6 bg-red-50/30 rounded border border-red-100">
                                    <div className="text-[8px] font-black text-red-900/50 uppercase tracking-widest mb-2">Stage Rules</div>
                                    <p className="text-sm text-red-900 leading-relaxed italic">
                                        {currentStage.rules}
                                    </p>
                                </div>
                            )}
                        </div>
                        <div className="mt-8 text-center not-prose">
                            <button 
                                onClick={() => speakCantonese(`指令內容：${currentStage?.action}`)}
                                className="text-[10px] bg-zinc-900 text-zinc-100 px-6 py-2 rounded-full font-black uppercase tracking-widest hover:bg-red-900 transition-all"
                            >
                                🔊 重新播放
                            </button>
                        </div>
                    </div>
                ) : activeTab === "voting" ? (
                    <div className="bg-zinc-950/95 min-h-full backdrop-blur-sm">
                        {(() => {
                            const timeLeft = gameState.timer_end ? Math.max(0, Math.floor(gameState.timer_end - (Date.now() / 1000))) : null;
                            const votingFinished = (!gameState.timer_end && gameState.votes.length > 0) || (gameState.timer_end && timeLeft === 0);
                            
                            if (votingFinished) {
                                const sortedPlayers = [...gameState.players].filter(p => p.character_id).sort((a, b) => {
                                    const votesA = gameState.votes.filter(v => v.target_id === a.id).length;
                                    const votesB = gameState.votes.filter(v => v.target_id === b.id).length;
                                    return votesB - votesA;
                                });
                                const topVoteCount = gameState.votes.filter(v => v.target_id === sortedPlayers[0]?.id).length;

                                return (
                                    <div className="p-8 flex flex-col items-center justify-center">
                                        <div className="text-center mb-12 relative animate-in fade-in zoom-in duration-500">
                                            <div className="w-24 h-px bg-red-900 mx-auto mb-4" />
                                            <h2 className="text-5xl font-black text-red-600 uppercase tracking-tighter italic">Voting Closed</h2>
                                            <p className="text-zinc-500 text-xs uppercase tracking-[0.3em] mt-2">The Results Are In</p>
                                        </div>

                                        <div className="w-full max-w-2xl space-y-4">
                                            {sortedPlayers.map((p, idx) => {
                                                const char = gameState.script_info.characters.find(c => c.id === p.character_id);
                                                const voteCount = gameState.votes.filter(v => v.target_id === p.id).length;
                                                const isWinner = voteCount === topVoteCount && voteCount > 0;
                                                
                                                return (
                                                    <div key={p.id} className={`flex items-center gap-6 p-4 border-b ${isWinner ? 'border-red-600 bg-red-950/20' : 'border-zinc-800'}`}>
                                                        <div className="text-2xl font-black text-zinc-700 w-8">{idx + 1}</div>
                                                        <div className="text-4xl grayscale opacity-80">{char?.avatar}</div>
                                                        <div className="flex-1">
                                                            <div className={`font-black uppercase tracking-tight text-xl ${isWinner ? 'text-red-500' : 'text-zinc-400'}`}>{char?.name}</div>
                                                            <div className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest">{p.name}</div>
                                                        </div>
                                                        <div className="text-right">
                                                            <div className={`text-3xl font-black italic ${isWinner ? 'text-white' : 'text-zinc-700'}`}>{voteCount}</div>
                                                            <div className="text-[8px] font-black text-zinc-800 uppercase tracking-widest">Votes</div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {gameState.is_host && (
                                            <div className="mt-12">
                                                <button 
                                                    onClick={handleRevote}
                                                    className="bg-zinc-800 border border-zinc-700 hover:border-red-500 hover:text-red-500 text-zinc-400 px-8 py-3 rounded font-black uppercase tracking-[0.2em] transition-all shadow-xl"
                                                >
                                                    Trigger Revote
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                );
                            }

                            return (
                                <div className="p-8">
                                    <div className="text-center mb-12 relative">
                                        <div className="w-24 h-px bg-red-900 mx-auto mb-4" />
                                        <h2 className="text-4xl font-black text-red-700 uppercase tracking-tighter italic">The Final Verdict</h2>
                                        <p className="text-zinc-500 text-xs uppercase tracking-[0.3em] mt-2">Identify the Culprit</p>
                                    </div>
                                    
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-4xl mx-auto">
                                        {gameState.players.filter(p => p.character_id).map(p => {
                                            const char = gameState.script_info.characters.find(c => c.id === p.character_id);
                                            const myVote = gameState.votes?.find(v => v.voter_id === playerId);
                                            const voteCount = gameState.votes?.filter(v => v.target_id === p.id).length || 0;
                                            const isSelected = myVote?.target_id === p.id;

                                            return (
                                                <div key={p.id} 
                                                    onClick={() => castVote(p.id)}
                                                    className={`p-6 border-2 cursor-pointer transition-all relative overflow-hidden group ${isSelected ? 'border-red-700 bg-red-950/20 shadow-[0_0_30px_rgba(153,27,27,0.3)]' : 'border-zinc-800 bg-black/40 hover:border-red-900'}`}>
                                                    <div className="flex items-center gap-6">
                                                        <div className="w-16 h-16 flex items-center justify-center text-5xl bg-zinc-900 border border-zinc-800 rounded grayscale group-hover:grayscale-0 transition-all">
                                                            {char?.avatar || '👤'}
                                                        </div>
                                                        <div className="flex-1">
                                                            <div className="font-black text-xl text-zinc-100 uppercase tracking-tighter">{char?.name || p.name}</div>
                                                            <div className="text-[10px] text-zinc-500 font-black uppercase tracking-widest italic">{p.name}</div>
                                                        </div>
                                                        <div className="text-right border-l border-zinc-800 pl-6">
                                                            <div className="text-3xl font-black text-red-700 italic">{voteCount}</div>
                                                            <div className="text-[8px] font-black text-zinc-600 uppercase tracking-widest">Votes</div>
                                                        </div>
                                                    </div>
                                                    {isSelected && (
                                                        <div className="absolute bottom-0 right-0 bg-red-700 text-white text-[8px] font-black uppercase px-3 py-1 tracking-widest">Primary Suspect</div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                ) : gameState.my_pages && gameState.my_pages[activeTab] ? (
                    <div className="h-full w-full overflow-auto">
                        <div 
                            style={{ 
                                transform: `scale(${scriptZoom})`, 
                                transformOrigin: 'top left', 
                                width: `${100 / scriptZoom}%`, 
                                height: `${100 / scriptZoom}%`,
                                transition: 'transform 0.2s ease-out'
                            }} 
                            dangerouslySetInnerHTML={{__html: fixHtmlUrls(gameState.my_pages[activeTab].content)}} 
                        />
                    </div>
                ) : (
                    <div className="text-zinc-600 italic text-center py-20 uppercase tracking-widest font-black opacity-20">Classified Information</div>
                )}
</div>
        </div>

        {/* Right Column: Evidence Board */}
        <div className={`${mobileTab === 'evidence' ? 'flex' : 'hidden'} lg:flex w-full lg:w-2/5 flex-col gap-8 h-full overflow-y-auto pr-2`}>
            <div>
                {(currentStage?.name?.includes("INVESTIGATION") || currentStage?.name?.includes("搜查") || currentStage?.name?.includes("搜證") || currentStage?.name?.includes("搜证")) && (
                    <div className="mb-10 animate-in fade-in slide-in-from-right duration-500">
                        <h3 className="text-[10px] font-black text-red-900 uppercase mb-4 tracking-[0.3em] flex items-center gap-2">
                            <span className="w-8 h-px bg-red-900" /> Investigate Locations
                        </h3>
                        <div className="flex flex-wrap gap-3">
                            {gameState.locations?.map(loc => (
                                <button 
                                  key={loc} 
                                  onClick={() => investigate(loc)} 
                                  className="bg-zinc-900 border border-zinc-800 text-zinc-400 px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest hover:border-red-700 hover:text-red-500 transition-all shadow-xl"
                                >
                                    🔍 {loc}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <h3 className="text-[10px] font-black text-zinc-600 uppercase mb-4 tracking-[0.3em] flex items-center gap-2">
                    <span className="w-8 h-px bg-zinc-800" /> Evidence File
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-20">
                    {gameState.clues.map(c => (
                        <div key={c.clue_id} className="bg-zinc-900 p-4 border border-zinc-800 shadow-2xl relative group overflow-hidden">
                            <div className="absolute top-0 right-0">
                                {c.is_public ? (
                                    <span className="text-[7px] bg-red-900 text-white px-2 py-1 font-black uppercase tracking-widest">Public Knowledge</span>
                                ) : (
                                    <span className="text-[7px] bg-zinc-800 text-zinc-500 px-2 py-1 font-black uppercase tracking-widest">Private File</span>
                                )}
                            </div>
                            
                            <div className="mb-3">
                                <div className="text-[10px] text-zinc-600 uppercase tracking-tighter mb-1 italic">Clue Entry</div>
                                <div className="font-black text-lg text-zinc-200 uppercase tracking-tight leading-tight group-hover:text-red-500 transition-colors">{c.name}</div>
                            </div>
                            
                            {/* Clue Content: Image or Text */}
                            {c.content.startsWith('IMAGE:') ? (
                                <div 
                                    className="relative aspect-video mb-4 bg-black border border-zinc-800 group-hover:border-red-900/50 transition-all overflow-hidden cursor-zoom-in group/img"
                                    onClick={() => setSelectedImage(`https://${window.location.hostname}:8000/upload/${c.content.replace('IMAGE:', '').replace(/^\//, '')}`)}
                                >
                                    <img 
                                        src={`https://${window.location.hostname}:8000/upload/${c.content.replace('IMAGE:', '').replace(/^\//, '')}`} 
                                        className="w-full h-full object-cover grayscale opacity-80 group-hover/img:grayscale-0 group-hover/img:opacity-100 transition-all duration-500"
                                    />
                                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover/img:opacity-100 transition-opacity">
                                        <span className="bg-red-900/90 text-white text-[10px] font-black uppercase tracking-[0.2em] px-3 py-1.5 rounded shadow-2xl border border-red-600">
                                            🔍 Tap to Enlarge
                                        </span>
                                    </div>
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent opacity-60 pointer-events-none" />
                                </div>
                            ) : (
                                <div className="text-sm text-zinc-500 mb-4 italic leading-relaxed">"{c.content}"</div>
                            )}
                            
                            <div className="flex justify-between items-center border-t border-zinc-800/50 pt-3">
                                <div className="text-[9px] text-zinc-600 font-black uppercase tracking-widest">{c.location}</div>
                                {!c.is_public && c.owner_id === playerId && (
                                    <button 
                                        onClick={() => discloseClue(c.clue_id)}
                                        className="text-[8px] bg-zinc-800 hover:bg-red-900 text-zinc-400 hover:text-white px-3 py-1 rounded font-black uppercase tracking-widest transition-all border border-zinc-700"
                                    >
                                        Disclose
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
      </main>
      
      {/* Chat Bar */}
      {/* Dynamic Chat Bar */}
      {isChatMinimized ? (
        <button 
          onClick={() => setIsChatMinimized(false)}
          className="fixed bottom-6 right-6 w-14 h-14 bg-red-900 text-white rounded-full shadow-2xl flex items-center justify-center text-2xl z-[70] hover:bg-red-700 transition-all hover:scale-110 border border-red-600 animate-in zoom-in"
        >
          💬
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-white text-red-900 text-[10px] font-black w-6 h-6 rounded-full flex items-center justify-center border-2 border-red-900 shadow-lg">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      ) : (
        <div 
          style={{ height: isMobile ? '60vh' : `${chatHeight}px` }}
          className="fixed bottom-0 left-0 w-full bg-black/95 backdrop-blur-xl border-t border-red-950 shadow-[0_-10px_40px_rgba(0,0,0,0.8)] z-[60] flex flex-col animate-in slide-in-from-bottom duration-300"
        >
          {/* Resize Handle - Desktop Only */}
          {!isMobile && (
            <div 
                className="h-1.5 w-full bg-zinc-900/50 hover:bg-red-900/50 cursor-ns-resize flex items-center justify-center group transition-colors"
                onMouseDown={(e) => {
                const startY = e.clientY;
                const startHeight = chatHeight;
                const onMouseMove = (moveEvent) => {
                    const newHeight = Math.max(150, Math.min(window.innerHeight * 0.7, startHeight + (startY - moveEvent.clientY)));
                    setChatHeight(newHeight);
                };
                const onMouseUp = () => {
                    document.removeEventListener('mousemove', onMouseMove);
                    document.removeEventListener('mouseup', onMouseUp);
                };
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
                }}
            >
                <div className="w-12 h-1 bg-zinc-800 rounded-full group-hover:bg-red-700/50 transition-colors" />
            </div>
          )}

          <div className="p-3 flex-1 flex flex-col overflow-hidden">
            {/* Header / Minimize Button */}
            <div className="flex justify-between items-center mb-2 px-1">
                <div className="text-[8px] font-black text-zinc-600 uppercase tracking-widest flex items-center gap-2">
                    <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" /> Secure Communications
                </div>
                <button 
                  onClick={() => setIsChatMinimized(true)}
                  className="text-zinc-500 hover:text-white text-xs p-1"
                >
                  ▼ Minimize
                </button>
            </div>

            {/* Channel Selector */}
            <div className="flex gap-2 mb-3 overflow-x-auto pb-1 no-scrollbar shrink-0">
                <button 
                  onClick={() => setActiveTeamId(null)}
                  className={`px-3 py-1 rounded text-[8px] font-black uppercase tracking-[0.2em] transition-all border ${activeTeamId === null ? 'bg-red-900 text-white border-red-600 shadow-[0_0_15px_rgba(153,27,27,0.4)]' : 'bg-zinc-900 text-zinc-500 border-zinc-800 hover:border-zinc-600'}`}
                >
                  🌍 BROADCAST
                </button>
                {gameState.my_teams?.map(t => (
                    <div key={t.id} className="flex items-center group">
                        <button 
                          onClick={() => setActiveTeamId(t.id)}
                          className={`px-3 py-1 rounded-l text-[8px] font-black uppercase tracking-[0.2em] transition-all border ${activeTeamId === t.id ? 'bg-zinc-800 text-red-500 border-red-900 border-r-0 shadow-inner' : 'bg-zinc-900 text-zinc-500 border-zinc-800 border-r-0 hover:text-zinc-300'}`}
                        >
                          🕵️ {t.name}
                        </button>
                        <button 
                          onClick={() => inviteToTeam(t.id)}
                          className={`px-2 py-1 rounded-r border transition-all ${activeTeamId === t.id ? 'bg-zinc-800 border-red-900 text-red-500' : 'bg-zinc-900 border-zinc-800 text-zinc-600 hover:text-zinc-300'}`}
                        >
                          +
                        </button>
                    </div>
                ))}
                <button 
                  onClick={createTeam}
                  className="px-3 py-1 rounded border border-dashed border-zinc-700 text-zinc-600 hover:border-zinc-500 text-[8px] font-black uppercase tracking-widest transition-all"
                >
                  + NEW CHANNEL
                </button>
            </div>

            <div className="flex-1 overflow-y-auto mb-3 bg-black/40 rounded border border-zinc-800/50 p-3 text-xs font-mono">
                {gameState.messages?.map(m => {
                    const sender = gameState.players.find(p => p.id === m.sender_id);
                    const charName = gameState.script_info.characters.find(c => c.id === sender?.character_id)?.name;
                    return (
                      <div key={m.id} className={`mb-2 animate-in fade-in slide-in-from-left duration-300 ${m.team_id ? 'border-l-2 border-red-900 pl-3 bg-red-950/5' : 'pl-3'}`}>
                          <span className={`font-black uppercase tracking-tighter text-[10px] ${m.sender_name ? 'text-zinc-400' : 'text-red-700'}`}>
                              {m.team_id && <span className="text-[8px] bg-red-900 text-white px-1 rounded mr-2 italic tracking-widest font-black">SECURE</span>}
                              {m.sender_name || 'CENTRAL'}{charName ? ` [${charName}]` : ''}: 
                          </span>
                          <div className={`mt-0.5 ${m.sender_name ? 'text-zinc-300' : 'text-red-500 italic font-bold'}`}>
                              {m.type === 'audio' ? (
                                  <div className="mt-2 group">
                                      <audio controls src={`https://${window.location.hostname}:8000/upload/${m.audio_path.replace(/^\//, '')}`} className="h-8 opacity-60 hover:opacity-100 transition-opacity" />
                                      {m.transcription ? (
                                          <div className="text-[10px] text-zinc-500 mt-1 italic font-mono border-l-2 border-zinc-700 pl-2 ml-1 animate-pulse-once">
                                              {m.transcription}
                                          </div>
                                      ) : (
                                          <div className="text-[8px] text-zinc-700 mt-1 italic pl-2 ml-1 opacity-50">
                                              [Intelligence Processing...]
                                          </div>
                                      )}
                                  </div>
                              ) : m.content}
                          </div>
                      </div>
                    );
                })}
            </div>
            
            <div className="flex gap-3 items-center shrink-0">
                <div className="flex-1 relative">
                    <input 
                      className={`w-full bg-zinc-900 border border-zinc-800 text-zinc-200 p-2.5 rounded-full text-sm outline-none transition-all placeholder:text-zinc-700 focus:border-red-900/50 focus:ring-1 focus:ring-red-900/20 ${activeTeamId ? 'border-red-900/30' : ''}`} 
                      placeholder={activeTeamId ? "TRANSMIT SECURE DATA..." : "TRANSMIT TO ALL..."} 
                      value={chatInput} 
                      onChange={e => setChatInput(e.target.value)} 
                      onKeyDown={e => e.key === 'Enter' && sendText()} 
                    />
                </div>
                <button 
                  onClick={isRecording ? stopRecording : startRecording}
                  className={`p-2.5 rounded-full transition-all border ${isRecording ? 'bg-red-700 border-red-500 animate-pulse scale-110 shadow-[0_0_20px_rgba(153,27,27,0.6)]' : 'bg-zinc-800 border-zinc-700 hover:border-red-900 text-zinc-400 hover:text-red-500'}`}
                  title="Voice Transmission"
                >
                  {isRecording ? '🛑' : '🎤'}
                </button>
                <button 
                  onClick={sendText} 
                  className="bg-red-900 hover:bg-red-700 text-white px-6 py-2.5 rounded-full font-black text-[10px] uppercase tracking-[0.2em] transition-all shadow-xl active:scale-95 border border-red-600"
                >
                  SEND
                </button>
            </div>
          </div>
        </div>
      )}

      {/* Evidence Image Modal */}
      {selectedImage && (
          <div 
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300"
            onClick={() => setSelectedImage(null)}
          >
              <button 
                className="absolute top-6 right-6 text-white text-4xl hover:text-red-500 transition-colors z-[110]"
                onClick={() => setSelectedImage(null)}
              >
                ×
              </button>
              <img 
                src={selectedImage} 
                className="max-w-full max-h-full object-contain shadow-2xl rounded border border-zinc-800 animate-in zoom-in duration-300"
                onClick={(e) => e.stopPropagation()}
              />
              <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-zinc-500 text-[10px] uppercase tracking-widest font-black">
                Click anywhere to close
              </div>
          </div>
      )}

    </div>
  );
}

function Timer({ endTime, isHost, onSetTimer }) {
  const [timeLeft, setTimeLeft] = useState(null);

  useEffect(() => {
    if (!endTime) {
      setTimeLeft(null);
      return;
    }

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor(endTime - (Date.now() / 1000)));
      setTimeLeft(remaining);
      if (remaining === 0) clearInterval(interval);
    }, 1000);

    return () => clearInterval(interval);
  }, [endTime]);

  if (!endTime && !isHost) return null;

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className={`flex items-center gap-4 p-3 rounded border transition-all ${timeLeft === 0 ? 'bg-red-950/30 border-red-500 animate-pulse-red shadow-[0_0_20px_rgba(153,27,27,0.2)]' : 'bg-black/40 border-zinc-800'}`}>
      <div className="text-[10px] font-black text-zinc-600 uppercase tracking-[0.3em]">Chronometer</div>
      {timeLeft !== null && (
        <div className={`timer-value text-xl font-mono font-black tracking-tighter ${timeLeft <= 60 ? 'text-red-600' : 'text-zinc-300'}`}>
          {timeLeft === 0 ? "EXPIRED" : formatTime(timeLeft)}
        </div>
      )}
      {isHost && (
        <div className="flex gap-2 ml-2 border-l border-zinc-800 pl-4">
          {[5, 15, 30].map(m => (
            <button 
              key={m} 
              onClick={() => onSetTimer(m * 60)}
              className="text-[8px] bg-zinc-900 border border-zinc-800 px-2 py-1 rounded hover:border-red-900 hover:text-red-500 text-zinc-500 font-black uppercase transition-all"
            >
              +{m}m
            </button>
          ))}
          {endTime && (
            <button 
              onClick={() => onSetTimer(null)}
              className="text-[8px] bg-red-950/50 border border-red-900 text-red-500 px-2 py-1 rounded hover:bg-red-900 hover:text-white font-black uppercase transition-all"
            >
              CLR
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
