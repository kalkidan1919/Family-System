"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  Bot,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiRequest } from "@/services/api";

interface QuickAction {
  label: string;
  href: string;
}

interface BotMessage {
  id: string;
  sender: "bot" | "visitor";
  text: string;
  quickActions?: QuickAction[];
}

const VISITOR_ROUTES = [
  "/",
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/terms",
  "/privacy",
  "/support",
];

const INITIAL_SUGGESTIONS_EN = [
  "What plans and pricing do you offer?",
  "How does Family Group Chat work?",
  "How do Events, QR & Ethiopian calendar work?",
  "Is my family space private?",
];

const INITIAL_SUGGESTIONS_AM = [
  "እቅዶች እና ዋጋዎች ስንት ናቸው?",
  "የቤተሰብ የቡድን ውይይት እንዴት ይሠራል?",
  "ዝግጅቶች፣ QR እና የኢትዮጵያ ቀን መቁጠሪያ እንዴት ይሠራሉ?",
  "የቤተሰብ ስፍራዬ የግል እና የተጠበቀ ነው?",
];

export function VisitorChatbotWidget() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { language, tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();

  const isVisitorSurface = VISITOR_ROUTES.includes(pathname);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [aiLive, setAiLive] = useState(false);
  const [messages, setMessages] = useState<BotMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const resetConversation = (langCode: string) => {
    setMessages([
      {
        id: "welcome",
        sender: "bot",
        text:
          langCode === "am"
            ? "ሰላም! እኔ የKinKeep መመሪያ ነኝ። ከመመዝገብዎ በፊት ስለ እቅዶች፣ የቤተሰብ ዛፍ፣ የቡድን ውይይት እና ዝግጅቶች ማንኛውንም ጥያቄ ይጠይቁኝ።"
            : "Selam! I'm the KinKeep Guide. Ask me anything about plans, pricing, Family Group Chat, Family Tree, or how to get started before signing up.",
        quickActions: [
          { label: langCode === "am" ? "በነጻ ይጀምሩ" : "Start Free Space", href: "/register" },
          { label: langCode === "am" ? "እቅዶችን ይመልከቱ" : "View Plans", href: "/#pricing" },
        ],
      },
    ]);
    setSuggestions(langCode === "am" ? INITIAL_SUGGESTIONS_AM : INITIAL_SUGGESTIONS_EN);
  };

  useEffect(() => {
    resetConversation(language);
  }, [language]);

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
      }, 60);
    }
  }, [messages, open]);

  if (!isVisitorSurface) return null;

  const navigateQuickAction = (href: string) => {
    setOpen(false);
    if (pathname === "/" && href.startsWith("/#")) {
      const targetId = href.slice(2);
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: shouldReduceMotion ? "auto" : "smooth" });
        return;
      }
    }
    router.push(href);
  };

  const sendQuestion = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || loading) return;

    const history = messages
      .filter((m) => m.id !== "welcome")
      .slice(-6)
      .map((m) => ({
        role: m.sender === "visitor" ? "user" : "assistant",
        content: m.text,
      }));

    const userMsg: BotMessage = {
      id: `v-${Date.now()}`,
      sender: "visitor",
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    const res = await apiRequest<{
      reply: string;
      mode?: "ai" | "guide";
      provider?: string;
      model?: string;
      quick_actions?: QuickAction[];
      suggested_prompts?: string[];
    }>("/api/v1/support/chatbot/", {
      method: "POST",
      body: JSON.stringify({ message: clean, language, history }),
    });

    setLoading(false);

    if (res.success && res.data?.reply) {
      if (res.data.mode === "ai") {
        setAiLive(true);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: res.data!.reply,
          quickActions: res.data!.quick_actions,
        },
      ]);
      if (Array.isArray(res.data.suggested_prompts) && res.data.suggested_prompts.length > 0) {
        setSuggestions(res.data.suggested_prompts);
      }
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text:
            res.error?.message ||
            (language === "am"
              ? "ይቅርታ፣ ምላሽ ማምጣት አልቻልኩም። እባክዎ ቆይተው እንደገና ይሞክሩ ወይም የእቅድ ክፍሉን ይመልከቱ።"
              : "Sorry, I could not reach the guide service right now. Feel free to explore Features or Pricing on this page."),
          quickActions: [
            { label: language === "am" ? "እቅዶችን ይመልከቱ" : "View Plans", href: "/#pricing" },
            { label: language === "am" ? "በነጻ ይጀምሩ" : "Start Free Space", href: "/register" },
          ],
        },
      ]);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-label={tr("KinKeep Visitor Assistant")}
            className="w-[calc(100vw-2.5rem)] sm:w-[390px] h-[500px] max-h-[80vh] rounded-3xl border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-[0_24px_70px_rgba(24,23,22,0.22)] dark:shadow-[0_24px_70px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden"
          >
            {/* Chatbot Header */}
            <div className="px-4 py-3.5 bg-gradient-to-r from-[#241B12] to-[#3B2A1A] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-[#C18B58] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-white" />
                </span>
                <div>
                  <p className="text-xs font-bold leading-tight">{tr("KinKeep Assistant")}</p>
                  <p className="text-[10px] text-[#EADBC8] flex items-center gap-1">
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>{aiLive ? tr("AI Powered Guide") : tr("Ask before signing up")}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => resetConversation(language)}
                  aria-label={tr("Reset conversation")}
                  title={tr("Reset conversation")}
                  className="cursor-pointer p-1.5 rounded-full hover:bg-white/15 transition-colors text-[#EADBC8] hover:text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={tr("Close")}
                  className="cursor-pointer p-1.5 rounded-full hover:bg-white/15 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Chat History */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#FAF7F2] dark:bg-[#0E0E12]"
            >
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.sender === "visitor" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                      m.sender === "visitor"
                        ? "bg-[#C18B58] text-white rounded-br-sm"
                        : "bg-white dark:bg-[#18181D] border border-[#EAE3D6] dark:border-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-bl-sm shadow-xs"
                    }`}
                  >
                    {m.text}
                  </div>

                  {m.quickActions && m.quickActions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {m.quickActions.map((act) => (
                        <button
                          key={act.href + act.label}
                          type="button"
                          onClick={() => navigateQuickAction(act.href)}
                          className="cursor-pointer inline-flex items-center gap-1 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58]/50 px-2.5 py-1 text-[11px] font-semibold text-[#9C6635] dark:text-[#E4BD88] hover:bg-[#C18B58] hover:text-white transition-colors"
                        >
                          <span>{act.label}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="flex items-center gap-2 text-xs text-[#8A8174]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C18B58]" />
                  <span>{tr("Thinking...")}</span>
                </div>
              )}

              {/* Quick Suggested Questions */}
              <div className="pt-1 flex flex-wrap gap-1.5">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={loading}
                    onClick={() => sendQuestion(prompt)}
                    className="cursor-pointer text-left rounded-xl border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#18181D] hover:border-[#C18B58] disabled:opacity-50 px-2.5 py-1.5 text-[11px] text-[#4D4740] dark:text-[#D4D4DC] transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendQuestion(input);
              }}
              className="p-3 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={tr("Ask about plans, features, or setup...")}
                className="flex-1 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF9F6] dark:bg-[#1A1A20] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label={tr("Send question")}
                className="cursor-pointer p-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7345] disabled:opacity-50 text-white transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? tr("Close KinKeep Assistant") : tr("Ask KinKeep Assistant")}
        aria-expanded={open}
        className="cursor-pointer group inline-flex items-center gap-2.5 rounded-full bg-[#241B12] dark:bg-[#C18B58] hover:bg-[#C18B58] dark:hover:bg-[#AA7345] text-white px-4 py-3 shadow-[0_12px_32px_rgba(24,23,22,0.28)] border border-[#C18B58]/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88]"
      >
        {open ? (
          <X className="w-5 h-5" />
        ) : (
          <MessageCircle className="w-5 h-5 text-[#E4BD88] dark:text-white group-hover:text-white" />
        )}
        <span className="text-xs font-semibold">{open ? tr("Close") : tr("Ask KinKeep")}</span>
      </button>
    </div>
  );
}
