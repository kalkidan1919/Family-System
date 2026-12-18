"use client";

import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { useLanguage } from "@/contexts/LanguageContext";

export default function PrivacyPolicyPage() {
  const { t, tr } = useLanguage();
  return (
    <div className="min-h-screen flex flex-col bg-[#F6F1E9]">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 sm:px-8 py-16">
        <div className="bg-white rounded-2xl p-8 sm:p-12 border border-[#EAE3D6] shadow-[0_4px_24px_rgba(0,0,0,0.04)] space-y-8">
          <div className="border-b border-[#EAE3D6] pb-6">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#7A7A7A] font-semibold mb-2">
              {tr("KINKEEP PRIVACY")}
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#2B2B2B]">
              {t("pub.privacy", "Privacy Policy")}
            </h1>
            <p className="text-xs text-[#7A7A7A] mt-2">
              {tr("Effective Date: November 2026")}
            </p>
          </div>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("1. Private by Default")}
            </h2>
            <p>
              {tr("KinKeep family archives, genealogy trees, oral histories, and media vaults are strictly private to verified members of your family workspace. We never sell family data or display third-party advertisements.")}
            </p>
          </section>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("2. Information We Collect")}
            </h2>
            <p>
              {tr("When you register using email or Google Sign-In, we store your name, verified email address, and session metadata needed to protect your account. Passwords are always stored using strong one-way cryptographic hashing.")}
            </p>
          </section>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("3. Private Media Storage & Guest Uploads")}
            </h2>
            <p>
              {tr("Uploaded media assets reside in private object storage accessed only via expiring signed links. Guest event QR uploads are scoped strictly to the specific event and placed in moderation without exposing existing family archives to guests.")}
            </p>
          </section>

          <section className="space-y-3 text-sm text-[#5A5A5A] leading-relaxed">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B]">
              {tr("4. Platform Administration Privacy Wall")}
            </h2>
            <p>
              {tr("Platform administrators govern account health, billing, and security audits only, without routine access to private family trees, biographies, or media files.")}
            </p>
          </section>

          <div className="pt-6 border-t border-[#EAE3D6] flex items-center justify-between text-xs">
            <Link href="/terms" className="text-[#C18B58] font-medium hover:underline">
              {tr("Read Terms of Service")} &rarr;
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
