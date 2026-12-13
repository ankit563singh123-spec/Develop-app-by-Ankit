import React, { useEffect, useRef, useState } from "react";
import {
  Lock,
  Menu,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Shield,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { AdminModal } from "./components/AdminModal";
import { MarkdownText } from "./components/MarkdownText";
import { OnboardingView } from "./components/OnboardingView";
import { OptimusAudioController } from "./utils/optimusAudio";
import type { ActiveTab, ChatMessage, SpeechLang } from "./types";

const STORAGE_NAME_KEY = "optimus_user_name";
const STORAGE_HISTORY_KEY = "optimus_chat_history";
const STORAGE_WAKE_KEY = "optimus_wake_required";
const STORAGE_AUTOSPEAK_KEY = "optimus_auto_speak";

interface BrowserSpeechRecognitionEvent {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionConstructor(): (new () => BrowserSpeechRecognition) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function formatTime(date: Date = new Date()): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function makeGreeting(name: string): ChatMessage {
  return {
    id: `greet-${Date.now()}`,
    role: "optimus",
    text: `Hello ${name}, kaise ho mere dost? Main Optimus Prime, bolo kya madad karun?`,
    timestamp: formatTime(),
  };
}

const QUICK_PROMPTS = [
  { label: "Optimus, kaise ho?", prompt: "Optimus, kaise ho mere dost?" },
  {
    label: "Optimus, problem solve karo",
    prompt: "Optimus, meri padhai aur kaam mein focus badhane ka ek solid plan batao.",
  },
  {
    label: "Prime, motivate karo",
    prompt: "Prime, aaj thoda low feel ho raha hai, mujhe heroic andaaz mein motivate karo.",
  },
  { label: "Optimus admin", prompt: "Optimus admin" },
  { label: "Optimus bye", prompt: "Optimus bye" },
];

const COMMAND_LIST = [
  {
    trigger: "Optimus ... / Prime ...",
    title: "Wake Word Activation",
    description:
      "Apni baat mein 'Optimus' ya 'Prime' shamil karke sawal poochein jab Wake Word Mode on ho.",
    sample: "Optimus, aaj ka din productive kaise banayein?",
  },
  {
    trigger: "Optimus admin / Prime upgrade",
    title: "Admin Lock Panel",
    description:
      "PIN verification (default 1234) ke zariye apna naam reset karein ya session settings badlein.",
    sample: "Optimus admin",
  },
  {
    trigger: "Optimus bye / Optimus exit",
    title: "Standby Mode",
    description:
      "Optimus ko alvida kahein aur standby par rakhein jab tak aap dubara wake word na bolein.",
    sample: "Optimus bye",
  },
];

const LOCAL_GREETING_INPUTS = new Set([
  "optimus",
  "prime",
  "optimus prime",
  "hello",
  "hi",
  "hello optimus",
  "hi optimus",
  "optimus hello",
  "optimus hi",
  "hello prime",
  "hi prime",
  "prime hello",
  "prime hi",
  "hello optimus prime",
  "hi optimus prime",
  "optimus prime hello",
  "optimus prime hi",
]);

export default function App() {
  const [userName, setUserName] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_NAME_KEY);
      return saved && saved.trim() ? saved.trim() : null;
    } catch {
      return null;
    }
  });

  const [wakeWordRequired, setWakeWordRequired] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_WAKE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const savedName = localStorage.getItem(STORAGE_NAME_KEY);
      const savedHistory = localStorage.getItem(STORAGE_HISTORY_KEY);
      if (savedHistory) {
        const parsed = JSON.parse(savedHistory) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      if (savedName && savedName.trim()) {
        return [makeGreeting(savedName.trim())];
      }
      return [];
    } catch {
      return [];
    }
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [inputText, setInputText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isSleeping, setIsSleeping] = useState(false);
  const [isAwake, setIsAwake] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Voice input & TTS playback state
  const [speechLang, setSpeechLang] = useState<SpeechLang>("en-IN");
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AUTOSPEAK_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioControllerRef = useRef<OptimusAudioController | null>(null);
  const isSendingRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try {
      if (userName) {
        localStorage.setItem(STORAGE_NAME_KEY, userName);
      } else {
        localStorage.removeItem(STORAGE_NAME_KEY);
      }
    } catch {
      // Ignore storage failures
    }
  }, [userName]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WAKE_KEY, String(wakeWordRequired));
    } catch {
      // Ignore storage failures
    }
  }, [wakeWordRequired]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUTOSPEAK_KEY, String(autoSpeak));
    } catch {
      // Ignore storage failures
    }
  }, [autoSpeak]);

  useEffect(() => {
    try {
      if (messages.length > 0) {
        localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(messages.slice(-40)));
      } else {
        localStorage.removeItem(STORAGE_HISTORY_KEY);
      }
    } catch {
      // Ignore storage failures
    }
  }, [messages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  useEffect(() => {
    audioControllerRef.current = new OptimusAudioController();
    return () => {
      recognitionRef.current?.stop();
      audioControllerRef.current?.stop();
    };
  }, []);

  const stopAudio = () => {
    audioControllerRef.current?.stop();
    setPlayingMsgId(null);
    setLoadingTtsId(null);
  };

  const playSpeech = async (msgId: string, text: string) => {
    if (loadingTtsId === msgId) return;
    if (playingMsgId === msgId) {
      stopAudio();
      return;
    }

    stopAudio();
    setMicError(null);
    setLoadingTtsId(msgId);
    const controller = audioControllerRef.current ?? new OptimusAudioController();
    audioControllerRef.current = controller;

    await controller.playElevenLabs(text, {
      onPlayStart: () => {
        setLoadingTtsId(null);
        setPlayingMsgId(msgId);
      },
      onEnded: () => {
        setLoadingTtsId(null);
        setPlayingMsgId((current) => (current === msgId ? null : current));
      },
      onError: (errorMessage) => {
        setLoadingTtsId(null);
        setPlayingMsgId((current) => (current === msgId ? null : current));
        setMicError(errorMessage);
      },
    });
  };

  const handleSaveName = (name: string) => {
    setUserName(name);
    setIsSleeping(false);
    setIsAwake(false);
    setApiError(null);
    setMessages([makeGreeting(name)]);
    setActiveTab("chat");
  };

  const handleResetUserName = () => {
    stopAudio();
    setUserName(null);
    setMessages([]);
    setIsSleeping(false);
    setIsAwake(false);
    setApiError(null);
    setActiveTab("chat");
  };

  const handleClearHistory = () => {
    stopAudio();
    setApiError(null);
    if (userName) {
      setMessages([makeGreeting(userName)]);
    } else {
      setMessages([]);
    }
    setIsSleeping(false);
    setIsAwake(false);
  };

  const toggleMicrophone = () => {
    setMicError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setMicError("Aapka browser voice dictation support nahi karta. Chrome ya Edge try karein.");
      return;
    }

    const recognition = new RecognitionCtor();
    recognition.lang = speechLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInputText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed") {
        setMicError("Microphone permission deny ho gayi hai. Browser settings mein mic allow karein.");
      } else if (event.error !== "aborted") {
        setMicError(`Voice recognition error: ${event.error}`);
      }
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      setMicError("Microphone start nahi ho paya.");
      setIsListening(false);
    }
  };

  const sendMessage = async (rawMessage?: string) => {
    const trimmed = (rawMessage ?? inputText).trim();
    if (!trimmed || isStreaming || isSendingRef.current || !userName) return;

    setMicError(null);
    setApiError(null);
    setActiveTab("chat");
    setMobileMenuOpen(false);
    if (!rawMessage) {
      setInputText("");
    }

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: trimmed,
      timestamp: formatTime(),
    };

    const lower = trimmed.toLowerCase();
    const hasWakeWord = lower.includes("optimus") || lower.includes("prime");
    const normalizedGreeting = lower
      .replace(/[.,!?'"`~;:()[\]{}-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (normalizedGreeting === "sleep" || normalizedGreeting === "so jao") {
      setIsAwake(false);
      setIsSleeping(true);
      const sleepMsg: ChatMessage = {
        id: `sleep-${Date.now() + 1}`,
        role: "optimus",
        text: `Theek hai ${userName}... main aaram par ja raha hoon. Jab zaroorat ho, Optimus ya Prime keh kar jagana.`,
        timestamp: formatTime(),
      };
      setMessages((prev) => [...prev, userMsg, sleepMsg]);
      if (autoSpeak) {
        void playSpeech(sleepMsg.id, sleepMsg.text);
      }
      return;
    }

    if (hasWakeWord) {
      setIsAwake(true);
      setIsSleeping(false);
    }

    if (wakeWordRequired && !isAwake && !hasWakeWord) {
      const reminderMsg: ChatMessage = {
        id: `rem-${Date.now() + 1}`,
        role: "reminder",
        text: "Bot ko jagane ke liye apni baat mein 'Optimus' ya 'Prime' zaroor bolein/likhein.",
        timestamp: formatTime(),
        retryWithWakeWord: `Optimus, ${trimmed}`,
      };
      setMessages((prev) => [...prev, userMsg, reminderMsg]);
      return;
    }

    if (lower.includes("admin") || lower.includes("upgrade")) {
      setMessages((prev) => [...prev, userMsg]);
      setAdminOpen(true);
      return;
    }

    if (lower.includes("bye") || lower.includes("exit")) {
      const byeMsg: ChatMessage = {
        id: `bye-${Date.now() + 1}`,
        role: "optimus",
        text: `Alvida ${userName}! Jab bhi zaroorat ho, Optimus ya Prime keh kar bulana.`,
        timestamp: formatTime(),
      };
      setMessages((prev) => [...prev, userMsg, byeMsg]);
      setIsAwake(false);
      setIsSleeping(true);
      if (autoSpeak) {
        void playSpeech(byeMsg.id, byeMsg.text);
      }
      return;
    }

    if (LOCAL_GREETING_INPUTS.has(normalizedGreeting)) {
      setIsSleeping(false);
      const isWakeOnly =
        normalizedGreeting === "optimus" ||
        normalizedGreeting === "prime" ||
        normalizedGreeting === "optimus prime";
      const localMsg: ChatMessage = {
        id: `local-${Date.now() + 1}`,
        role: "optimus",
        text: isWakeOnly
          ? `Haan ${userName}... main sun raha hoon. Bolo, aaj kis kaam mein madad karun?`
          : `Hello ${userName}... main Optimus Prime hoon. Sab theek hai, batao kya madad karun?`,
        timestamp: formatTime(),
      };
      setMessages((prev) => [...prev, userMsg, localMsg]);
      if (autoSpeak) {
        void playSpeech(localMsg.id, localMsg.text);
      }
      return;
    }

    isSendingRef.current = true;
    setIsSleeping(false);
    const botMsgId = `bot-${Date.now() + 1}`;
    const placeholderBotMsg: ChatMessage = {
      id: botMsgId,
      role: "optimus",
      text: "",
      timestamp: formatTime(),
    };

    const historyPayload = messages
      .filter((m) => m.role === "user" || (m.role === "optimus" && !m.isError && m.text.trim()))
      .slice(-6)
      .map((m) => ({
        role: m.role === "user" ? ("user" as const) : ("model" as const),
        text: m.text,
      }));

    if (autoSpeak) {
      stopAudio();
    }

    setMessages((prev) => [...prev, userMsg, placeholderBotMsg]);
    setIsStreaming(true);

    let fullReply = "";

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          userName,
          history: historyPayload,
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        const errMsg =
          errData.error ||
          (response.status === 429
            ? "Quota limit poori ho gayi hai. Thodi der baad dobara koshish karein."
            : "Optimus response nahi de paya.");
        throw new Error(errMsg);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Stream reader unavailable.");
      }

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine.startsWith("data:")) continue;
          const jsonStr = cleanLine.slice(5).trim();
          if (!jsonStr) continue;
          const payload = JSON.parse(jsonStr) as { text?: string; error?: string; done?: boolean };
          if (payload.error) {
            throw new Error(payload.error);
          }
          if (payload.text) {
            fullReply += payload.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === botMsgId ? { ...m, text: fullReply } : m))
            );
          }
        }
      }

      if (!fullReply.trim()) {
        fullReply = "Dost... apna sawal thoda saaf likho. Main madad ke liye tayyar hoon.";
        setMessages((prev) =>
          prev.map((m) => (m.id === botMsgId ? { ...m, text: fullReply } : m))
        );
      }

      if (autoSpeak && fullReply.trim()) {
        void playSpeech(botMsgId, fullReply);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Internet ya Gemini API check karein.";
      setApiError(message);
      setMessages((prev) => {
        if (!fullReply.trim()) {
          return prev.filter((m) => m.id !== botMsgId);
        }
        return prev;
      });
    } finally {
      isSendingRef.current = false;
      setIsStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const renderAvatar = (sizeClass: string) => {
    if (avatarFailed) {
      return (
        <div
          className={`${sizeClass} sci-chamfer-sm flex shrink-0 items-center justify-center text-[#EF4444]`}
        >
          <Shield className="h-4 w-4" />
        </div>
      );
    }
    return (
      <div className={`${sizeClass} sci-chamfer-sm shrink-0 overflow-hidden p-[1px]`}>
        <img
          src="/src/assets/images/optimus_avatar_1797098966994.jpg"
          alt="Optimus Prime avatar"
          referrerPolicy="no-referrer"
          onError={() => setAvatarFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  };

  const renderBotHelmetIcon = () => (
    <div
      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center sci-chamfer-sm"
      aria-hidden="true"
    >
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-8 w-8"
      >
        {/* Left & Right Side Antennae */}
        <path d="M4.5 5L6.5 6.5V14H4V6L4.5 5Z" fill="#2563EB" />
        <path d="M27.5 5L25.5 6.5V14H28V6L27.5 5Z" fill="#2563EB" />
        <rect x="4.5" y="4.5" width="1.2" height="3" fill="#38BDF8" />
        <rect x="26.3" y="4.5" width="1.2" height="3" fill="#38BDF8" />

        {/* Side Ear Armor Pods */}
        <polygon points="3,13 6.5,11.5 7,21.5 3.5,20" fill="#1E4E79" />
        <polygon points="29,13 25.5,11.5 25,21.5 28.5,20" fill="#1E4E79" />
        <line x1="4.5" y1="14.5" x2="4.5" y2="19" stroke="#38BDF8" strokeWidth="1" />
        <line x1="27.5" y1="14.5" x2="27.5" y2="19" stroke="#38BDF8" strokeWidth="1" />

        {/* Outer Red Helmet Shell */}
        <polygon
          points="9,6.5 23,6.5 26,11 25.5,22.5 22,27.5 10,27.5 6.5,22.5 6,11"
          fill="#DC2626"
          stroke="#EF4444"
          strokeWidth="0.75"
        />

        {/* Steel-Blue Forehead Crest */}
        <polygon points="13.5,3.5 18.5,3.5 19.5,10.5 16,12 12.5,10.5" fill="#1D4ED8" />
        <polygon points="15,4.5 17,4.5 17.4,10.2 16,11.2 14.6,10.2" fill="#38BDF8" fillOpacity="0.45" />

        {/* Dark Visor Recess */}
        <polygon points="8,11.5 14,12.5 18,12.5 24,11.5 23.5,16.5 8.5,16.5" fill="#060B14" />

        {/* Glowing Blue Visor */}
        <polygon points="9,12.8 14.8,13.7 14.8,15.6 9.4,15.2" fill="#38BDF8" />
        <polygon points="23,12.8 17.2,13.7 17.2,15.6 22.6,15.2" fill="#38BDF8" />
        <rect x="14.8" y="13.9" width="2.4" height="1.2" fill="#0EA5E9" />
        <line x1="9.8" y1="13.7" x2="14" y2="14.3" stroke="#E0F2FE" strokeWidth="0.7" />
        <line x1="22.2" y1="13.7" x2="18" y2="14.3" stroke="#E0F2FE" strokeWidth="0.7" />

        {/* Armored Faceplate */}
        <polygon
          points="8.5,16.5 13,16.2 16,17.2 19,16.2 23.5,16.5 22.2,24.5 18.5,27 13.5,27 9.8,24.5"
          fill="#CBD5E1"
        />
        {/* Faceplate Side Shadows */}
        <polygon points="8.5,16.5 11.5,17 11.8,24.8 9.8,24.5" fill="#94A3B8" />
        <polygon points="23.5,16.5 20.5,17 20.2,24.8 22.2,24.5" fill="#94A3B8" />
        {/* Center Nose & Mouth Ridge */}
        <polygon points="14.5,16.6 17.5,16.6 17,25.5 15,25.5" fill="#E2E8F0" />
        {/* Faceplate Vents */}
        <line x1="11.5" y1="20.2" x2="14" y2="20.7" stroke="#334155" strokeWidth="1" />
        <line x1="20.5" y1="20.2" x2="18" y2="20.7" stroke="#334155" strokeWidth="1" />
        <line x1="12" y1="22.5" x2="14.2" y2="23" stroke="#334155" strokeWidth="1" />
        <line x1="20" y1="22.5" x2="17.8" y2="23" stroke="#334155" strokeWidth="1" />

        {/* Red Chin Guard */}
        <polygon points="13.5,26.2 18.5,26.2 17.5,28.5 14.5,28.5" fill="#EF4444" />
      </svg>
    </div>
  );

  const userMessagesCount = messages.filter((m) => m.role === "user").length;
  const isBotActive = isStreaming || loadingTtsId !== null || playingMsgId !== null;

  return (
    <div className="flex min-h-screen flex-col bg-[#060B14] text-[#F1F5F9]">
      {/* Command Console Header + Compact Status Strip + Conditional Signal Bar */}
      <header className="sticky top-0 z-30 border-b border-[#1E4E79]/80 bg-[#070E1B]">
        <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 shrink-0">
            {userName && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="sci-chamfer-sm p-2 text-slate-300 hover:text-[#38BDF8] lg:hidden"
                aria-label="Toggle sidebar menu"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            )}
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab("chat");
              }}
              className="font-mono text-base font-bold uppercase tracking-[0.14em] text-[#F1F5F9] sm:text-lg whitespace-nowrap shrink-0"
            >
              Optimus Prime
            </a>
          </div>

          <nav className="hidden items-center gap-6 font-mono text-xs font-medium uppercase tracking-[0.12em] text-slate-400 md:flex">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "chat"
                  ? "text-[#38BDF8] underline underline-offset-8 decoration-[#EF4444]"
                  : "hover:text-[#F1F5F9]"
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("voice")}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "voice"
                  ? "text-[#38BDF8] underline underline-offset-8 decoration-[#EF4444]"
                  : "hover:text-[#F1F5F9]"
              }`}
            >
              Voice
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("commands")}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === "commands"
                  ? "text-[#38BDF8] underline underline-offset-8 decoration-[#EF4444]"
                  : "hover:text-[#F1F5F9]"
              }`}
            >
              Commands
            </button>
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="transition-colors hover:text-[#F1F5F9] whitespace-nowrap shrink-0"
            >
              Admin Lock
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {userName ? (
              isSleeping ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsSleeping(false);
                    void sendMessage("Optimus, wapas aao dost!");
                  }}
                  className="sci-chamfer-sm sci-chamfer-btn-primary px-3.5 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9] whitespace-nowrap shrink-0"
                >
                  Wake Optimus
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="sci-chamfer-sm sci-chamfer-btn-primary px-3.5 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9] whitespace-nowrap shrink-0"
                >
                  New Chat
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="sci-chamfer-sm px-3.5 py-1.5 font-mono text-xs font-medium uppercase tracking-wider text-[#38BDF8] transition-colors hover:text-[#F1F5F9] whitespace-nowrap shrink-0"
              >
                Admin Lock
              </button>
            )}
          </div>
        </div>

        {/* Compact Status Strip: COMM LINK · CORE · User Name */}
        <div className="flex h-7 items-center justify-between gap-3 border-t border-[#1E4E79]/40 bg-[#060B14] px-4 font-mono text-[10px] tracking-[0.12em] uppercase sm:px-6 sm:text-[11px]">
          <div className="flex items-center gap-2.5 min-w-0 whitespace-nowrap">
            <span className="text-slate-400">
              COMM LINK{" "}
              <span className={isSleeping ? "text-[#F59E0B]" : "text-[#38BDF8]"}>
                {isSleeping ? "STANDBY" : "ACTIVE"}
              </span>
            </span>
            <span className="text-[#1E4E79]">/</span>
            <span className="text-slate-400">
              CORE{" "}
              <span className={isBotActive ? "text-[#EF4444]" : "text-[#38BDF8]"}>
                {playingMsgId !== null
                  ? "VOICE TX"
                  : isStreaming || loadingTtsId !== null
                    ? "PROCESSING"
                    : "ONLINE"}
              </span>
            </span>
          </div>
          <span className="truncate font-mono text-[#F1F5F9] max-w-[140px] sm:max-w-[260px]">
            {userName || "GUEST"}
          </span>
        </div>

        {/* Thin horizontal signal bar — animates ONLY while bot thinks or speaks */}
        <div className="h-[2px] w-full overflow-hidden bg-[#1E4E79]/35">
          {isBotActive && (
            <div className="sci-signal-beam h-full w-1/3 bg-gradient-to-r from-transparent via-[#38BDF8] to-[#EF4444]" />
          )}
        </div>
      </header>

      {!userName ? (
        <OnboardingView onSaveName={handleSaveName} />
      ) : (
        <div className="flex flex-1 overflow-hidden">
          {/* Desktop Sidebar & Mobile Slide-over */}
          <aside
            className={`${
              mobileMenuOpen ? "fixed top-[87px] bottom-0 left-0 z-40 flex" : "hidden"
            } w-72 shrink-0 flex-col justify-between border-r border-[#1E4E79]/65 bg-[#080F1D] p-5 lg:static lg:flex`}
          >
            <div className="space-y-6 overflow-y-auto">
              {/* Companion Profile Summary */}
              <div className="flex items-center gap-3 pb-4 border-b border-[#1E4E79]/55">
                {renderAvatar("h-11 w-11")}
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm font-semibold uppercase tracking-wider text-[#F1F5F9]">
                    {userName}
                  </p>
                  <p className="font-mono text-[11px] text-[#38BDF8] tabular-nums">
                    {userMessagesCount} prompts · {isSleeping ? "Standby" : "Ready"}
                  </p>
                </div>
              </div>

              {/* Wake Word Mode Control */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                    Wake Word Mode
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {wakeWordRequired ? "ON" : "OFF"}
                  </span>
                </div>
                <div className="sci-chamfer-sm grid grid-cols-2 gap-1 p-1">
                  <button
                    type="button"
                    onClick={() => setWakeWordRequired(true)}
                    className={`px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-wider transition-colors whitespace-nowrap ${
                      wakeWordRequired
                        ? "bg-[#142C4E] text-[#38BDF8]"
                        : "text-slate-400 hover:text-[#F1F5F9]"
                    }`}
                  >
                    Wake Word
                  </button>
                  <button
                    type="button"
                    onClick={() => setWakeWordRequired(false)}
                    className={`px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-wider transition-colors whitespace-nowrap ${
                      !wakeWordRequired
                        ? "bg-[#142C4E] text-[#38BDF8]"
                        : "text-slate-400 hover:text-[#F1F5F9]"
                    }`}
                  >
                    Direct Chat
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  {wakeWordRequired
                    ? "Apni baat mein 'Optimus' ya 'Prime' shamil karein."
                    : "Bina wake word ke seedhe baat karein."}
                </p>
              </div>

              {/* Quick Prompts */}
              <div className="space-y-2">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                  Quick Starters
                </p>
                <div className="space-y-2">
                  {QUICK_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      disabled={isStreaming}
                      className="sci-chamfer-sm w-full px-3 py-2 text-left text-xs font-medium text-[#F1F5F9] transition-colors hover:text-[#38BDF8] disabled:opacity-50"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Sidebar Bottom Actions */}
            <div className="mt-6 space-y-2 border-t border-[#1E4E79]/55 pt-4">
              <div className="flex gap-2 md:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("voice");
                    setMobileMenuOpen(false);
                  }}
                  className="sci-chamfer-sm flex-1 px-3 py-2 font-mono text-xs font-medium uppercase tracking-wider text-[#F1F5F9]"
                >
                  Voice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("commands");
                    setMobileMenuOpen(false);
                  }}
                  className="sci-chamfer-sm flex-1 px-3 py-2 font-mono text-xs font-medium uppercase tracking-wider text-[#F1F5F9]"
                >
                  Commands
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAdminOpen(true);
                }}
                className="sci-chamfer-sm flex w-full items-center justify-center gap-2 px-3 py-2 font-mono text-xs font-medium uppercase tracking-wider text-[#F1F5F9] transition-colors hover:text-[#38BDF8] whitespace-nowrap"
              >
                <Lock className="h-3.5 w-3.5 text-[#EF4444]" />
                Open Admin Lock
              </button>
            </div>
          </aside>

          {/* Main Workspace */}
          <main className="sci-brackets sci-brackets-inset flex flex-1 flex-col overflow-hidden bg-transparent">
            {activeTab === "voice" ? (
              <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-8">
                <h1 className="font-mono text-xl font-bold uppercase tracking-wider text-[#F1F5F9] sm:text-2xl">
                  Voice &amp; Audio Controls
                </h1>
                <p className="mt-2 text-sm text-slate-400">
                  Microphone dictation aur Optimus Prime ke voice playback ki settings yahan se control karein.
                </p>

                <div className="mt-6 space-y-4">
                  <div className="sci-chamfer flex flex-wrap items-center justify-between gap-4 p-5">
                    <div>
                      <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-[#F1F5F9]">
                        Microphone Recognition Language
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Hinglish bolne ke liye English (India) aur shuddh Hindi ke liye Hindi chunein.
                      </p>
                    </div>
                    <div className="sci-chamfer-sm flex items-center gap-1 p-1">
                      <button
                        type="button"
                        onClick={() => setSpeechLang("en-IN")}
                        className={`px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                          speechLang === "en-IN"
                            ? "bg-[#142C4E] text-[#38BDF8]"
                            : "text-slate-400 hover:text-[#F1F5F9]"
                        }`}
                      >
                        Hinglish (en-IN)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpeechLang("hi-IN")}
                        className={`px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                          speechLang === "hi-IN"
                            ? "bg-[#142C4E] text-[#38BDF8]"
                            : "text-slate-400 hover:text-[#F1F5F9]"
                        }`}
                      >
                        Hindi (hi-IN)
                      </button>
                    </div>
                  </div>

                  <div className="sci-chamfer flex flex-wrap items-center justify-between gap-4 p-5">
                    <div>
                      <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-[#F1F5F9]">
                        Auto-Speak Optimus Replies
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        Har naye jawab ke baad Optimus Prime ki heroic aawaz apne aap play karein.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoSpeak(!autoSpeak)}
                      className={`sci-chamfer-sm px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                        autoSpeak
                          ? "sci-chamfer-btn-primary text-[#F1F5F9]"
                          : "text-slate-300 hover:text-[#38BDF8]"
                      }`}
                    >
                      {autoSpeak ? "Auto-Speak On" : "Auto-Speak Off"}
                    </button>
                  </div>

                  <div className="sci-chamfer p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-[#F1F5F9]">
                          ElevenLabs Direct Voice Playback
                        </h2>
                        <p className="mt-1 text-xs text-slate-400">
                          Seedha /api/tts (eleven_multilingual_v2) · Bina kisi audio filter ya fallback ke
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void playSpeech(
                            "voice-test",
                            `Suno ${userName}... himmat kabhi mat haarna... har mushkil ka hal zaroor milta hai.`
                          )
                        }
                        disabled={loadingTtsId === "voice-test"}
                        className="sci-chamfer-sm sci-chamfer-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {playingMsgId === "voice-test" ? (
                          <>
                            <Square className="h-3.5 w-3.5" />
                            Stop Test
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            {loadingTtsId === "voice-test" ? "Loading..." : "Test Voice"}
                          </>
                        )}
                      </button>
                    </div>
                    {micError && (
                      <p className="sci-chamfer-sm sci-chamfer-red px-3 py-2 text-xs text-red-200">
                        {micError}
                      </p>
                    )}
                  </div>

                  <div className="sci-chamfer p-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-[#F1F5F9]">
                          Test Voice Input
                        </h2>
                        <p className="mt-1 text-xs text-slate-400">
                          Mic chalu karke bolein — aapki baat seedhe chat input mein type hogi.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("chat");
                          toggleMicrophone();
                        }}
                        className="sci-chamfer-sm sci-chamfer-btn-primary inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9] whitespace-nowrap shrink-0"
                      >
                        <Mic className="h-4 w-4" />
                        Start Voice Input
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : activeTab === "commands" ? (
              <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-8">
                <h1 className="font-mono text-xl font-bold uppercase tracking-wider text-[#F1F5F9] sm:text-2xl">
                  Optimus Command Reference
                </h1>
                <p className="mt-2 text-sm text-slate-400">
                  Wake word, Admin Lock, aur Standby commands ko yahan se directly test karein.
                </p>

                <div className="mt-6 space-y-3">
                  {COMMAND_LIST.map((cmd) => (
                    <div
                      key={cmd.title}
                      className="sci-chamfer flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <p className="font-mono text-xs text-[#38BDF8]">{cmd.trigger}</p>
                        <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-[#F1F5F9]">
                          {cmd.title}
                        </h2>
                        <p className="text-sm text-slate-300">{cmd.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void sendMessage(cmd.sample)}
                        disabled={isStreaming}
                        className="sci-chamfer-sm px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#38BDF8] transition-colors hover:text-[#F1F5F9] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        Run Command
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Scrollable Chat History */}
                <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
                  <div className="mx-auto max-w-3xl space-y-6">
                    {messages.map((msg) => {
                      if (msg.role === "user") {
                        return (
                          <div key={msg.id} className="flex justify-end">
                            <div className="sci-chamfer sci-chamfer-user max-w-[82%] px-4 py-3 text-[#F1F5F9]">
                              <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#F1F5F9]">
                                {msg.text}
                              </p>
                              <p className="mt-1.5 text-right font-mono text-[10px] uppercase tracking-wider text-[#38BDF8]/80 tabular-nums">
                                {userName} · {msg.timestamp}
                              </p>
                            </div>
                          </div>
                        );
                      }

                      if (msg.role === "reminder") {
                        return (
                          <div key={msg.id} className="flex items-start gap-3">
                            {renderBotHelmetIcon()}
                            <div className="sci-chamfer sci-chamfer-amber flex-1 px-4 py-3">
                              <p className="text-sm text-[#FCD34D]">{msg.text}</p>
                              {msg.retryWithWakeWord && (
                                <button
                                  type="button"
                                  onClick={() => void sendMessage(msg.retryWithWakeWord)}
                                  disabled={isStreaming}
                                  className="mt-2.5 inline-flex items-center gap-1.5 bg-[#F59E0B] px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060B14] transition-colors hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Send with &ldquo;Optimus&rdquo;
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      }

                      const isThisLoading =
                        isStreaming && msg.id === messages[messages.length - 1]?.id && !msg.text;
                      const isPlaying = playingMsgId === msg.id;
                      const isTtsLoading = loadingTtsId === msg.id;

                      return (
                        <div key={msg.id} className="flex items-start gap-3.5">
                          {renderBotHelmetIcon()}
                          <div
                            className={`sci-chamfer min-w-0 flex-1 px-4 py-3.5 ${
                              msg.isError ? "sci-chamfer-red" : ""
                            }`}
                          >
                            <div className="mb-1.5 flex items-center justify-between gap-3">
                              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#38BDF8] tabular-nums">
                                Optimus Prime · {msg.timestamp}
                              </span>
                              {msg.text && !msg.isError && (
                                <button
                                  type="button"
                                  onClick={() => void playSpeech(msg.id, msg.text)}
                                  disabled={isTtsLoading}
                                  className="sci-chamfer-sm inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-200 transition-colors hover:text-[#38BDF8] disabled:opacity-50 whitespace-nowrap shrink-0"
                                >
                                  {isPlaying ? (
                                    <>
                                      <Square className="h-3 w-3 text-[#EF4444]" />
                                      Stop
                                    </>
                                  ) : (
                                    <>
                                      <Volume2 className="h-3 w-3 text-[#38BDF8]" />
                                      {isTtsLoading ? "Loading..." : "Listen"}
                                    </>
                                  )}
                                </button>
                              )}
                            </div>

                            {isThisLoading ? (
                              <p className="font-mono text-xs uppercase tracking-wider text-[#38BDF8]">
                                Optimus soch raha hai...
                              </p>
                            ) : msg.isError ? (
                              <p className="text-sm text-red-200">{msg.text}</p>
                            ) : (
                              <MarkdownText content={msg.text} />
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Bottom Input Composer */}
                <div className="border-t border-[#1E4E79]/65 bg-[#080F1D] px-4 py-3 sm:px-8 sm:py-4">
                  <div className="mx-auto max-w-3xl space-y-2">
                    {apiError && (
                      <div className="sci-chamfer-sm sci-chamfer-red flex items-center justify-between gap-2 px-3 py-2 text-xs text-red-200">
                        <span>{apiError}</span>
                        <button
                          type="button"
                          onClick={() => setApiError(null)}
                          className="text-red-200 hover:text-white"
                          aria-label="Dismiss API error"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {micError && (
                      <div className="sci-chamfer-sm sci-chamfer-red flex items-center justify-between gap-2 px-3 py-2 text-xs text-red-200">
                        <span>{micError}</span>
                        <button
                          type="button"
                          onClick={() => setMicError(null)}
                          className="text-red-200 hover:text-white"
                          aria-label="Dismiss voice notice"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {isSleeping && (
                      <div className="sci-chamfer-sm sci-chamfer-amber flex items-center justify-between gap-3 px-3.5 py-2 text-xs text-[#FCD34D]">
                        <span>Optimus standby par hai. Dubara jagane ke liye &lsquo;Optimus&rsquo; ya &lsquo;Prime&rsquo; likhein.</span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAwake(true);
                            setIsSleeping(false);
                          }}
                          className="font-mono text-xs font-semibold uppercase tracking-wider text-[#EF4444] hover:text-red-300 whitespace-nowrap shrink-0"
                        >
                          Wake Up
                        </button>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void sendMessage();
                      }}
                      className="sci-chamfer sci-chamfer-composer flex items-end gap-2.5 p-2"
                    >
                      <button
                        type="button"
                        onClick={toggleMicrophone}
                        title="Keyboard mic se bolein"
                        aria-label={isListening ? "Stop voice input" : "Start voice input"}
                        className={`sci-chamfer-sm flex h-10 w-10 shrink-0 items-center justify-center transition-colors ${
                          isListening
                            ? "sci-chamfer-btn-primary text-[#F1F5F9]"
                            : "text-slate-300 hover:text-[#38BDF8]"
                        }`}
                      >
                        {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      </button>

                      <textarea
                        ref={inputRef}
                        rows={1}
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={
                          isListening
                            ? "Sun raha hoon... apni baat bolein"
                            : wakeWordRequired
                              ? "Optimus ya Prime likh kar apna sawal poochein..."
                              : "Apna sawal likhein ya mic se bolein..."
                        }
                        className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm text-[#F1F5F9] placeholder-slate-500 focus:outline-none"
                      />

                      <button
                        type="submit"
                        disabled={!inputText.trim() || isStreaming}
                        className="sci-chamfer-sm sci-chamfer-btn-primary inline-flex h-10 items-center gap-2 px-4 font-mono text-xs font-semibold uppercase tracking-wider text-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Send className="h-4 w-4" />
                        <span className="hidden sm:inline">Send</span>
                      </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[10px] tracking-wider text-slate-500 uppercase">
                      <span>
                        {wakeWordRequired
                          ? "Wake Word Active: 'Optimus' ya 'Prime' zaroori hai"
                          : "Direct Mode Active"}
                        {" · "}Audio: ElevenLabs
                      </span>
                      <span>
                        Admin PIN: &ldquo;Optimus admin&rdquo; · Exit: &ldquo;Optimus bye&rdquo;
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </main>
        </div>
      )}

      <AdminModal
        isOpen={adminOpen}
        userName={userName}
        wakeWordRequired={wakeWordRequired}
        onClose={() => setAdminOpen(false)}
        onResetUserName={handleResetUserName}
        onClearHistory={handleClearHistory}
        onToggleWakeWord={setWakeWordRequired}
      />
    </div>
  );
}
