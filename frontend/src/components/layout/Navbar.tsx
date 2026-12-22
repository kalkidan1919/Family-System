"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X, ArrowRight } from "lucide-react";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";

export function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { t } = useLanguage();

  return (
    <header className="sticky top-0 z-50 bg-[#F6F1E9]/90 dark:bg-[#0B0B0D]/90 backdrop-blur-md border-b border-[#EAE3D6] dark:border-[#242429] transition-colors">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
        <div className="flex items-center justify-between h-20">
          {/* Brand Crest & Logo */}
          <Link href="/" className="group flex items-center gap-2.5">
            <KinKeepLogoMark className="w-8 h-8" />
            <span className="font-serif font-bold text-2xl tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] transition-colors group-hover:text-[#C18B58]">
              KinKeep
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center space-x-7">
            <Link
              href="/"
              className="text-sm font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-[#C18B58] transition-colors relative py-1 after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
            >
              {t("pub.home", "Home")}
            </Link>
            <Link
              href="/#features"
              className="text-sm font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] dark:hover:text-[#E4BD88] transition-colors hover:-translate-y-0.5 transform duration-150"
            >
              {t("pub.features", "Features")}
            </Link>
            <Link
              href="/#how-it-works"
              className="text-sm font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] dark:hover:text-[#E4BD88] transition-colors hover:-translate-y-0.5 transform duration-150"
            >
              {t("pub.howItWorks", "How It Works")}
            </Link>
            <Link
              href="/#pricing"
              className="text-sm font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] dark:hover:text-[#E4BD88] transition-colors hover:-translate-y-0.5 transform duration-150"
            >
              {t("pub.pricing", "Pricing")}
            </Link>
            <Link
              href="/#heritage"
              className="text-sm font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] dark:hover:text-[#E4BD88] transition-colors hover:-translate-y-0.5 transform duration-150"
            >
              {t("pub.about", "About")}
            </Link>
            <Link
              href="/login"
              className="text-sm font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-[#C18B58] transition-colors"
            >
              {t("common.signIn", "Sign In")}
            </Link>
            <Link
              href="/register"
              className="group inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#C18B58] hover:bg-[#b07d4b] shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
            >
              <span>{t("pub.getStarted", "Get Started")}</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
            <PreferenceControls compact />
          </nav>

          {/* Mobile menu button */}
          <div className="md:hidden flex items-center gap-2">
            <PreferenceControls compact />
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-md text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-[#C18B58] focus:outline-none"
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[#F6F1E9] dark:bg-[#14110E] border-b border-[#EAE3D6] dark:border-[#342B22] px-6 pt-3 pb-6 space-y-3">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2]"
          >
            {t("pub.home", "Home")}
          </Link>
          <Link
            href="/#features"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-[#5A5A5A] dark:text-[#B9AA95]"
          >
            {t("pub.features", "Features")}
          </Link>
          <Link
            href="/#how-it-works"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-[#5A5A5A] dark:text-[#B9AA95]"
          >
            {t("pub.howItWorks", "How It Works")}
          </Link>
          <Link
            href="/#pricing"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-[#5A5A5A] dark:text-[#B9AA95]"
          >
            {t("pub.pricing", "Pricing")}
          </Link>
          <Link
            href="/#heritage"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-[#5A5A5A] dark:text-[#B9AA95]"
          >
            {t("pub.about", "About")}
          </Link>
          <div className="pt-3 border-t border-[#EAE3D6] dark:border-[#342B22] flex flex-col space-y-3">
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-center py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2]"
            >
              {t("common.signIn", "Sign In")}
            </Link>
            <Link
              href="/register"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-center py-2.5 rounded-md text-base font-medium text-white bg-[#C18B58]"
            >
              {t("pub.getStarted", "Get Started")}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
