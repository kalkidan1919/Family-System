"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronDown, Menu, X } from "lucide-react";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { MagneticButton } from "@/components/onboarding/MagneticButton";
import { useLanguage } from "@/contexts/LanguageContext";

const FEATURE_SECTION_IDS = ["features", "era-timeline", "albums", "ask-adera", "family-chat", "qr-vault", "calendars", "privacy-promise"];

const FEATURE_SUBLINKS = [
  { href: "/#features", sectionId: "features", label: "What is inside" },
  { href: "/#era-timeline", sectionId: "era-timeline", label: "Through the years" },
  { href: "/#albums", sectionId: "albums", label: "Albums" },
  { href: "/#ask-adera", sectionId: "ask-adera", label: "AI assistant" },
  { href: "/#family-chat", sectionId: "family-chat", label: "Family chat" },
  { href: "/#qr-vault", sectionId: "qr-vault", label: "Guest photos" },
  { href: "/#calendars", sectionId: "calendars", label: "Language and calendar" },
  { href: "/#privacy-promise", sectionId: "privacy-promise", label: "Privacy and questions" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [mobileFeaturesOpen, setMobileFeaturesOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("hero");
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const { t, tr } = useLanguage();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close Features dropdown on outside click or Escape
  useEffect(() => {
    if (!featuresOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFeaturesOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setFeaturesOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [featuresOpen]);

  // Track visible landing section so minimal header stays synced while scrolling
  useEffect(() => {
    if (pathname !== "/") return;
    const ids = ["hero", ...FEATURE_SECTION_IDS, "how-it-works", "pricing"];
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter(Boolean) as HTMLElement[];
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target?.id) {
          setActiveSection(visible.target.id);
        }
      },
      { threshold: [0.22, 0.48], rootMargin: "-76px 0px -35% 0px" }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  const isFeaturesActive =
    pathname === "/" && FEATURE_SECTION_IDS.includes(activeSection);

  const primaryItems = [
    { key: "home", href: "/#hero", sectionId: "hero", label: t("pub.home", "Home"), isDropdown: false },
    { key: "features", href: "/#features", sectionId: "features", label: t("pub.features", "Features"), isDropdown: true },
    { key: "how-it-works", href: "/#how-it-works", sectionId: "how-it-works", label: t("pub.howItWorks", "How It Works"), isDropdown: false },
    { key: "pricing", href: "/#pricing", sectionId: "pricing", label: t("pub.pricing", "Pricing"), isDropdown: false },
    { key: "support", href: "/support", sectionId: "", label: t("nav.support", "Support"), isDropdown: false },
  ];

  return (
    <motion.header
      initial={shouldReduceMotion ? false : { y: -12, opacity: 0 }}
      animate={
        shouldReduceMotion
          ? { y: 0, opacity: 1 }
          : {
              y: [-12, 3, -2, 1, 0],
              rotate: [0, -0.55, 0.5, -0.25, 0],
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex items-center justify-between gap-4 h-20">
          {/* Brand Crest & Logo */}
          <Link
            href="/"
            onClick={(e) => {
              setMobileMenuOpen(false);
              setFeaturesOpen(false);
              if (pathname === "/") {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
                router.refresh();
                window.location.assign("/");
              }
            }}
            aria-label={tr("Adera Home — refresh or return to home page")}
            className="group flex items-center gap-2.5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] rounded-lg"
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
            <span className="font-serif font-bold text-2xl tracking-tight text-[#2B2B2B] dark:text-[#FAFAFA] transition-colors group-hover:text-brand-ink">
              {tr("Adera")}
            </span>
          </Link>

          {/* Compact Minimal Desktop Navigation (Features grouped cleanly under Features dropdown) */}
          <nav
            aria-label={tr("Primary navigation")}
            onMouseLeave={() => {
              setHoveredKey(null);
              setFeaturesOpen(false);
            }}
            className="hidden lg:flex items-center gap-1 lg:gap-2"
          >
            {primaryItems.map((item) => {
              const isCurrent = item.isDropdown
                ? isFeaturesActive
                : item.sectionId
                ? pathname === "/" && activeSection === item.sectionId
                : pathname === item.href;
              const isHighlighted = hoveredKey ? hoveredKey === item.key : isCurrent;

              if (item.isDropdown) {
                return (
                  <div
                    key={item.key}
                    ref={dropdownRef}
                    className="relative"
                    onMouseEnter={() => {
                      setHoveredKey(item.key);
                      setFeaturesOpen(true);
                    }}
                  >
                    <button
                      type="button"
                      aria-expanded={featuresOpen}
                      aria-haspopup="menu"
                      onClick={() => setFeaturesOpen((v) => !v)}
                      className={`relative inline-flex items-center gap-1 whitespace-nowrap px-3 py-1.5 text-sm font-medium transition-colors rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                        isCurrent || featuresOpen
                          ? "text-[#2B2B2B] dark:text-[#FAFAFA]"
                          : "text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-brand-ink dark:hover:text-[#E4BD88]"
                      }`}
                    >
                      <span className="relative z-10">{item.label}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          featuresOpen ? "rotate-180 text-brand-ink" : ""
                        }`}
                      />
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
                    </button>

                    <AnimatePresence>
                      {featuresOpen && (
                        <motion.div
                          role="menu"
                          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute left-0 top-full pt-2 w-56 z-50"
                        >
                          <div className="rounded-2xl border border-[#E4DDD0] dark:border-[#2B2B33] bg-white/95 dark:bg-[#141418]/95 backdrop-blur-xl shadow-[0_18px_48px_rgba(24,23,22,0.12)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.65)] p-1.5">
                            {FEATURE_SUBLINKS.map((sub) => {
                              const subActive = pathname === "/" && activeSection === sub.sectionId;
                              return (
                                <Link
                                  key={sub.href}
                                  href={sub.href}
                                  role="menuitem"
                                  onClick={() => {
                                    setFeaturesOpen(false);
                                    if (pathname === "/") setActiveSection(sub.sectionId);
                                  }}
                                  className={`block rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                                    subActive
                                      ? "bg-[#FAF5EE] dark:bg-[#231D16] text-[#9A6838] dark:text-[#E4BD88]"
                                      : "text-[#3F3A34] dark:text-[#D4D4DC] hover:bg-[#FAF7F2] dark:hover:bg-[#1E1E24] hover:text-brand-ink"
                                  }`}
                                >
                                  {tr(sub.label)}
                                </Link>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              }

              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={() => {
                    setFeaturesOpen(false);
                    if (pathname === "/" && item.sectionId) {
                      setActiveSection(item.sectionId);
                    }
                  }}
                  onMouseEnter={() => {
                    setHoveredKey(item.key);
                    setFeaturesOpen(false);
                  }}
                  className={`relative whitespace-nowrap px-3 py-1.5 text-sm font-medium transition-colors rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] ${
                    isCurrent
                      ? "text-[#2B2B2B] dark:text-[#FAFAFA]"
                      : "text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-brand-ink dark:hover:text-[#E4BD88]"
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
          </nav>

          {/* Desktop Auth & Controls */}
          <div className="hidden lg:flex items-center gap-2.5 lg:gap-3 shrink-0">
            <Link
              href="/login"
              className="whitespace-nowrap text-sm font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-brand-ink transition-colors px-2 py-1.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58]"
            >
              {t("common.signIn", "Sign In")}
            </Link>
            <MagneticButton strength={6}>
              <Link
                href="/register"
                className="group whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-4 lg:px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-brand hover:bg-brand-dark shadow-sm hover:shadow-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B0B0D]"
              >
                <span>{t("pub.getStarted", "Get Started")}</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </MagneticButton>
            <PreferenceControls compact />
          </div>

          {/* Mobile menu button */}
          <div className="lg:hidden flex items-center gap-2">
            <PreferenceControls compact />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? tr("Close navigation menu") : tr("Open navigation menu")}
              className="p-2 rounded-lg text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-brand-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C18B58]"
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Animated Mobile Drawer with Collapsible Features Group */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="lg:hidden overflow-hidden bg-[#F6F1E9] dark:bg-[#14110E] border-b border-[#EAE3D6] dark:border-[#342B22]"
          >
            <div className="px-6 pt-3 pb-6 space-y-1.5">
              <Link
                href="/#hero"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-brand-ink transition-colors"
              >
                {t("pub.home", "Home")}
              </Link>

              <div>
                <button
                  type="button"
                  onClick={() => setMobileFeaturesOpen((v) => !v)}
                  aria-expanded={mobileFeaturesOpen}
                  className="w-full flex items-center justify-between py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-brand-ink transition-colors"
                >
                  <span>{t("pub.features", "Features")}</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${
                      mobileFeaturesOpen ? "rotate-180 text-brand-ink" : ""
                    }`}
                  />
                </button>
                {mobileFeaturesOpen && (
                  <div className="pl-4 pb-1 space-y-1 border-l border-[#C18B58]/35 ml-1">
                    {FEATURE_SUBLINKS.map((sub) => (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block py-1.5 text-sm text-[#5A5A5A] dark:text-[#B9AA95] hover:text-brand-ink transition-colors"
                      >
                        {tr(sub.label)}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <Link
                href="/#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-brand-ink transition-colors"
              >
                {t("pub.howItWorks", "How It Works")}
              </Link>
              <Link
                href="/#pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-brand-ink transition-colors"
              >
                {t("pub.pricing", "Pricing")}
              </Link>
              <Link
                href="/support"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-base font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:text-brand-ink transition-colors"
              >
                {t("nav.support", "Support")}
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
                  className="block text-center py-2.5 rounded-xl text-base font-medium text-white bg-brand hover:bg-brand-dark"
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
