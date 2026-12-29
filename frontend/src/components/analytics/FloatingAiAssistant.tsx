"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowUpRight,
  Bot,
  Calendar,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
  Sparkles,
  User as UserIcon,
  X,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export interface FloatingAiAction {
  label: string;
  href: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
  actions?: FloatingAiAction[];
}

export interface OpenAiAssistantEventDetail {
  prompt?: string;
  range?: string;
}

const RANGE_OPTIONS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "1y", label: "12M" },
  { id: "all", label: "All" },
] as const;

export function openKinKeepAiAssistant(detail?: OpenAiAssistantEventDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<OpenAiAssistantEventDetail>("kinkeep:open-ai-assistant", { detail }));
}

interface FloatingAiAssistantProps {
  mode: "workspace" | "admin";
  familySlug?: string;
  familyName?: string;
}

export function FloatingAiAssistant({
  mode,
  familySlug = "",
  familyName = "",
}: FloatingAiAssistantProps) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();

  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<string>("30d");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const isFamilyChatRoute = mode === "workspace" && pathname.endsWith("/chat");

  const endpoint =
    mode === "admin"
      ? "/api/v1/platform-admin/analytics/ai-insights/"
      : `/api/v1/families/by-slug/${familySlug}/analytics/ai-insights`;

  const suggestedQuestions =
    mode === "admin"
      ? [
          "What is the current growth rate of KinKeep?",
          "How has our subscription revenue changed?",
          "Which subscription plan is most popular?",
          "Are there unusual changes in platform activity?",
          "Which areas need administrative attention?",
        ]
      : [
          "How many members are currently in our family workspace?",
          "What progress have we made in documenting our family history?",
          "How many relationships are confirmed or awaiting review?",
          "What areas of our family documentation need more attention?",
          "Compare our current activity with the previous period.",
        ];

  const defaultActions: FloatingAiAction[] =
    mode === "admin"
      ? [
          { label: tr("Billing & Plans"), href: "/admin/billing?tab=payments" },
          { label: tr("Support Queue"), href: "/admin/support" },
          { label: tr("Audit Logs"), href: "/admin/audit-logs" },
        ]
      : [
          { label: tr("Family Tree"), href: `/${familySlug}/tree` },
          { label: tr("Memories Vault"), href: `/${familySlug}/memories` },
          { label: tr("Review Proposals"), href: `/${familySlug}/tree/proposals` },
        ];

  const welcomeMessage: ChatMessage = {
    id: "welcome",
    role: "assistant",
    content:
      mode === "admin"
        ? tr(
            "Selam! I'm your KinKeep Admin AI Assistant. Ask me about user growth, verified ETB/USD revenue, subscriptions, failed payments, or unusual activity based on live PostgreSQL metrics."
          )
        : tr(
            `Selam! I'm your KinKeep AI Assistant for ${familyName || "your family space"}. Ask me about family members, documented generations, pending relationship reviews, stories, or vault activity.`
          ),
    actions: defaultActions.slice(0, 2),
  };

  useEffect(() => {
    setMessages([welcomeMessage]);
    setErrorMsg(null);
    // Reset welcome conversation when switching workspace or mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, familySlug, familyName]);

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
      }, 60);
    }
  }, [messages, open, loading]);

  const sendQuestion = async (rawQ?: string, overrideRange?: string) => {
    const clean = (rawQ ?? input).trim();
    if (!clean || loading) return;
    if (mode === "workspace" && !familySlug) return;

    setErrorMsg(null);
    const activeRange = overrideRange || range;
    const historyPayload = messages
      .filter((m) => m.id !== "welcome")
      .map((m) => ({ role: m.role, content: m.content }));

    const userTurn: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: clean,
    };

    setMessages((prev) => [...prev, userTurn]);
    if (!rawQ) setInput("");
    setLoading(true);

    const res = await apiRequest<{
      answer: string;
      provider: string;
      model: string;
      cached?: boolean;
    }>(endpoint, {
      method: "POST",
      body: JSON.stringify({
        question: clean,
        range: activeRange,
        history: historyPayload,
      }),
    });

    setLoading(false);

    if (!res.success || !res.data?.answer) {
      setErrorMsg(
        tr(
          res.error?.message ||
            "AI analytics assistant is temporarily unavailable. Your live dashboard metrics remain accurate."
        )
      );
      return;
    }

    const badge = `${res.data.provider?.toUpperCase() || "AI"} · ${res.data.model || ""}${
      res.data.cached ? " (cached)" : ""
    }`;

    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: res.data!.answer,
        meta: badge,
      },
    ]);
  };

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<OpenAiAssistantEventDetail | undefined>;
      const detail = custom.detail;
      setOpen(true);
      if (detail?.range) {
        setRange(detail.range);
      }
      if (detail?.prompt) {
        void sendQuestion(detail.prompt, detail.range);
      }
    };
    window.addEventListener("kinkeep:open-ai-assistant", handler);
    return () => window.removeEventListener("kinkeep:open-ai-assistant", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, familySlug, mode, range, loading, messages]);

  if (isFamilyChatRoute) {
    return null;
  }

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // Clipboard unavailable in some restricted contexts
    }
  };

  const handleReset = () => {
    setMessages([welcomeMessage]);
    setErrorMsg(null);
    setInput("");
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-label={mode === "admin" ? tr("KinKeep Admin AI Assistant") : tr("KinKeep Family AI Assistant")}
            className="w-[calc(100vw-2rem)] sm:w-[410px] h-[520px] max-h-[80vh] rounded-3xl border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#141417] shadow-[0_24px_70px_rgba(24,23,22,0.26)] dark:shadow-[0_24px_70px_rgba(0,0,0,0.7)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3.5 bg-gradient-to-r from-[#241B12] to-[#3B2A1A] text-white shrink-0 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#C18B58] flex items-center justify-center shrink-0 shadow-xs">
                    <Bot className="w-4 h-4 text-white" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-tight truncate">
                      {mode === "admin" ? tr("KinKeep Admin AI") : tr("KinKeep Family AI")}
                    </p>
                    <p className="text-[10px] text-[#EADBC8] flex items-center gap-1 truncate">
                      <Sparkles className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">
                        {mode === "admin"
                          ? tr("Live platform PostgreSQL insights")
                          : `${familyName || tr("Family Workspace")} · ${tr("Tenant isolated")}`}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {messages.length > 1 && (
                    <button
                      type="button"
                      onClick={handleReset}
                      title={tr("New Conversation")}
                      aria-label={tr("New Conversation")}
                      className="cursor-pointer p-1.5 rounded-full hover:bg-white/15 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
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

              {/* Quick Time Window Selector inside Chatbot */}
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 text-[#EADBC8]">
                  <Calendar className="w-3 h-3 text-[#E4BD88]" />
                  <span>{tr("Data Window")}:</span>
                </span>
                <div className="inline-flex items-center rounded-lg bg-black/25 p-0.5">
                  {RANGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRange(opt.id)}
                      className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                        range === opt.id
                          ? "bg-[#C18B58] text-white"
                          : "text-[#EADBC8]/80 hover:text-white"
                      }`}
                    >
                      {tr(opt.label)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Chat Messages */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#FAF7F2] dark:bg-[#0E0E12]"
            >
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div className={`flex items-start gap-2 max-w-[90%] ${m.role === "user" ? "flex-row-reverse" : ""}`}>
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        m.role === "user"
                          ? "bg-[#2B2B2B] dark:bg-[#34343C] text-white"
                          : "bg-[#C18B58]/15 text-[#C18B58] border border-[#C18B58]/30"
                      }`}
                    >
                      {m.role === "user" ? <UserIcon className="w-3 h-3" /> : <Bot className="w-3.5 h-3.5" />}
                    </div>

                    <div
                      className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                        m.role === "user"
                          ? "bg-[#C18B58] text-white rounded-br-sm"
                          : "bg-white dark:bg-[#18181D] border border-[#EAE3D6] dark:border-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-bl-sm shadow-xs"
                      }`}
                    >
                      <p>{m.content}</p>
                      {m.meta && (
                        <div className="mt-1.5 pt-1 border-t border-[#F2ECE1] dark:border-[#242429] flex items-center justify-between gap-2 text-[10px] text-[#8A8174] dark:text-[#9898A4] font-mono">
                          <span className="truncate">{m.meta}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(m.id, m.content)}
                            className="inline-flex items-center gap-1 hover:text-[#C18B58] transition-colors shrink-0"
                            title={tr("Copy answer")}
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#4A7C59]" />
                                <span className="text-[#4A7C59]">{tr("Copied")}</span>
                              </>
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-1.5 pl-8 flex flex-wrap gap-1.5">
                      {m.actions.map((act) => (
                        <button
                          key={act.href + act.label}
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            router.push(act.href);
                          }}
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
                <div className="flex items-center gap-2 text-xs text-[#8A8174] pl-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C18B58]" />
                  <span>{tr("Analyzing live dashboard metrics...")}</span>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Suggested Questions */}
              <div className="pt-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A8174] dark:text-[#9898A4] mb-1.5">
                  {tr("Suggested questions")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedQuestions.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => void sendQuestion(prompt)}
                      className="cursor-pointer text-left rounded-xl border border-[#E4DDD0] dark:border-[#2D2D34] bg-white dark:bg-[#18181D] hover:border-[#C18B58] hover:bg-[#FAF5EE] dark:hover:bg-[#241E17] px-2.5 py-1.5 text-[11px] text-[#4D4740] dark:text-[#D4D4DC] transition-colors disabled:opacity-50"
                    >
                      {tr(prompt)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuestion();
              }}
              className="p-3 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                maxLength={1000}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={tr("Ask AI about your analytics or family...")}
                className="flex-1 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF9F6] dark:bg-[#1A1A20] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label={tr("Send question")}
                className="cursor-pointer p-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7345] disabled:opacity-50 text-white transition-colors"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Toggle Pill Button matching Ask KinKeep design */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? tr("Close KinKeep Assistant") : tr("Ask KinKeep AI")}
        aria-expanded={open}
        className="cursor-pointer group inline-flex items-center gap-2.5 rounded-full bg-[#241B12] dark:bg-[#C18B58] hover:bg-[#C18B58] dark:hover:bg-[#AA7345] text-white px-4 py-3 shadow-[0_12px_32px_rgba(24,23,22,0.28)] border border-[#C18B58]/50 transition-all hover:scale-[1.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88]"
      >
        {open ? (
          <X className="w-5 h-5" />
        ) : (
          <span className="relative flex items-center justify-center">
            <MessageCircle className="w-5 h-5 text-[#E4BD88] dark:text-white group-hover:text-white" />
            <Sparkles className="w-2.5 h-2.5 text-[#E4BD88] dark:text-white absolute -top-1 -right-1.5" />
          </span>
        )}
        <span className="text-xs font-semibold tracking-wide">
          {open ? tr("Close") : tr("Ask KinKeep AI")}
        </span>
      </button>
    </div>
  );
}
