"use client";

import Link from "next/link";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";

export function Footer() {
  const { t, tr } = useLanguage();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] pt-20 pb-12 border-t border-[#EAE3D6] dark:border-[#242429]">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-10 mb-16">
          {/* Brand Info */}
          <div className="md:col-span-4 space-y-4">
            <Link href="/" className="group inline-flex items-center gap-2.5">
              <KinKeepLogoMark className="w-9 h-9" />
              <span className="font-serif font-bold text-3xl text-[#2B2B2B] dark:text-[#FAFAFA] group-hover:text-[#C18B58] transition-colors">
                Adera <span className="text-xl font-medium text-[#C18B58]">(አደራ)</span>
              </span>
            </Link>
            <p className="text-sm text-[#5A5A5A] dark:text-[#B9AA95] leading-relaxed">
              {t(
                "pub.footerDesc",
                "A private digital haven for families to preserve memories, trace roots, and bridge generations across the globe."
              )}
            </p>
            <div className="pt-1 space-y-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              <p className="font-medium text-[#2B2B2B] dark:text-[#E4BD88]">
                {tr("Ethiopia · Global Family Diaspora")}
              </p>
              <p>{tr("Ethiopian & Gregorian Calendars · EN & አማርኛ")}</p>
              <p>{tr("ETB (Chapa & Bank Transfer) · USD (Stripe)")}</p>
            </div>
          </div>

          {/* Explore */}
          <div className="md:col-span-3 space-y-4">
            <h4 className="text-xs font-semibold uppercase tracking-widest text-[#2B2B2B] dark:text-[#F4EDE2]">
              {t("pub.platform", "Platform")}
            </h4>
            <ul className="space-y-3 text-sm text-[#5A5A5A] dark:text-[#B9AA95]">
              <li>
                <Link href="/" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.home", "Home")}
                </Link>
              </li>
              <li>
                <Link href="/#features" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.features", "Features")}
                </Link>
              </li>
              <li>
                <Link href="/#how-it-works" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.howItWorks", "How It Works")}
                </Link>
              </li>
              <li>
                <Link href="/#pricing" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.pricing", "Pricing")}
                </Link>
              </li>
              <li>
                <Link href="/#heritage" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.about", "About")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Access & Support */}
          <div className="md:col-span-2 space-y-4">
            <h4 className="text-xs font-semibold uppercase tracking-widest text-[#2B2B2B] dark:text-[#F4EDE2]">
              ADERA · አደራ
            </h4>
            <ul className="space-y-3 text-sm text-[#5A5A5A] dark:text-[#B9AA95]">
              <li>
                <Link href="/register" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.getStarted", "Start Your Family Space")}
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-[#C18B58] transition-colors">
                  {t("common.signIn", "Sign In")}
                </Link>
              </li>
              <li>
                <Link href="/families" className="hover:text-[#C18B58] transition-colors">
                  {tr("Family Workspaces")}
                </Link>
              </li>
              <li>
                <Link href="/support" className="hover:text-[#C18B58] transition-colors">
                  {t("nav.support", "Help & Support")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal */}
          <div className="md:col-span-3 space-y-4">
            <h4 className="text-xs font-semibold uppercase tracking-widest text-[#2B2B2B] dark:text-[#F4EDE2]">
              {t("pub.legal", "Legal & Trust")}
            </h4>
            <ul className="space-y-3 text-sm text-[#5A5A5A] dark:text-[#B9AA95]">
              <li>
                <Link href="/privacy" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.privacy", "Privacy Policy")}
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-[#C18B58] transition-colors">
                  {t("pub.terms", "Terms of Service")}
                </Link>
              </li>
              <li className="pt-1 text-xs leading-relaxed text-[#736B5E] dark:text-[#9898A4]">
                {tr("Private tenant-isolated archives verified via email OTP or Google Sign-In.")}
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-[#EAE3D6] dark:border-[#342B22] flex flex-col sm:flex-row items-center justify-between text-xs text-[#7A7A7A] dark:text-[#B9AA95] space-y-3 sm:space-y-0">
          <p>
            © {currentYear} Adera (አደራ). {t("pub.rights", "All rights reserved.")}
          </p>
          <div className="flex items-center space-x-6">
            <Link href="/support" className="hover:text-[#C18B58] transition-colors">
              {t("nav.support", "Support")}
            </Link>
            <Link href="/privacy" className="hover:text-[#C18B58] transition-colors">
              {t("pub.privacy", "Privacy Policy")}
            </Link>
            <Link href="/terms" className="hover:text-[#C18B58] transition-colors">
              {t("pub.terms", "Terms of Service")}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
