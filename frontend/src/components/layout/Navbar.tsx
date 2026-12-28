"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Menu, X, ArrowRight } from "lucide-react";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { MagneticButton } from "@/components/onboarding/MagneticButton";
import { useLanguage } from "@/contexts/LanguageContext";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const { t, tr } = useLanguage();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const navLinks = [
    { href: "/", label: t("pub.home", "Home") },
    { href: "/#features", label: t("pub.features", "Features") },
    { href: "/#how-it-works", label: t("pub.howItWorks", "How It Works") },
    { href: "/#pricing", label: t("pub.pricing", "Pricing") },
    { href: "/#heritage", label: t("pub.about", "About") },
  ];

  return (
    <motion.header
      initial={shouldReduceMotion ? false : { y: -12, opacity: 0 }}
      animate={
        shouldReduceMotion
          ? { y: 0, opacity: 1 }
          : {
              y: [ -12, 3, -2, 1, 0 ],
              rotate: [ 0, -0.55, 0.5, -0.25, 0 ],
              opacity: 1,
            }
      }
      transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
      className={`sticky top-0 z-50 transition-colors duration-300 border-b origin-top ${
        scrolled
          ? "bg-[#F6F1E9]/95 dark:bg-[#0B0B0D]/95 backdrop-blur-lg border-[#E4DDD0] dark:border-[#242429] shadow-[0_8px_30px_rgba(24,23,22,0.06)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
          : "bg-[#F6F1E9]/85 dark:bg-[#0B0B0D]/85 backdrop-blur-md border-[#EAE3D6]/70 dark:border-[#242429]/70"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
        <div className="flex items-center justify-between h-20">
          {/* Brand Crest & Logo — navigates home or refreshes cleanly when already on / */}
          <Link
            href="/"
            onClick={(e) => {
              setMobileMenuOpen(false);
              if (pathname === "/") {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
                router.refresh();
                window.location.assign("/");
              }
            }}
            aria-label={tr("KinKeep Home — refresh or return to home page")}
            className="group flex items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] rounded-lg"
          >
            <motion.span
              animate={
                shouldReduceMotion
                  ? undefined
                  : { rotate: [0, -10, 8, -5, 2, 0], scale: [1, 1.08, 0.98, 1.03, 1] }
              }
              transition={{ duration: 0.8, delay: 0.08, ease: "easeInOut" }}
              className="inline-block transition-transform duration-300 group-hover:rotate-[-6deg] group-hover:scale-105"
            >
              <KinKeepLogoMark className="w-8 h-8" />
            </motion.span>
            <span className="font-serif font-bold text-2xl tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] transition-colors group-hover:text-[#C18B58]">
              KinKeep
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav
            aria-label={tr("Primary navigation")}
            onMouseLeave={() => setHoveredHref(null)}
            className="hidden md:flex items-center space-x-2 lg:space-x-4"
          >
            {navLinks.map((item) => {
              const isCurrent = item.href === "/" ? pathname === "/" : pathname === item.href;
              const isHighlighted = hoveredHref ? hoveredHref === item.href : isCurrent;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onMouseEnter={() => setHoveredHref(item.href)}
                  className={`relative px-3 py-1.5 text-sm font-medium transition-colors rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                    isCurrent
                      ? "text-[#2B2B2B] dark:text-[#FAFAFA]"
                      : "text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#C18B58] dark:hover:text-[#E4BD88]"
                  }`}
                >
                  <span className="relative z-10">{item.label}</span>
                  {isHighlighted && (
                    <motion.span
                      layoutId="kk-navbar-pill"
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 360, damping: 30 }
                      }
                      className="absolute inset-x-2 -bottom-0.5 h-[2px] rounded-full bg-[#C18B58]"
                    />
                  )}
                </Link>
              );
            })}

            <div className="flex items-center gap-3 pl-2">
              <Link
                href="/login"
                className="text-sm font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-[#C18B58] transition-colors px-2 py-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58]"
              >
                {t("common.signIn", "Sign In")}
              </Link>
              <MagneticButton strength={6}>
                <Link
                  href="/register"
                  className="group inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#C18B58] hover:bg-[#b07d4b] shadow-sm hover:shadow-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B0B0D]"
                >
                  <span>{t("pub.getStarted", "Get Started")}</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              </MagneticButton>
              <PreferenceControls compact />
            </div>
          </nav>

          {/* Mobile menu button */}
          <div className="md:hidden flex items-center gap-2">
            <PreferenceControls compact />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? tr("Close navigation menu") : tr("Open navigation menu")}
              className="p-2 rounded-lg text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-[#C18B58] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58]"
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Animated Mobile Menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="md:hidden overflow-hidden bg-[#F6F1E9] dark:bg-[#14110E] border-b border-[#EAE3D6] dark:border-[#342B22]"
          >
            <div className="px-6 pt-3 pb-6 space-y-2.5">
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-[#C18B58] transition-colors"
                >
                  {item.label}
                </Link>
              ))}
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
                  className="block text-center py-2.5 rounded-xl text-base font-medium text-white bg-[#C18B58] hover:bg-[#AA7345]"
                >
                  {t("pub.getStarted", "Get Started")}
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
