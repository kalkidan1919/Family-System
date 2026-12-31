"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { formatDuration } from "./types";

interface VoiceMessagePlayerProps {
  src: string;
  isMine: boolean;
  label: string;
}

export function VoiceMessagePlayer({ src, isMine, label }: VoiceMessagePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCurrentTime(el.currentTime || 0);
    const onLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("durationchange", onLoaded);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("durationchange", onLoaded);
      el.removeEventListener("ended", onEnded);
    };
  }, [src]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    try {
      await el.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.currentTime = pct * duration;
    setCurrentTime(el.currentTime);
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={`mb-1.5 flex items-center gap-3 rounded-xl border px-3 py-2.5 min-w-[230px] sm:min-w-[270px] ${
        isMine
          ? "bg-white/60 dark:bg-[#1E1711] border-[#DFCDB6] dark:border-[#493727]"
          : "bg-[#FAF6F0] dark:bg-[#141418] border-[#E8DFD2] dark:border-[#2C2C34]"
      }`}
    >
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={label}
        className="w-8 h-8 rounded-lg bg-[#EFE4D3] dark:bg-[#2F251B] border border-[#DFCEB8] dark:border-[#4B3A2A] flex items-center justify-center text-[#5A422B] dark:text-[#E5B88B] hover:bg-[#E7D7C1] dark:hover:bg-[#3A2D21] transition-colors shrink-0"
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-semibold text-[#2B251F] dark:text-[#FAFAFA] truncate">
            {label}
          </span>
          <span className="text-[11px] font-medium tabular-nums text-[#736B5E] dark:text-[#A1A1AA] shrink-0">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </span>
        </div>
        <div
          onClick={handleSeek}
          role="slider"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className="h-1.5 w-full rounded-full bg-[#E5DDD0] dark:bg-[#2E2A25] cursor-pointer overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-[#C18B58] transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
