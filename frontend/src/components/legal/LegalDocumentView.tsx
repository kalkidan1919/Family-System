"use client";

import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowRight, Info, ShieldCheck } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { useLanguage } from "@/contexts/LanguageContext";
import type { LocalizedLegalDocument } from "@/lib/legalDocuments";

interface LegalDocumentViewProps {
  document: LocalizedLegalDocument;
}

export function LegalDocumentView({ document }: LegalDocumentViewProps) {
  const { language } = useLanguage();
  const content = language === "am" ? document.am : document.en;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA]">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-10 sm:py-14">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{content.backHomeLabel}</span>
          </Link>

          <Link
            href={content.crossLinkHref}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C18B58] hover:underline"
          >
            <span>{content.crossLinkLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Accessible Sticky Table of Contents */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            <nav
              aria-label={content.tocTitle}
              className="rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-5 shadow-sm space-y-4"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C18B58]">
                <ShieldCheck className="h-4 w-4" />
                <span>{content.tocTitle}</span>
              </div>
              <ol className="space-y-1.5 text-xs">
                {content.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="block rounded-lg px-2.5 py-1.5 text-[#5A5A5A] dark:text-[#A1A1AA] hover:bg-[#FAF5EE] dark:hover:bg-[#1E1E24] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] transition-colors leading-snug"
                    >
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ol>

              <div className="pt-3 border-t border-[#EAE3D6] dark:border-[#2D2D34] flex flex-col gap-2 text-xs">
                <Link
                  href={content.crossLinkHref}
                  className="font-semibold text-[#C18B58] hover:underline"
                >
                  {content.crossLinkLabel} &rarr;
                </Link>
                <Link
                  href="/support"
                  className="text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] hover:underline"
                >
                  {content.supportLinkLabel} &rarr;
                </Link>
              </div>
            </nav>
          </aside>

          {/* Main Document Article */}
          <article className="lg:col-span-8 rounded-2xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-white dark:bg-[#141417] p-6 sm:p-10 shadow-[0_4px_24px_rgba(0,0,0,0.04)] space-y-8">
            <header className="border-b border-[#EAE3D6] dark:border-[#2D2D34] pb-6 space-y-3">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#C18B58] font-bold">
                {content.badge}
              </p>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {content.title}
              </h1>
              <p className="text-sm text-[#5A5A5A] dark:text-[#A1A1AA] leading-relaxed">
                {content.subtitle}
              </p>
              <p className="text-xs text-[#7A7A7A] dark:text-[#A1A1AA] pt-1">
                <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {content.effectiveDateLabel}
                </span>{" "}
                {content.effectiveDateValue}
              </p>
            </header>

            {/* Pre-launch Legal Verification Callout */}
            <section
              aria-label={content.reviewBannerTitle}
              className="rounded-xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 p-5 space-y-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-semibold text-amber-950 dark:text-amber-200 text-sm">
                    {content.reviewBannerTitle}
                  </h2>
                  <p className="text-amber-900 dark:text-amber-300/90 leading-relaxed">
                    {content.reviewBannerBody}
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-amber-200/80 dark:border-amber-500/20">
                <p className="font-semibold text-amber-950 dark:text-amber-200 mb-1.5">
                  {content.reviewItemsTitle}:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-amber-900 dark:text-amber-300/90 leading-relaxed">
                  {content.reviewItems.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Document Sections */}
            <div className="space-y-8">
              {content.sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="scroll-mt-24 space-y-3 text-sm text-[#4A453E] dark:text-[#D4D4D8] leading-relaxed"
                >
                  <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {section.heading}
                  </h2>

                  {section.paragraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}

                  {section.bullets && section.bullets.length > 0 && (
                    <ul className="list-disc pl-5 space-y-2">
                      {section.bullets.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}

                  {section.callout && (
                    <div
                      className={`rounded-xl border p-4 text-xs flex items-start gap-2.5 ${
                        section.callout.type === "review"
                          ? "border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200"
                          : "border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#5A5A5A] dark:text-[#A1A1AA]"
                      }`}
                    >
                      {section.callout.type === "review" ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                      ) : (
                        <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#C18B58]" />
                      )}
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {section.callout.title}
                        </p>
                        <p className="leading-relaxed">{section.callout.body}</p>
                      </div>
                    </div>
                  )}
                </section>
              ))}
            </div>

            <footer className="pt-6 border-t border-[#EAE3D6] dark:border-[#2D2D34] flex flex-wrap items-center justify-between gap-4 text-xs">
              <Link
                href={content.crossLinkHref}
                className="text-[#C18B58] font-semibold hover:underline"
              >
                {content.crossLinkLabel} &rarr;
              </Link>
              <div className="flex items-center gap-4">
                <Link
                  href="/support"
                  className="text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
                >
                  {content.supportLinkLabel}
                </Link>
                <Link
                  href="/register"
                  className="text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
                >
                  {language === "am" ? "ወደ ምዝገባ ተመለስ" : "Register"}
                </Link>
              </div>
            </footer>
          </article>
        </div>
      </main>

      <Footer />
    </div>
  );
}
