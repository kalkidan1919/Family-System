"use client";

import React, { useState } from "react";
import {
  Sparkles,
  Send,
  Loader2,
  RotateCcw,
  AlertCircle,
  Calendar,
  Bot,
  User as UserIcon,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export interface AiChatTurn {
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

interface AnalyticsAiAssistantProps {
  endpoint: string;
  title: string;
  subtitle: string;
  range: string;
  dateFrom?: string;
  dateTo?: string;
  suggestedQuestions: string[];
  aiConfigured?: boolean;
  activeProvider?: string | null;
}

export function AnalyticsAiAssistant({
  endpoint,
  title,
  subtitle,
  range,
  dateFrom,
  dateTo,
  suggestedQuestions,
  aiConfigured,
  activeProvider,
}: AnalyticsAiAssistantProps) {
  const { tr } = useLanguage();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<AiChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rangeLabel =
    range === "custom" && dateFrom && dateTo
      ? `${dateFrom} → ${dateTo}`
      : range === "today"
      ? tr("Today")
      : range === "7d"
      ? tr("Last 7 Days")
      : range === "30d"
      ? tr("Last 30 Days")
      : range === "90d"
      ? tr("Last 90 Days")
      : range === "1y"
      ? tr("Last 12 Months")
      : tr("All Time");

  const askQuestion = async (rawQ?: string) => {
    const text = (rawQ ?? question).trim();
    if (!text || loading) return;

    setErrorMsg(null);
    const historyPayload = messages.map((m) => ({ role: m.role, content: m.content }));
    const nextMessages: AiChatTurn[] = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    if (!rawQ) setQuestion("");
    setLoading(true);

    const res = await apiRequest<{
      answer: string;
      provider: string;
      model: string;
      cached?: boolean;
    }>(endpoint, {
      method: "POST",
      body: JSON.stringify({
        question: text,
        range,
        ...(range === "custom" && dateFrom && dateTo ? { date_from: dateFrom, date_to: dateTo } : {}),
        history: historyPayload,
      }),
    });

    setLoading(false);

    if (!res.success || !res.data?.answer) {
      setErrorMsg(
        tr(
          res.error?.message ||
            "AI analytics assistant is temporarily unavailable. Your dashboard numbers above remain live and unaffected."
        )
      );
      return;
    }

    const badge = `${res.data.provider?.toUpperCase() || "AI"} · ${res.data.model || ""}${
      res.data.cached ? " (cached)" : ""
    }`;

    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: res.data!.answer, meta: badge },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void askQuestion();
  };

  const handleNewConversation = () => {
    setMessages([]);
    setErrorMsg(null);
    setQuestion("");
  };

  return (
    <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#F2ECE1] dark:border-[#242429] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EADBC8] dark:border-[#3A2F22] text-[#C18B58] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr(title)}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EADBC8] dark:border-[#3A2F22] px-2.5 py-0.5 text-[10px] font-semibold text-[#9C6635] dark:text-[#E4BD88]">
                <Calendar className="w-3 h-3" />
                <span>{rangeLabel}</span>
              </span>
              {aiConfigured === false ? (
                <span className="rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  {tr("Provider Key Needed")}
                </span>
              ) : activeProvider ? (
                <span className="rounded-full bg-[#EAF3EC] dark:bg-[#1E3325] px-2 py-0.5 text-[10px] font-semibold text-[#4A7C59] dark:text-[#7BE0A3]">
                  {activeProvider.toUpperCase()} {tr("Connected")}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">{tr(subtitle)}</p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleNewConversation}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-1.5 text-xs font-semibold text-[#5A5A5A] dark:text-[#D4D4DC] hover:border-[#C18B58] transition-colors self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>{tr("New Conversation")}</span>
          </button>
        )}
      </div>

      {/* Suggested Starter Prompts */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A8174] dark:text-[#9898A4] mb-2">
          {tr("Suggested questions")}
        </p>
        <div className="flex flex-wrap gap-2">
          {suggestedQuestions.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void askQuestion(q)}
              className="text-left rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-1.5 text-xs text-[#2B2B2B] dark:text-[#E4E4E7] hover:border-[#C18B58] hover:bg-[#FAF5EE] dark:hover:bg-[#241E17] transition-colors disabled:opacity-60"
            >
              {tr(q)}
            </button>
          ))}
        </div>
      </div>

      {/* Session Conversation History */}
      {messages.length > 0 && (
        <div className="space-y-3 max-h-96 overflow-y-auto pr-1 rounded-xl border border-[#F2ECE1] dark:border-[#242429] bg-[#FAF8F5]/60 dark:bg-[#101013] p-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2.5 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "assistant" && (
                <div className="w-7 h-7 rounded-lg bg-[#C18B58] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                  msg.role === "user"
                    ? "bg-[#2B2B2B] dark:bg-[#C18B58] text-white"
                    : "bg-white dark:bg-[#18181D] border border-[#EAE3D6] dark:border-[#2D2D34] text-[#2B2B2B] dark:text-[#F4F4F5]"
                }`}
              >
                <p>{msg.content}</p>
                {msg.meta && (
                  <p className="mt-1.5 text-[10px] text-[#8A8174] dark:text-[#9898A4] font-mono">
                    {msg.meta}
                  </p>
                )}
              </div>
              {msg.role === "user" && (
                <div className="w-7 h-7 rounded-lg bg-[#EAE3D6] dark:bg-[#242429] text-[#5A5A5A] dark:text-[#D4D4DC] flex items-center justify-center shrink-0 mt-0.5">
                  <UserIcon className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
              <span>{tr("Analyzing live dashboard metrics...")}</span>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Question Input */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          maxLength={1000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={tr("Ask a question or follow up about these analytics...")}
          className="flex-1 rounded-xl border border-[#D5C9B8] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#101013] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58]/70 focus:border-[#C18B58]"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C18B58] hover:bg-[#A97544] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          <span>{loading ? tr("Analyzing...") : tr("Ask AI")}</span>
        </button>
      </form>
    </div>
  );
}
