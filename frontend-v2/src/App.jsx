import React, { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Ghost, Users, BookOpen, Search, Vote, Clock, LogOut, 
  ChevronRight, MessageSquare, Mic, Map, Shield, 
  Trash2, Play, Settings, Info, Hash, Loader2, ZoomIn, ZoomOut, RotateCcw, Globe
} from 'lucide-react';

const API_BASE = `https://${window.location.hostname}:8010/api`;
const fetcher = url => axios.get(url).then(res => res.data);

// helper for local storage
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
    const cantoneseVoice = voices.find(v => v.lang === 'zh-HK') || 
                           voices.find(v => v.lang === 'zh-MO') ||
                           voices.find(v => v.name.includes('Hong Kong')) ||
                           voices.find(v => v.name.includes('Cantonese'));
    if (cantoneseVoice) utterance.voice = cantoneseVoice;
    utterance.lang = 'zh-HK';
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  };
  if (window.speechSynthesis.getVoices().length === 0) window.speechSynthesis.onvoiceschanged = performSpeech;
  else performSpeech();
};

const fixHtmlUrls = (html) => {
  if (!html) return "";
  const backendBase = `https://${window.location.hostname}:8010`;
  return html.replace(/(src|href)=(['"])\/upload\//g, `$1=$2${backendBase}/upload/`);
};

// --- Components ---

function Timer({ endTime, isHost, onSetTimer }) {
  const [timeLeft, setTimeLeft] = useState(0);

  useEffect(() => {
    if (!endTime) { setTimeLeft(0); return; }
    const interval = setInterval(() => {
      const now = Date.now() / 1000;
      const diff = Math.max(0, Math.floor(endTime - now));
      setTimeLeft(diff);
      if (diff <= 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [endTime]);

  const format = (s) => `${Math.floor(s/60)}:${String(s%60).padStart(2, '0')}`;

  return (
    <div className={`flex items-center gap-3 px-4 py-2 rounded-xl border transition-all ${timeLeft > 0 ? 'bg-red-950/20 border-red-900 text-red-500' : 'bg-zinc-900 border-zinc-800 text-zinc-600'}`}>
      <Clock className={`w-4 h-4 ${timeLeft > 0 ? 'animate-pulse' : ''}`} />
      <span className="font-mono text-lg font-bold tracking-widest">{format(timeLeft)}</span>
      {isHost && (
        <button onClick={() => onSetTimer(prompt("Duration in minutes:") * 60)} className="ml-2 opacity-50 hover:opacity-100">
          <Settings className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

// --- Main App ---

function App() {
  const [view, setView] = usePersistentState("jubensha_v2_view", "LOBBY");
  const [roomCode, setRoomCode] = useState("");
  const [playerName, setPlayerName] = usePersistentState("jubensha_v2_name", "");
  const [playerId, setPlayerId] = usePersistentState("jubensha_v2_pid", null);
  const [activeRoom, setActiveRoom] = usePersistentState("jubensha_v2_room", null);
  
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [activeTab, setActiveTab] = useState("briefing");
  const [activeTeamId, setActiveTeamId] = useState(null);
  const [chatInput, setChatInput] = useState("");
  const [scriptZoom, setScriptZoom] = useState(1);
  const [mobileMode, setMobileMode] = useState("content"); // content, evidence, chat
  const [lastSeenStage, setLastSeenStage] = useState(-1);

  // Audio state
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const [showTeamModal, setShowTeamModal] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [lastFoundClue, setLastFoundClue] = useState(null);

  const { data: scripts } = useSWR(view === "LOBBY" ? `${API_BASE}/scripts` : null, fetcher);
  
  const { data: gameState, error: gameError } = useSWR(
    playerId && activeRoom ? `${API_BASE}/state/${activeRoom}?player_id=${playerId}` : null,
    fetcher, { refreshInterval: 2000 }
  );

  const flow = gameState?.script_info?.flow ? JSON.parse(gameState.script_info.flow) : [];
  const currentStage = flow[gameState?.current_stage] || null;

  // Audio processing
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => audioChunksRef.current.push(e.data);
      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const formData = new FormData();
        formData.append('file', blob, 'audio.webm');
        await axios.post(`${API_BASE}/upload_audio?room_code=${activeRoom}&sender_id=${playerId}${activeTeamId ? `&team_id=${activeTeamId}` : ''}`, formData);
        stream.getTracks().forEach(t => t.stop());
      };
      recorder.start();
      setIsRecording(true);
    } catch (e) { alert("Mic error."); }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) mediaRecorderRef.current.stop();
    setIsRecording(false);
  };

  const setTimer = async (seconds) => {
    await axios.post(`${API_BASE}/timer`, { room_code: activeRoom, player_id: playerId, duration_seconds: seconds });
  };

  const investigate = async (loc) => {
    await axios.post(`${API_BASE}/search`, { room_code: activeRoom, player_id: playerId, location: loc });
  };

  // Stage automation
  useEffect(() => {
    if (gameState && gameState.current_stage !== lastSeenStage) {
      const flow = gameState.script_info.flow ? JSON.parse(gameState.script_info.flow) : [];
      const current = flow[gameState.current_stage];
      if (current && lastSeenStage !== -1) {
        if (current.name.includes("投票")) setActiveTab("voting");
        else setActiveTab("briefing");
        speakCantonese(`進入階段：${current.name}`);
      }
      setLastSeenStage(gameState.current_stage);
    }
  }, [gameState?.current_stage]);

  const changeView = (v) => {
    setIsTransitioning(true);
    setTimeout(() => { setView(v); setIsTransitioning(false); }, 1200);
  };

  const createGame = async (sid) => {
    if (!playerName) return alert("Enter alias.");
    const res = await axios.post(`${API_BASE}/rooms`, { script_id: sid, host_name: playerName });
    setPlayerId(res.data.player_id);
    setActiveRoom(res.data.room_code);
    changeView("GAME");
  };

  const joinGame = async () => {
    if (!playerName || !roomCode) return;
    const res = await axios.post(`${API_BASE}/join`, { room_code: roomCode.toUpperCase(), player_name: playerName });
    setPlayerId(res.data.player_id);
    setActiveRoom(res.data.room_code);
    changeView("GAME");
  };

  const selectCharacter = async (cid) => {
    await axios.post(`${API_BASE}/character`, { room_code: activeRoom, player_id: playerId, character_id: cid });
  };

  const startGame = async () => {
    await axios.post(`${API_BASE}/start`, { room_code: activeRoom, player_id: playerId });
  };

  const nextStage = async () => {
    await axios.post(`${API_BASE}/rooms/next`, { room_code: activeRoom, player_id: playerId });
  };

  const sendChat = async () => {
    if (!chatInput.trim()) return;
    await axios.post(`${API_BASE}/send_text`, { room_code: activeRoom, sender_id: playerId, content: chatInput, team_id: activeTeamId });
    setChatInput("");
  };

  const handleVote = async (tid) => {
    await axios.post(`${API_BASE}/vote`, { room_code: activeRoom, voter_id: playerId, target_id: tid });
  };

  const createTeam = async () => {
    if (!newTeamName.trim()) return;
    const res = await axios.post(`${API_BASE}/teams`, { room_code: activeRoom, player_id: playerId, name: newTeamName });
    setActiveTeamId(res.data.id);
    setNewTeamName("");
    setShowTeamModal(false);
  };

  const discloseClue = async (cid) => {
    try {
      await axios.post(`${API_BASE}/disclose`, { room_code: activeRoom, player_id: playerId, clue_id: cid });
      // Show success feedback
      alert('线索已公开！');
    } catch (e) {
      console.error('Failed to disclose clue:', e);
      alert('公开失败: ' + (e.response?.data?.detail || e.message));
    }
  };

  return (
    <div className="min-h-screen bg-noir-black text-zinc-300 font-serif selection:bg-red-900/40">
      
      {/* 🎬 Scene Transition */}
      <AnimatePresence>
        {isTransitioning && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center">
            <div className="w-64 h-[1px] bg-red-900/30 relative overflow-hidden mb-4">
              <motion.div animate={{ left: ['-100%', '100%'] }} transition={{ duration: 1.5, repeat: Infinity }} className="absolute inset-y-0 w-1/2 bg-red-600 shadow-[0_0_15px_#dc2626]" />
            </div>
            <div className="text-[10px] tracking-[0.5em] uppercase text-red-900 font-black animate-pulse">Classifying Data...</div>
          </motion.div>
        )}
      </AnimatePresence>

            {/* 🏢 LOBBY VIEW */}
            {view === "LOBBY" && (
                <div className="max-w-6xl mx-auto min-h-screen p-6 flex flex-col md:flex-row gap-12 items-center justify-center py-20">
          <div className="w-full md:w-1/2 space-y-8 text-center md:text-left">
            <motion.div initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
              <h1 className="text-7xl font-black italic uppercase tracking-tighter text-white leading-none">
                Noir<span className="text-red-800">Script</span>
              </h1>
              <p className="text-xs uppercase tracking-[0.5em] text-zinc-600 mt-4">Autonomous Roleplay Engine v2</p>
            </motion.div>

            <div className="glass-panel p-8 rounded-2xl mystery-shadow space-y-6 max-w-md mx-auto md:mx-0">
              <div className="space-y-2 text-left">
                <label className="text-[9px] font-black uppercase tracking-[0.2em] text-red-900 flex items-center gap-2">
                  <Shield className="w-3 h-3" /> Identity Access
                </label>
                <input className="w-full bg-black/40 border border-zinc-800 p-4 rounded-xl outline-none focus:border-red-900 transition-all text-white placeholder:text-zinc-800" placeholder="ENTER ALIAS..." value={playerName} onChange={e=>setPlayerName(e.target.value)} />
              </div>
              <div className="space-y-2 text-left pt-4">
                <label className="text-[9px] font-black uppercase tracking-[0.2em] text-red-900 flex items-center gap-2">
                  <Hash className="w-3 h-3" /> Case Connection
                </label>
                <div className="flex gap-2">
                  <input className="flex-1 bg-black/40 border border-zinc-800 p-4 rounded-xl outline-none focus:border-red-900 transition-all text-red-600 font-mono text-xl tracking-[0.3em] uppercase placeholder:text-zinc-800" placeholder="CODE" value={roomCode} onChange={e=>setRoomCode(e.target.value)} />
                  <button onClick={joinGame} className="bg-red-950/20 border border-red-900/50 hover:bg-red-900 hover:text-white px-6 rounded-xl transition-all group shrink-0">
                    <ChevronRight className="w-6 h-6 group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="w-full md:w-1/2 grid grid-cols-2 gap-4 min-h-[300px]">
            <h3 className="col-span-2 text-[10px] font-black text-zinc-500 uppercase tracking-widest text-center md:text-left mb-4 flex items-center gap-3">
              <span className="h-px flex-1 bg-zinc-800"></span> ARCHIVES <span className="h-px flex-1 bg-zinc-800"></span>
            </h3>
            
            {!scripts && !gameError && (
              <div className="col-span-2 flex flex-col items-center justify-center py-12 text-zinc-700 animate-pulse">
                <Loader2 className="w-8 h-8 animate-spin mb-4 opacity-20" />
                <span className="text-[10px] uppercase tracking-widest">Consulting Data Centers...</span>
              </div>
            )}

            {gameError && (
              <div className="col-span-2 p-6 border border-red-900/30 rounded-xl bg-red-950/5 text-center">
                <p className="text-red-900 text-[10px] font-black uppercase tracking-widest mb-2">Connection Interrupted</p>
                <p className="text-zinc-600 text-xs italic">Unable to reach the secure archives at :8010</p>
              </div>
            )}

            {scripts?.map((s, i) => (
              <motion.div key={s.id} whileHover={{ scale: 1.02 }} onClick={() => createGame(s.id)} className="glass-panel p-4 rounded-xl cursor-pointer hover:border-red-900 transition-all group relative overflow-hidden h-40 flex flex-col justify-end">
                <div className="absolute top-0 right-0 p-2 text-[8px] font-mono text-zinc-700">VOL.0{i+1}</div>
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent group-hover:from-red-950/40 transition-all" />
                <div className="relative z-10">
                  <h4 className="font-black text-lg text-white uppercase italic tracking-tighter leading-none mb-1 group-hover:text-red-500">{s.title}</h4>
                  <div className="flex justify-between items-end">
                    <span className="text-[8px] text-zinc-500 uppercase font-black tracking-widest">{s.character_count}P / {s.estimated_duration_minutes}M</span>
                    <Play className="w-4 h-4 text-red-900 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* 🕵️ GAME VIEW */}
      {view === "GAME" && gameState && (
        <div className="h-screen flex flex-col bg-zinc-950 font-serif overflow-hidden">
          
          {/* Top Status Bar */}
          <nav className="glass-panel border-b border-white/5 px-6 py-3 flex justify-between items-center z-40 shrink-0">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-4 border-r border-white/5 pr-6">
                <div className="w-10 h-10 rounded-full bg-red-900/20 border border-red-900/50 flex items-center justify-center text-xl shadow-[0_0_15px_rgba(153,27,27,0.2)]">
                  {gameState.players.find(p => p.id === playerId)?.character_id ? '🕵️' : '❓'}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white uppercase tracking-tight mb-0.5">{playerName}</h2>
                  <span className="text-[9px] text-zinc-500 uppercase font-black tracking-widest flex items-center gap-2">
                    <div className="w-1 h-1 rounded-full bg-red-600 animate-pulse" /> ROOM {activeRoom}
                  </span>
                </div>
              </div>
              
              {currentStage && (
                <div className="hidden md:block">
                  <div className="text-[9px] text-zinc-600 uppercase font-black tracking-widest mb-0.5 italic">Phase Execution</div>
                  <div className="text-sm font-black text-red-700 uppercase tracking-tighter flex items-center gap-3">
                    {currentStage.name}
                    {gameState.is_host && gameState.current_stage < flow.length - 1 && (
                      <button onClick={nextStage} className="bg-red-900/20 hover:bg-red-900 text-red-500 hover:text-white px-2 py-0.5 rounded text-[8px] font-black uppercase border border-red-900/50">ADVANCE</button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-6">
              <Timer endTime={gameState.timer_end} isHost={gameState.is_host} onSetTimer={setTimer} />
              <div className="text-right hidden sm:block border-l border-white/5 pl-6">
                <div className="text-[8px] text-zinc-600 uppercase font-black">Energy (AP)</div>
                <div className="text-2xl font-black text-red-700 italic leading-none">{gameState.ap}</div>
              </div>
              <button onClick={() => { if(confirm("Exit case?")) setView("LOBBY") }} className="p-2 text-zinc-700 hover:text-red-500 transition-colors">
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </nav>

          <div className="flex-1 flex overflow-hidden p-2 sm:p-4 gap-4 pb-20 xl:pb-4">
            
            {/* 📜 Left: Script / Content */}
            <div className={`flex-1 flex flex-col glass-panel rounded-2xl overflow-hidden mystery-shadow border border-white/5 relative ${mobileMode === 'content' || mobileMode === 'evidence' ? 'flex' : 'hidden xl:flex'}`}>
              <div className="flex items-center justify-between px-6 py-3 border-b border-white/5 bg-black/40 shrink-0">
                <div className="flex gap-4 overflow-x-auto no-scrollbar">
                  {[
                    {id: 'briefing', title: 'Stage Brief'},
                    ...gameState.my_pages.map((p, i) => ({id: i, title: p.title})),
                    {id: 'evidence', title: 'Evidence'},
                    {id: 'voting', title: 'Vote'}
                  ].map((tab) => {
                    if (tab.id === "voting" && !(currentStage?.name?.includes("投票") || currentStage?.name?.includes("選舉"))) return null;
                    // Auto-sync tab with mobile mode if needed
                    const isActive = activeTab === tab.id;
                    return (
                      <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`text-[10px] font-black uppercase tracking-widest whitespace-nowrap pb-1 border-b-2 transition-all ${isActive ? 'text-red-500 border-red-700' : 'text-zinc-600 border-transparent hover:text-zinc-400'}`}>
                        {tab.title}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => setScriptZoom(z => Math.max(0.5, z-0.1))} className="p-1 text-zinc-600 hover:text-white"><ZoomOut className="w-4 h-4" /></button>
                  <span className="text-[9px] font-mono text-zinc-700 w-8 text-center">{Math.round(scriptZoom * 100)}%</span>
                  <button onClick={() => setScriptZoom(z => Math.min(2, z+0.1))} className="p-1 text-zinc-600 hover:text-white"><ZoomIn className="w-4 h-4" /></button>
                </div>
              </div>

              <div className="flex-1 overflow-auto bg-black/60 p-4 sm:p-8">
                <div style={{ zoom: scriptZoom }} className="max-w-3xl mx-auto transition-transform">
                  
                  {(activeTab === "briefing" || (mobileMode === "content" && activeTab !== "evidence" && activeTab !== "voting" && typeof activeTab !== 'number')) && activeTab === "briefing" && (
                    <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="space-y-8">
                      <div className="bg-aged-paper text-zinc-900 p-8 rounded shadow-2xl relative overflow-hidden">
                        <div className="absolute top-4 right-4 text-[8px] font-black text-zinc-400 opacity-30 uppercase tracking-[0.3em] rotate-90">Classified</div>
                        <h3 className="text-3xl font-black italic uppercase border-b border-zinc-300 pb-4 mb-6 tracking-tighter">Case Briefing</h3>
                        <p className="text-xl leading-relaxed first-letter:text-6xl first-letter:font-black first-letter:float-left first-letter:mr-3 italic">
                          {gameState.script_info.intro}
                        </p>
                      </div>
                      
                      {gameState.phase === 'LOBBY' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {gameState.script_info.characters.map(char => {
                            const isTaken = gameState.players.find(p => p.character_id === char.id);
                            const isMe = gameState.players.find(p => p.id === playerId)?.character_id === char.id;
                            return (
                              <button key={char.id} onClick={() => selectCharacter(char.id)} disabled={isTaken && !isMe} className={`p-4 rounded-xl border flex items-center gap-4 transition-all ${isMe ? 'bg-red-900 border-red-500' : isTaken ? 'opacity-30 grayscale cursor-not-allowed' : 'bg-white/5 border-white/10 hover:border-red-900'}`}>
                                <span className="text-3xl">{char.avatar || '🕵️'}</span>
                                <div className="text-left">
                                  <div className="font-bold uppercase text-sm">{char.name}</div>
                                  <div className="text-[10px] opacity-50 uppercase font-black">{isTaken ? (isMe ? 'Selected' : 'Taken') : 'Available'}</div>
                                </div>
                              </button>
                            );
                          })}
                          {gameState.is_host && (
                            <button onClick={startGame} className="col-span-full mt-4 bg-red-900 hover:bg-red-800 text-white font-black uppercase py-4 rounded-xl shadow-lg shadow-red-950/20 transition-all">Start Game</button>
                          )}
                        </div>
                      )}

                      {currentStage?.action && (
                        <div className="bg-red-950/10 border border-red-900/30 p-6 rounded-xl">
                          <h4 className="text-[10px] font-black text-red-900 uppercase tracking-widest mb-2">Required Action</h4>
                          <p className="text-lg text-red-200 italic font-medium">"{currentStage.action}"</p>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "evidence" && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                      <h3 className="text-2xl font-black text-white uppercase italic tracking-widest text-center mb-8 border-b border-zinc-800 pb-4">Discovered Evidence</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        {gameState.clues.map(clue => (
                          <div key={clue.clue_id} className="glass-panel p-4 rounded-xl border border-white/5 space-y-4">
                            <div className="flex justify-between items-start">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] bg-red-900/20 text-red-500 px-2 py-0.5 rounded uppercase font-black">{clue.location}</span>
                                {clue.is_public && (
                                  <span className="text-[10px] bg-green-900/20 text-green-500 px-2 py-0.5 rounded uppercase font-black flex items-center gap-1">
                                    <Globe className="w-2 h-2" /> 公开
                                  </span>
                                )}
                              </div>
                              {!clue.is_public && clue.owner_id === playerId && (
                                <button onClick={() => discloseClue(clue.clue_id)} className="text-[10px] font-black uppercase text-red-500 hover:text-red-400 flex items-center gap-1 px-2 py-1 rounded border border-red-900/50 hover:bg-red-900/20 transition-all"><Shield className="w-3 h-3" /> 公开</button>
                              )}
                            </div>
                            <h4 className="text-lg font-black text-white italic">{clue.name}</h4>
                            <div className="prose prose-invert prose-xs text-zinc-400" dangerouslySetInnerHTML={{__html: fixHtmlUrls(clue.content)}} />
                          </div>
                        ))}
                        {gameState.clues.length === 0 && (
                          <div className="col-span-full py-20 text-center text-zinc-700 italic uppercase text-xs tracking-widest animate-pulse">No evidence has been recovered yet...</div>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {activeTab === "voting" && (
                    <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="space-y-6">
                      <h3 className="text-2xl font-black text-white uppercase italic tracking-widest text-center mb-8 border-b border-zinc-800 pb-4">Cast Final Verdict</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {gameState.players.map(p => {
                          const char = gameState.script_info.characters.find(c => c.id === p.character_id);
                          const voteCount = gameState.votes.filter(v => v.target_id === p.id).length;
                          const hasVoted = gameState.votes.find(v => v.voter_id === playerId)?.target_id === p.id;
                          return (
                            <button key={p.id} onClick={() => handleVote(p.id)} className={`p-4 rounded-xl border flex items-center justify-between transition-all ${hasVoted ? 'bg-red-900 border-red-500 text-white shadow-[0_0_20px_#991b1b]' : 'bg-white/5 border-white/10 hover:border-red-900'}`}>
                              <div className="flex items-center gap-4">
                                <span className="text-2xl">{char?.avatar || '👤'}</span>
                                <div className="text-left">
                                  <div className="font-bold uppercase text-sm leading-none mb-1">{char?.name || p.name}</div>
                                  <div className="text-[10px] opacity-50 uppercase font-black">{p.name}</div>
                                </div>
                              </div>
                              <div className="text-xl font-black italic">{voteCount}</div>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}

                  {typeof activeTab === 'number' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="bg-aged-paper text-zinc-900 p-8 rounded shadow-2xl prose prose-sm max-w-none shadow-inner min-h-[600px]">
                      <h3 className="text-2xl font-black uppercase italic mb-6 border-b border-zinc-300 pb-2">{gameState.my_pages[activeTab].title}</h3>
                      <div dangerouslySetInnerHTML={{__html: fixHtmlUrls(gameState.my_pages[activeTab].content)}} />
                    </motion.div>
                  )}
                </div>
              </div>
            </div>

            {/* 💬 Right: Chat / Comms */}
            <aside className={`w-80 flex flex-col gap-4 h-full ${mobileMode === 'chat' ? 'fixed inset-0 z-50 bg-zinc-950 p-4 pb-24 w-full' : 'hidden xl:flex'}`}>
              <div className="flex-1 flex flex-col glass-panel rounded-2xl overflow-hidden border border-white/5">
                <div className="px-4 py-3 border-b border-white/5 bg-black/40 flex justify-between items-center shrink-0">
                  <h4 className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.3em] flex items-center gap-2">
                    <MessageSquare className="w-3 h-3" /> Communications
                  </h4>
                  <div className="flex gap-1">
                    <button onClick={() => setActiveTeamId(null)} className={`text-[8px] font-black uppercase px-2 py-1 rounded border transition-all ${!activeTeamId ? 'bg-red-900 border-red-500 text-white' : 'border-zinc-800 text-zinc-600'}`}>Public</button>
                    {gameState.my_teams.map(t => (
                      <button key={t.id} onClick={() => setActiveTeamId(t.id)} className={`text-[8px] font-black uppercase px-2 py-1 rounded border transition-all ${activeTeamId === t.id ? 'bg-red-900 border-red-500 text-white' : 'border-zinc-800 text-zinc-600'}`}>{t.name}</button>
                    ))}
                    <button onClick={() => setShowTeamModal(true)} className="p-1 text-zinc-600 hover:text-red-500"><Users className="w-3 h-3" /></button>
                  </div>
                </div>
                
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {gameState.messages.map(msg => (
                    <div key={msg.id} className={`flex flex-col ${msg.sender_id === playerId ? 'items-end' : 'items-start'}`}>
                      <div className="flex gap-2 items-baseline mb-1">
                        <span className="text-[8px] text-zinc-600 uppercase font-black">{msg.sender_name}</span>
                        {msg.team_id && <span className="text-[7px] bg-red-900/20 text-red-500 px-1 rounded uppercase font-black">Team</span>}
                      </div>
                      <div className={`p-3 rounded-2xl max-w-[90%] text-sm ${msg.sender_id === playerId ? 'bg-red-950/20 text-red-100 border border-red-900/30 rounded-tr-none' : 'bg-zinc-900/50 text-zinc-300 border border-white/5 rounded-tl-none'}`}>
                        {msg.type === 'text' ? msg.content : (
                          <div className="space-y-2">
                            <audio controls src={`${API_BASE.replace('/api','')}/upload/${msg.audio_path}`} className="h-8 max-w-full grayscale invert" />
                            <p className="text-[10px] italic text-zinc-500 border-t border-white/5 pt-1">"{msg.transcription}"</p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-3 bg-black/40 border-t border-white/5 space-y-2">
                  <div className="flex gap-2">
                    <input className="flex-1 bg-white/5 border border-white/10 p-2 rounded-lg text-xs outline-none focus:border-red-900 transition-all" placeholder="Enter message..." value={chatInput} onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>e.key==='Enter'&&sendChat()} />
                    <button onClick={sendChat} className="p-2 bg-red-900 rounded-lg hover:bg-red-800 text-white transition-all"><ChevronRight className="w-4 h-4" /></button>
                  </div>
                  <button onMouseDown={startRecording} onMouseUp={stopRecording} onMouseLeave={stopRecording} className={`w-full py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest transition-all ${isRecording ? 'bg-red-600 animate-pulse text-white' : 'bg-zinc-800 text-zinc-400 hover:text-white'}`}>
                    <Mic className="w-4 h-4" /> {isRecording ? "Transmitting..." : "Voice Message"}
                  </button>
                </div>
              </div>

              {/* Investigation List */}
              <div className={`h-64 glass-panel rounded-2xl overflow-hidden border border-white/5 flex flex-col ${mobileMode === 'evidence' ? 'fixed inset-0 z-50 bg-zinc-950 p-4 pb-24 w-full h-full' : ''}`}>
                <div className="px-4 py-3 border-b border-white/5 bg-black/40 shrink-0">
                  <h4 className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.3em] flex items-center gap-2">
                    <Search className="w-3 h-3" /> Crime Scenes
                  </h4>
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {gameState.locations.map(loc => {
                    const found = gameState.location_stats?.[loc] || 0;
                    const total = gameState.location_totals?.[loc] || 0;
                    const allFound = found >= total && total > 0;
                    return (
                      <button 
                        key={loc} 
                        onClick={() => !allFound && investigate(loc)} 
                        disabled={allFound}
                        className={`w-full p-4 text-left text-[12px] font-black uppercase tracking-widest rounded-xl transition-all flex justify-between items-center group border ${
                          allFound 
                            ? 'text-zinc-700 bg-zinc-900/50 border-zinc-800 cursor-not-allowed' 
                            : 'text-zinc-500 hover:text-red-500 hover:bg-white/5 border-transparent hover:border-red-900/30'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {loc}
                          {total > 0 && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded ${allFound ? 'bg-zinc-800 text-zinc-600' : 'bg-red-900/20 text-red-500'}`}>
                              {found}/{total}
                            </span>
                          )}
                        </div>
                        {!allFound && <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-all" />}
                        {allFound && <span className="text-[9px] text-zinc-600">已搜查</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>

          {/* 📱 Mobile Action Bar */}
          <footer className="fixed bottom-0 left-0 right-0 z-[60] xl:hidden bg-black/90 backdrop-blur-xl border-t border-white/5 p-4 safe-area-bottom">
            <div className="flex items-center justify-around">
              <button onClick={() => { setMobileMode("content"); setActiveTab("briefing"); }} className={`p-3 rounded-full flex flex-col items-center gap-1 ${mobileMode === 'content' ? 'text-red-500' : 'text-zinc-600'}`}>
                <BookOpen className="w-6 h-6" /><span className="text-[8px] font-black uppercase">Intel</span>
              </button>
              <button onClick={() => setMobileMode("evidence")} className={`p-3 rounded-full flex flex-col items-center gap-1 ${mobileMode === 'evidence' ? 'text-red-500' : 'text-zinc-600'}`}>
                <Search className="w-6 h-6" /><span className="text-[8px] font-black uppercase">Scenes</span>
              </button>
              
              {/* Giant Mobile Mic */}
              <button onMouseDown={startRecording} onMouseUp={stopRecording} className={`w-16 h-16 -mt-12 rounded-full border-4 border-zinc-950 flex items-center justify-center text-white shadow-2xl transition-all relative z-[70] ${isRecording ? 'bg-red-600 scale-110' : 'bg-red-900 shadow-[0_0_20px_#991b1b]'}`}>
                <Mic className="w-8 h-8" />
              </button>

              <button onClick={() => setMobileMode("chat")} className={`p-3 rounded-full flex flex-col items-center gap-1 ${mobileMode === 'chat' ? 'text-red-500' : 'text-zinc-600'}`}>
                <MessageSquare className="w-6 h-6" /><span className="text-[8px] font-black uppercase">Comms</span>
              </button>
              <button onClick={() => setActiveTab("voting")} className={`p-3 rounded-full flex flex-col items-center gap-1 ${activeTab === 'voting' ? 'text-red-500' : 'text-zinc-600'}`}>
                <Vote className="w-6 h-6" /><span className="text-[8px] font-black uppercase">Verdict</span>
              </button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}

export default App;
