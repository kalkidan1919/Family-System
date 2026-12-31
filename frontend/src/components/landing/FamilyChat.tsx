"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { Pause, Pin, Play } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, LEAD, Reveal, SECTION } from "./Reveal";

type Message = { who: string; text?: string; photo?: string; voice?: boolean; hearts?: number };
type Group = { name: string; people: number; pinned: string; messages: Message[]; replies: [string, Message][] };

const GROUPS: Group[] = [
  {
    name: "Family Circle",
    people: 18,
    pinned: "Coffee at Grandmother's, Sunday at 3",
    messages: [
      { who: "Hirut", text: "Look what I found in the old trunk.", photo: "era-1950s-sepia", hearts: 4 },
      { who: "Almaz", voice: true, hearts: 7 },
    ],
    replies: [
      ["Who are they?", { who: "Hirut", text: "Your great-grandparents, in 1954!" }],
      ["I will be there on Sunday", { who: "Almaz", text: "Then I will make extra bread." }],
    ],
  },
  {
    name: "Wedding planning",
    people: 6,
    pinned: "The guest list closes on Friday",
    messages: [
      { who: "Selam", text: "Two hundred guests, and counting." },
      { who: "Dawit", text: "Your uncle just invited his whole street.", hearts: 5 },
    ],
    replies: [
      ["I can bring the drums", { who: "Selam", text: "Yes! Now it is a real wedding." }],
      ["Send me the address", { who: "Dawit", text: "It is on the event page, with directions." }],
    ],
  },
];

function Voice() {
  const { tr } = useLanguage();
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setPlaying(false), 5000);
    return () => window.clearTimeout(timer);
  }, [playing]);
  return (
    <span className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => setPlaying(!playing)}
        aria-label={playing ? tr("Pause") : tr("Play")}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-dark"
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
      </button>
      <span className="flex h-8 w-36 items-center gap-[3px]" aria-hidden="true">
        {[10, 18, 26, 14, 30, 20, 28, 12, 24, 30, 16, 22, 28, 14, 20, 10].map((h, i) => (
          <span key={i} className={`flex-1 rounded-full bg-[#C18B58] ${playing ? "kk-wave" : ""}`} style={{ height: h, animationDelay: `${(i % 6) * 0.12}s` }} />
        ))}
      </span>
      <span className="text-[13px] tabular-nums text-[#6B6357] dark:text-[#B9AA95]">0:42</span>
    </span>
  );
}

function Bubble({ m }: { m: Message }) {
  const { tr } = useLanguage();
  const [loved, setLoved] = useState(false);
  const mine = !m.who;
  return (
    <motion.li
      initial={{ opacity: 0, y: 16, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 210, damping: 21 }}
      className={`w-fit max-w-[82%] ${mine ? "ml-auto" : ""}`}
    >
      <div className={`rounded-2xl px-4 py-2.5 text-[15.5px] ${mine ? "rounded-br-md bg-brand text-white" : "rounded-bl-md bg-white shadow-sm dark:bg-[#242429]"}`}>
        {m.who && <span className="block text-[13px] font-bold text-brand-ink">{tr(m.who)}</span>}
        {m.photo && (
          <span className="relative my-1.5 block h-36 w-56 max-w-full overflow-hidden rounded-xl">
            <Image src={`/assets/onboarding/${m.photo}.jpg`} alt="" fill sizes="224px" className="object-cover object-[center_20%]" />
          </span>
        )}
        {m.voice && <Voice />}
        {m.text && tr(m.text)}
      </div>
      {m.hearts && (
        <button
          type="button"
          aria-pressed={loved}
          aria-label={tr("React")}
          onClick={() => setLoved(!loved)}
          className={`mt-1 rounded-full border px-2.5 py-0.5 text-[13px] tabular-nums transition-colors ${
            loved ? "border-brand bg-[#F3E3CB] dark:bg-[#3A2A1A]" : "border-[#E4DDD0] bg-white hover:border-brand dark:border-[#34343C] dark:bg-[#1C1C20]"
          }`}
        >
          ❤️ {m.hearts + (loved ? 1 : 0)}
        </button>
      )}
    </motion.li>
  );
}

/** A working corner of the family chat: change group, react, play a voice note, or answer. */
export function FamilyChat() {
  const { tr } = useLanguage();
  const [open, setOpen] = useState(0);
  const [said, setSaid] = useState<Message[][]>([[], []]);
  const [used, setUsed] = useState<string[]>([]);
  const [writing, setWriting] = useState("");
  const timer = useRef<number>();
  const list = useRef<HTMLUListElement | null>(null);
  const group = GROUPS[open];

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [said, writing]);

  const add = (at: number, m: Message) => setSaid((all) => all.map((g, i) => (i === at ? [...g, m] : g)));
  const reply = (text: string, answer: Message) => {
    const at = open;
    setUsed((u) => [...u, text]);
    add(at, { who: "", text });
    setWriting(answer.who);
    timer.current = window.setTimeout(() => {
      setWriting("");
      add(at, answer);
    }, 1500);
  };

  return (
    <section id="family-chat" className="scroll-mt-16 bg-white py-20 dark:bg-[#111115] sm:py-28">
      <div className={`${SECTION} grid items-center gap-12 lg:grid-cols-2`}>
        <Reveal>
          <h2 className={HEADING}>{tr("The family group chat, finally in its own home")}</h2>
          <p className={LEAD}>
            {tr("If your family uses Telegram, you already know how this works. Make public or private groups, send voice notes, photos and files, pin what matters and react to the rest.")}
          </p>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-[#5F574D] dark:text-[#B9AA95]">
            {tr("Only people you have welcomed into the family can be in it.")}
          </p>
        </Reveal>
        <Reveal delay={0.1} className="overflow-hidden rounded-3xl border border-[#E4DDD0] bg-[#F6F1E9] dark:border-[#2D2D34] dark:bg-[#17171B]">
          <div className="flex gap-1 border-b border-[#E4DDD0] p-2 dark:border-[#2D2D34]">
            {GROUPS.map((g, i) => (
              <button
                key={g.name}
                type="button"
                aria-pressed={i === open}
                disabled={!!writing}
                onClick={() => setOpen(i)}
                className={`flex-1 rounded-2xl px-4 py-2.5 text-left transition-colors ${i === open ? "bg-[#1D140D] text-white" : "hover:bg-white dark:hover:bg-[#242429]"}`}
              >
                <span className="block font-serif text-[16px] font-semibold leading-tight">{tr(g.name)}</span>
                <span className={`text-[13px] ${i === open ? "text-[#F3C98B]" : "text-[#6B6357] dark:text-[#B9AA95]"}`}>{g.people} {tr("members")}</span>
              </button>
            ))}
          </div>
          <p className="flex items-center gap-2 border-b border-[#E4DDD0] px-5 py-2.5 text-[14px] dark:border-[#2D2D34]">
            <Pin className="h-3.5 w-3.5 shrink-0 text-brand-ink" /> {tr(group.pinned)}
          </p>
          <ul ref={list} key={open} className="kk-thin-scroll h-[400px] space-y-3 overflow-y-auto p-5" aria-live="polite">
            {[...group.messages, ...said[open]].map((m, i) => (
              <Bubble key={i} m={m} />
            ))}
            <AnimatePresence>
              {writing && (
                <motion.li initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[14px] italic text-[#6B6357] dark:text-[#B9AA95]">
                  {tr(writing)} {tr("is writing…")}
                </motion.li>
              )}
            </AnimatePresence>
          </ul>
          <div className="flex min-h-[62px] flex-wrap items-center gap-2 border-t border-[#E4DDD0] px-4 py-3 dark:border-[#2D2D34]">
            {group.replies.filter(([text]) => !used.includes(text)).map(([text, answer]) => (
              <button
                key={text}
                type="button"
                disabled={!!writing}
                onClick={() => reply(text, answer)}
                className="rounded-full border border-brand px-4 py-2 text-[14px] font-semibold text-brand-ink transition-colors hover:bg-brand hover:text-white disabled:opacity-50"
              >
                {tr(text)}
              </button>
            ))}
            {group.replies.every(([text]) => used.includes(text)) && !writing && (
              <span className="px-1 text-[14px] text-[#6B6357] dark:text-[#B9AA95]">{tr("Your own family is the best part. Invite them in.")}</span>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
