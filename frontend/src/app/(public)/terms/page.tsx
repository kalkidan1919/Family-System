"use client";

import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { useLanguage } from "@/contexts/LanguageContext";

export default function TermsOfServicePage() {
  const { t, tr } = useLanguage();
  return (
    <div className="min-h-screen flex flex-col bg-[#F6F1E9]">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 sm:px-8 py-16">
        <div className="bg-white rounded-2xl p-8 sm:p-12 border border-[#EAE3D6] shadow-[0_4px_24px_rgba(0,0,0,0.04)] space-y-8">
          <div className="border-b border-[#EAE3D6] pb-6">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#7A7A7A] font-semibold mb-2">
              {tr("KINKEEP LEGAL")}
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#2B2B2B]">
              {t("pub.terms", "Terms of Service")}
            </h1>
            <p className="text-xs text-[#7A7A7A] mt-2">
              {tr("Effective Date: November 2026")}
            </p>
          </div>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("1. Your Family Archive & Ownership")}
            </h2>
            <p>
              {tr("Every photograph, story, voice recording, and genealogy record you upload to KinKeep remains the property of you and your designated family workspace. KinKeep acts strictly as a private steward to store and organize your heritage.")}
            </p>
          </section>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("2. Account Security & Verification")}
            </h2>
            <p>
              {tr("You are responsible for safeguarding your login credentials and verifying your email address. Never share your verification codes, password reset links, or private workspace invitation links with untrusted parties.")}
            </p>
          </section>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("3. Multi-Tenant Workspace Boundaries")}
            </h2>
            <p>
              {tr("Family workspaces are isolated by membership and role permissions. Family Owners and Administrators govern invitations, member roles, moderation of guest uploads, and subscription billing within their workspace.")}
            </p>
          </section>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("4. Acceptable Use")}
            </h2>
            <p>
              {tr("You agree not to upload unlawful content, infringe intellectual property rights, or attempt to bypass access controls across family workspaces.")}
            </p>
          </section>

          <div className="pt-6 border-t border-[#EAE3D6] flex items-center justify-between text-xs">
            <Link href="/privacy" className="text-[#C18B58] font-medium hover:underline">
              {tr("Read Privacy Policy")} &rarr;
            </Link>
            <Link href="/register" className="text-[#5A5A5A] hover:text-[#2B2B2B]">
              {tr("Return to Registration")}
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
