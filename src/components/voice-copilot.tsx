import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  BellRing,
  Bot,
  KeyRound,
  Languages,
  Mic,
  MicOff,
  Send,
  Settings2,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLoanStore } from "@/components/loan-store";
import {
  answerPortalQuestion,
  ELEVENLABS_VOICES,
  explainRoute,
  formatAuditEventForVoice,
  speakText,
  stopAllVoice,
  type PortalLiveContext,
  type VoiceLang,
} from "@/lib/voice-assistant";

interface ChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  lang: VoiceLang;
}

interface ActionPopup {
  id: string;
  caseId: string;
  action: string;
  spokenText: string;
  isBlocked: boolean;
}

const STORAGE_KEY = "recoveriq_elevenlabs_key";
const STORAGE_VOICE = "recoveriq_elevenlabs_voice";

const QUICK_CHIPS: Record<VoiceLang, { label: string; prompt: string }[]> = {
  en: [
    { label: "Explain This Page", prompt: "Explain this page" },
    { label: "3 Demo Journeys", prompt: "Explain the 3 demo journeys" },
    { label: "Payment-Truth Gate", prompt: "How does payment truth gate work?" },
    { label: "Cat A/B Flexibility", prompt: "Explain Category A and B EMI flexibility" },
    { label: "RBI Guardrails", prompt: "Explain RBI guardrails and dispute holds" },
  ],
  hi: [
    { label: "इस पेज को समझाओ", prompt: "इस पेज को समझाओ" },
    { label: "3 डेमो जर्नी", prompt: "3 डेमो जर्नी समझाओ" },
    { label: "पेमेंट-ट्रुथ गेट", prompt: "पेमेंट-ट्रुथ गेट कैसे काम करता है?" },
    { label: "EMI फ्लेक्सिबिलिटी", prompt: "कैटेगरी A और B EMI फ्लेक्सिबिलिटी समझाओ" },
    { label: "RBI नियम", prompt: "RBI गाइडलाइंस और डिस्प्यूट होल्ड समझाओ" },
  ],
};

export function VoiceCopilot() {
  const { role, cases, auditLog, offlineQueue, simulatedHourIst } = useLoanStore();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [open, setOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [lang, setLang] = useState<VoiceLang>("en");
  const [autoVoiceAlerts, setAutoVoiceAlerts] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [providerBadge, setProviderBadge] = useState<"elevenlabs" | "browser">("browser");

  const [apiKey, setApiKey] = useState<string>(() =>
    typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) ?? "" : "",
  );
  const [voiceId, setVoiceId] = useState<string>(() =>
    typeof window !== "undefined" ? localStorage.getItem(STORAGE_VOICE) ?? ELEVENLABS_VOICES[0]!.id : ELEVENLABS_VOICES[0]!.id,
  );

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "msg-welcome",
      sender: "assistant",
      lang: "en",
      text: "Hi! I am Recover-IQ Voice Co-Pilot (ElevenLabs + Bilingual EN/HI). Click 'Explain This Page' or ask me anything, and I will also announce live portal actions via voice popups.",
    },
  ]);

  const [popup, setPopup] = useState<ActionPopup | null>(null);
  const lastAuditIdRef = useRef<string | undefined>(auditLog[0]?.id);

  const liveContext: PortalLiveContext = {
    pathname,
    role,
    activeCases: cases.filter((c) => c.status !== "Resolved").length,
    holdsCount: cases.filter(
      (c) =>
        c.status === "Dispute Hold" ||
        c.status === "Hardship Review" ||
        c.status === "Pending Payment Verification",
    ).length,
    pendingReviews: cases.filter(
      (c) => c.managerDecision === "Pending Review" || c.flexibility.status === "Requested",
    ).length,
    offlineQueueCount: offlineQueue.length,
    simulatedHourIst,
  };

  const triggerSpeak = async (text: string, targetLang: VoiceLang) => {
    setIsSpeaking(true);
    const res = await speakText({ text, lang: targetLang, apiKey, voiceId });
    if (res.provider === "elevenlabs") setProviderBadge("elevenlabs");
    else if (res.provider === "browser") setProviderBadge("browser");
    setTimeout(() => setIsSpeaking(false), 1800);
  };

  // Detect any new portal action in auditLog and trigger Voice Notification Popup
  useEffect(() => {
    const latest = auditLog[0];
    if (!latest || latest.id === lastAuditIdRef.current) return;
    lastAuditIdRef.current = latest.id;

    const spokenText = formatAuditEventForVoice(latest, lang);
    const isBlocked =
      latest.policyRule?.startsWith("BLOCKED") || latest.action.toLowerCase().includes("blocked");

    setPopup({
      id: latest.id,
      caseId: latest.caseId,
      action: latest.action,
      spokenText,
      isBlocked,
    });

    if (autoVoiceAlerts) {
      void triggerSpeak(spokenText, lang);
    }

    const timer = setTimeout(() => {
      setPopup((prev) => (prev?.id === latest.id ? null : prev));
    }, 9000);
    return () => clearTimeout(timer);
  }, [auditLog, lang, autoVoiceAlerts]);

  const handleSaveKey = (val: string) => {
    setApiKey(val);
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, val);
    }
  };

  const handleSelectVoice = (val: string) => {
    setVoiceId(val);
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_VOICE, val);
    }
  };

  const handleAsk = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: trimmed,
      lang,
    };
    const replyText = answerPortalQuestion(trimmed, lang, liveContext);
    const botMsg: ChatMessage = {
      id: `a-${Date.now() + 1}`,
      sender: "assistant",
      text: replyText,
      lang,
    };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    setInput("");
    await triggerSpeak(replyText, lang);
  };

  const handleExplainCurrentPage = async () => {
    const text = explainRoute(liveContext, lang);
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        sender: "assistant",
        text,
        lang,
      },
    ]);
    await triggerSpeak(text, lang);
  };

  const handleToggleMic = () => {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: "assistant",
          lang,
          text:
            lang === "hi"
              ? "इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है — कृपया टेक्स्ट में पूछें।"
              : "Voice mic input is not supported in this browser — please type your question.",
        },
      ]);
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = lang === "hi" ? "hi-IN" : "en-IN";
    recognition.interimResults = false;
    setIsListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) void handleAsk(transcript);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  return (
    <>
      {/* Live Action Voice Notification Popup (Bottom-Left) */}
      {popup && (
        <div
          className={`fixed bottom-5 left-5 z-50 w-80 max-w-[calc(100vw-2.5rem)] rounded-xl border bg-white p-3.5 shadow-xl transition-all ${
            popup.isBlocked ? "border-destructive/40 ring-2 ring-destructive/15" : "border-sky-300 ring-2 ring-sky-200/60"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`flex size-7 items-center justify-center rounded-lg ${
                  popup.isBlocked ? "bg-destructive/15 text-destructive" : "bg-primary/10 text-primary"
                }`}
              >
                <BellRing className="size-4" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                  Voice Action Alert · {popup.caseId}
                </p>
                <p className="text-xs font-medium text-foreground line-clamp-1">{popup.action}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPopup(null)}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Dismiss notification"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <p className="mt-2 rounded-md bg-muted/70 px-2.5 py-1.5 text-xs text-foreground">
            {popup.spokenText}
          </p>
          <div className="mt-2 flex items-center justify-between">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 text-[11px]"
              onClick={() => void triggerSpeak(popup.spokenText, lang)}
            >
              <Volume2 className="size-3" />
              Replay Voice
            </Button>
            <button
              type="button"
              onClick={() => {
                setAutoVoiceAlerts(!autoVoiceAlerts);
                if (autoVoiceAlerts) stopAllVoice();
              }}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              {autoVoiceAlerts ? "Mute Auto-Voice" : "Enable Auto-Voice"}
            </button>
          </div>
        </div>
      )}

      {/* Floating Voice Co-Pilot Trigger & Panel (Bottom-Right) */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
        {open && (
          <div className="flex h-[32rem] w-[24rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-[oklch(0.22_0.09_292)] via-[oklch(0.32_0.13_288)] to-[oklch(0.48_0.14_235)] px-4 py-3 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-sky-400 text-slate-950">
                  <Bot className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold leading-none">Recover-IQ Voice AI</p>
                  <p className="mt-1 text-[10px] text-sky-200">
                    {apiKey.trim() || providerBadge === "elevenlabs"
                      ? "ElevenLabs Pro Multilingual v2"
                      : "Instant Voice (Add ElevenLabs Key for Pro)"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 text-white hover:bg-white/15"
                  title="Switch English / Hindi"
                  onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
                >
                  <Languages className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 text-white hover:bg-white/15"
                  title={autoVoiceAlerts ? "Mute auto voice alerts" : "Enable auto voice alerts"}
                  onClick={() => {
                    setAutoVoiceAlerts(!autoVoiceAlerts);
                    if (autoVoiceAlerts) stopAllVoice();
                  }}
                >
                  {autoVoiceAlerts ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 text-white hover:bg-white/15"
                  title="ElevenLabs API & Voice Settings"
                  onClick={() => setShowSettings((s) => !s)}
                >
                  <Settings2 className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 text-white hover:bg-white/15"
                  onClick={() => setOpen(false)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            </div>

            {/* Language + Quick Explain Bar */}
            <div className="flex items-center justify-between border-b bg-sky-50/70 px-3 py-2">
              <div className="flex rounded-md border bg-white p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`rounded px-2 py-0.5 transition-colors ${
                    lang === "en" ? "bg-primary text-white" : "text-muted-foreground"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLang("hi")}
                  className={`rounded px-2 py-0.5 transition-colors ${
                    lang === "hi" ? "bg-primary text-white" : "text-muted-foreground"
                  }`}
                >
                  हिंदी
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {isSpeaking && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2 text-[11px] text-destructive"
                    onClick={() => {
                      stopAllVoice();
                      setIsSpeaking(false);
                    }}
                  >
                    <Square className="size-2.5 fill-current" />
                    Stop
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-[11px]"
                  onClick={() => void handleExplainCurrentPage()}
                >
                  <Sparkles className="size-3" />
                  {lang === "hi" ? "पेज समझाओ" : "Explain Page"}
                </Button>
              </div>
            </div>

            {/* Optional ElevenLabs Settings Panel */}
            {showSettings && (
              <div className="space-y-2.5 border-b bg-muted/50 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <KeyRound className="size-3.5 text-primary" />
                  <span>ElevenLabs Pro Voice Configuration</span>
                </div>
                <Input
                  type="password"
                  placeholder="Paste ElevenLabs xi-api-key (stored locally)"
                  value={apiKey}
                  onChange={(e) => handleSaveKey(e.target.value)}
                  className="h-8 bg-white text-xs"
                />
                <div className="flex gap-2">
                  <Select value={voiceId} onValueChange={handleSelectVoice}>
                    <SelectTrigger className="h-8 flex-1 bg-white text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ELEVENLABS_VOICES.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.name} ({v.accent})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-8 text-xs"
                    onClick={() =>
                      void triggerSpeak(
                        lang === "hi"
                          ? "नमस्ते, मैं रिकवर-IQ प्रो वॉइस असिस्टेंट हूँ।"
                          : "Hello, I am Recover-IQ Pro Voice Assistant powered by ElevenLabs.",
                        lang,
                      )
                    }
                  >
                    Test Voice
                  </Button>
                </div>
              </div>
            )}

            {/* Chat Messages */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.sender === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3 py-2 leading-relaxed ${
                      m.sender === "user"
                        ? "bg-primary text-primary-foreground"
                        : "border border-sky-100 bg-sky-50/60 text-foreground"
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.sender === "assistant" && (
                      <button
                        type="button"
                        onClick={() => void triggerSpeak(m.text, m.lang)}
                        className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
                      >
                        <Volume2 className="size-3" />
                        {m.lang === "hi" ? "सुनें" : "Listen"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Quick Chips */}
            <div className="flex gap-1.5 overflow-x-auto border-t bg-muted/30 px-3 py-2">
              {QUICK_CHIPS[lang].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => void handleAsk(chip.prompt)}
                  className="shrink-0 rounded-full border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-sky-50"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk(input);
              }}
              className="flex items-center gap-1.5 border-t bg-white p-2.5"
            >
              <Button
                type="button"
                size="icon"
                variant={isListening ? "destructive" : "outline"}
                className="size-8 shrink-0"
                onClick={handleToggleMic}
                title="Voice input (English / Hindi)"
              >
                {isListening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
              </Button>
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={lang === "hi" ? "हिंदी या English में पूछें..." : "Ask in English or Hindi..."}
                className="h-8 text-xs"
              />
              <Button type="submit" size="icon" className="size-8 shrink-0" disabled={!input.trim()}>
                <Send className="size-3.5" />
              </Button>
            </form>
          </div>
        )}

        {/* Floating Toggle Button */}
        <Button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="h-12 gap-2 rounded-full bg-gradient-to-r from-[oklch(0.28_0.12_292)] to-[oklch(0.50_0.15_235)] px-5 text-white shadow-xl hover:opacity-95"
        >
          <Volume2 className={`size-4 ${isSpeaking ? "animate-pulse text-sky-300" : "text-sky-200"}`} />
          <span className="text-sm font-semibold">Recover-IQ Voice AI</span>
          <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold uppercase">
            {lang === "hi" ? "HI" : "EN"}
          </span>
        </Button>
      </div>
    </>
  );
}
