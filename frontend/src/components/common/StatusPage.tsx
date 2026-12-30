"use client";

import React from "react";
import Link from "next/link";
import { LucideIcon } from "lucide-react";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";

/** Centred message used when a page is missing or fails to open. */
export function StatusPage({
  icon: Icon,
  title,
  message,
  children,
  inline = false,
}: {
  icon: LucideIcon;
  title: string;
  message: string;
  children: React.ReactNode;
  /** Renders without the brand header, for use inside the workspace or admin frame. */
  inline?: boolean;
}) {
  const { tr } = useLanguage();
  return (
    <div className={`flex flex-col items-center justify-center p-6 ${inline ? "min-h-[60vh]" : "min-h-dvh bg-ivory-100 dark:bg-[#0B0B0D]"}`}>
      {!inline && (
        <Link href="/" className="group mb-8 flex items-center gap-2.5">
          <KinKeepLogoMark />
          <span className="font-serif text-xl font-bold">{tr("Adera")}</span>
        </Link>
      )}
      <div className="animate-kk-pop w-full max-w-md rounded-3xl border border-[#EAE3D6] bg-white p-8 text-center shadow-sm dark:border-[#242429] dark:bg-[#141417]">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF5EE] text-brand-ink dark:bg-[#241E17]">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr(title)}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#5A5A5A] dark:text-[#A1A1AA]">{tr(message)}</p>
        <div className="mt-7 flex flex-col justify-center gap-2.5 sm:flex-row">{children}</div>
      </div>
    </div>
  );
}

export const statusPrimary =
  "inline-flex items-center justify-center rounded-xl bg-[#A56F3D] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#8E5C36]";
export const statusSecondary =
  "inline-flex items-center justify-center rounded-xl border border-[#D5C9B8] px-5 py-2.5 text-sm font-semibold text-[#2B2B2B] transition hover:bg-[#FAF5EE] dark:border-[#34343C] dark:text-[#FAFAFA] dark:hover:bg-[#1C1C22]";
