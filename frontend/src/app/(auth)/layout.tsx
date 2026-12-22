"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Sparkles } from "lucide-react";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { tr } = useLanguage();

  return (
    <div className="min-h-screen flex bg-[#F6F1E9] dark:bg-[#0B0B0D] transition-colors">
      {/* LEFT COLUMN: Cinematic Ethiopian Family Montage (Desktop Only) */}
      <div className="hidden lg:flex lg:w-1/2 relative bg-[#181716] overflow-hidden items-end p-12">
        <div className="absolute inset-0 z-0 overflow-hidden">
          <Image
            src="/assets/images/auth-family-split.jpeg"
            alt="Ethiopian family sharing a moment together"
            fill
            priority
            className="object-cover object-center animate-kk-kenburns"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/25" />
          <div className="absolute -top-20 -right-20 w-80 h-80 rounded-full bg-[#C18B58]/20 blur-3xl pointer-events-none" />
        </div>

        <div className="relative z-10 space-y-6 text-white max-w-lg animate-kk-fade-up">
          <Link href="/" className="group inline-flex items-center space-x-3">
            <KinKeepLogoMark className="w-10 h-10" />
            <span className="font-serif font-bold text-3xl tracking-tight text-white group-hover:text-[#E4BD88] transition-colors">
              KinKeep
            </span>
          </Link>

          <div className="space-y-3">
            <div className="inline-flex items-center space-x-2 text-[11px] uppercase tracking-widest text-[#EAE3D6] font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-[#E4BD88]" />
              <span>{tr("OUR ROOTS. OUR PEOPLE. OUR FOREVER.")}</span>
            </div>
            <h2 className="font-serif text-4xl font-normal leading-tight">
              {tr("Every Family Has a Story Worth Preserving.")}
            </h2>
            <p className="text-sm text-[#F6F1E9]/90 leading-relaxed font-light">
              {tr("Connect generations, safeguard precious elder memories, and pass down your living heritage in a secure, private digital vault.")}
            </p>
          </div>

          <div className="pt-4 border-t border-white/20 text-xs text-[#EAE3D6]/75 flex items-center justify-between">
            <span>{tr("Privately hosted & tenant isolated")}</span>
            <span className="italic font-serif">{tr("Made for families everywhere")}</span>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Interactive Form Container */}
      <div className="flex-1 flex flex-col justify-center px-4 sm:px-6 lg:px-12 pt-20 sm:pt-24 pb-12 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-28 -right-28 h-72 w-72 rounded-full bg-[#C18B58]/10 blur-3xl dark:bg-[#C18B58]/15" />
        <div className="pointer-events-none absolute -bottom-28 -left-24 h-72 w-72 rounded-full bg-[#C18B58]/10 blur-3xl dark:bg-[#C18B58]/10" />

        <div className="absolute top-4 left-4 right-4 sm:top-6 sm:left-6 sm:right-6 z-20 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="group inline-flex items-center gap-2 rounded-full border border-[#EAE3D6] dark:border-[#242429] bg-white/85 dark:bg-[#141417]/85 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]/60 hover:text-[#C18B58] dark:hover:text-[#E4BD88] shadow-sm transition-all duration-200"
          >
            <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
            <span>{tr("Back to Home")}</span>
          </Link>
          <PreferenceControls compact />
        </div>
        <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">{children}</div>
      </div>
    </div>
  );
}
