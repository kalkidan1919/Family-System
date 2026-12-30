"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  GitFork,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Scroll,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { HeritageBackdrop } from "@/components/common/HeritageBackdrop";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiRequest } from "@/services/api";

interface CurrentUser {
  id: string;
  email: string;
  full_name?: string;
  is_staff?: boolean;
  is_superuser?: boolean;
}

const GOALS = [
  { id: "tree", label: "Build our family tree", icon: GitFork },
  { id: "stories", label: "Record elder stories & voices", icon: Scroll },
  { id: "events", label: "Celebrate events with QR", icon: Calendar },
  { id: "chat", label: "Connect relatives in group chat", icon: MessageSquare },
];

export default function FirstTimeOnboardingPage() {
  const router = useRouter();
  const { tr } = useLanguage();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedGoal, setSelectedGoal] = useState<string>("tree");

  const [familyName, setFamilyName] = useState("");
  const [originCity, setOriginCity] = useState("");
  const [privacyLevel, setPrivacyLevel] = useState<"PRIVATE" | "RESTRICTED">("PRIVATE");
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdFamily, setCreatedFamily] = useState<{ name: string; slug: string } | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      const res = await apiRequest<{ user: CurrentUser }>("/api/v1/auth/me");
      if (!active) return;
      if (!res.success || !res.data?.user) {
        router.replace("/login");
        return;
      }
      if (res.data.user.is_staff || res.data.user.is_superuser) {
        router.replace("/admin/dashboard");
        return;
      }
      setUser(res.data.user);
      setCheckingAuth(false);
    }
    init();
    return () => {
      active = false;
    };
  }, [router]);

  const markDismissedAndGo = (href: string) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("kinkeep_onboarding_dismissed", "1");
    }
    router.push(href);
  };

  const handleCreateFirstFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!familyName.trim()) {
      setErrorMsg(tr("Please enter your family name."));
      return;
    }
    setErrorMsg(null);
    setCreating(true);
    const res = await apiRequest<any>("/api/v1/families/", {
      method: "POST",
      body: JSON.stringify({
        name: familyName.trim(),
        origin_city: originCity.trim(),
        origin_country: "Ethiopia",
        privacy_level: privacyLevel,
      }),
    });
    setCreating(false);

    if (!res.success || !res.data?.slug) {
      setErrorMsg(tr(res.error?.message || "Could not create family workspace. Please try again."));
      return;
    }

    if (typeof window !== "undefined") {
      localStorage.setItem("kinkeep_onboarding_dismissed", "1");
    }
    setCreatedFamily({ name: res.data.name, slug: res.data.slug });
    setStep(3);
  };

  if (checkingAuth) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-[#1D150F] dark:bg-[#0B0B0D] flex items-center justify-center">
        <HeritageBackdrop />
        <div className="relative z-10 rounded-2xl bg-white/90 dark:bg-[#141417]/90 p-6 backdrop-blur-md shadow-lg">
          <Loader2 className="w-7 h-7 animate-spin text-[#C18B58]" />
        </div>
      </div>
    );
  }

  const firstName = (user?.full_name || user?.email || "").split(" ")[0] || tr("Friend");

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#1D150F] text-[#181716] dark:bg-[#0B0B0D] dark:text-[#FAFAFA] flex flex-col">
      <HeritageBackdrop />
      {/* Top Bar */}
      <header className="relative z-10 h-16 border-b border-[#EAE3D6]/90 dark:border-[#242429] bg-white/85 dark:bg-[#141417]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <KinKeepLogoMark className="w-9 h-9" />
            <span className="font-serif text-lg font-bold tracking-tight">{tr("Adera")}</span>
          </div>

          <div className="flex items-center gap-3">
            <PreferenceControls compact />
            <button
              type="button"
              onClick={() => markDismissedAndGo("/families")}
              className="text-xs font-medium text-[#6B6357] dark:text-[#A1A1AA] hover:text-[#181716] dark:hover:text-white transition-colors"
            >
              {tr("Skip for now")}
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered Onboarding Stage */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md border border-[#EAE3D6] dark:border-[#242429] rounded-3xl shadow-[0_24px_64px_rgba(24,23,22,0.14)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.6)] p-8 sm:p-11 md:p-12">
          {/* Step Progress Pills */}
          <div className="flex items-center justify-between gap-2 mb-8">
            <div className="flex items-center gap-2">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    step >= n ? "w-10 bg-[#C18B58]" : "w-5 bg-[#E4DDD0] dark:bg-[#2A2A32]"
                  }`}
                />
              ))}
            </div>
            <span className="text-xs font-medium text-[#736B5E] dark:text-[#9898A4] tabular-nums">
              {tr("Step")} {step} / 3
            </span>
          </div>

          {/* STEP 1: Welcome & Primary Focus */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#E4DDD0] dark:border-[#3A2F22] px-3 py-1 text-[11px] font-semibold text-[#C18B58] mb-3">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{tr("First-Time Setup")}</span>
                </div>
                <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#181716] dark:text-[#FAFAFA]">
                  {tr("Welcome to Adera,")} {firstName}.
                </h1>
                <p className="mt-2 text-sm text-[#5F574D] dark:text-[#A1A1AA] max-w-xl">
                  {tr("Let us tailor your first family workspace. What matters most to you today?")}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GOALS.map((goal) => {
                  const Icon = goal.icon;
                  const active = selectedGoal === goal.id;
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      onClick={() => setSelectedGoal(goal.id)}
                      aria-pressed={active}
                      className={`cursor-pointer rounded-2xl border p-4 text-left flex items-center gap-3.5 transition-all ${
                        active
                          ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#1E1914] shadow-xs"
                          : "border-[#EAE3D6] dark:border-[#242429] bg-[#FAF9F6] dark:bg-[#18181D] hover:border-[#C18B58]/50"
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          active
                            ? "bg-[#C18B58] text-white"
                            : "bg-white dark:bg-[#242429] text-[#C18B58] border border-[#EAE3D6] dark:border-[#2D2D34]"
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-sm font-semibold text-[#181716] dark:text-[#FAFAFA]">
                        {tr(goal.label)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => markDismissedAndGo("/families")}
                  className="text-xs font-medium text-[#6B6357] dark:text-[#A1A1AA] hover:text-[#181716] dark:hover:text-white"
                >
                  {tr("Explore discoverable families instead")}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="cursor-pointer inline-flex items-center gap-2 rounded-full bg-[#C18B58] hover:bg-[#AA7345] px-6 py-2.5 text-sm font-semibold text-white transition-colors"
                >
                  <span>{tr("Continue")}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Create First Family Space or Join */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#181716] dark:text-[#FAFAFA]">
                  {tr("Create your family sanctuary")}
                </h2>
                <p className="mt-1.5 text-sm text-[#5F574D] dark:text-[#A1A1AA]">
                  {tr("You automatically become the Family Owner and Family Circle Group Admin.")}
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleCreateFirstFamily} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1.5">
                      {tr("Family Name")} <span className="text-[#C18B58]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={familyName}
                      onChange={(e) => setFamilyName(e.target.value)}
                      placeholder={tr("e.g., Tadesse Family")}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A20] text-sm focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5">
                      {tr("Origin City / Region (Ethiopia)")}
                    </label>
                    <input
                      type="text"
                      value={originCity}
                      onChange={(e) => setOriginCity(e.target.value)}
                      placeholder={tr("e.g., Addis Ababa, Gondar")}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A20] text-sm focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1.5">{tr("Workspace Privacy")}</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPrivacyLevel("PRIVATE")}
                      className={`cursor-pointer rounded-xl border p-3 text-left flex items-start gap-2.5 transition-all ${
                        privacyLevel === "PRIVATE"
                          ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#1E1914]"
                          : "border-[#EAE3D6] dark:border-[#242429]"
                      }`}
                    >
                      <Lock className="w-4 h-4 text-[#C18B58] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold">{tr("Private (Invite-Only)")}</p>
                        <p className="text-[11px] text-[#6B6357] dark:text-[#9898A4]">
                          {tr("Hidden from search; relatives join by invitation link.")}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrivacyLevel("RESTRICTED")}
                      className={`cursor-pointer rounded-xl border p-3 text-left flex items-start gap-2.5 transition-all ${
                        privacyLevel === "RESTRICTED"
                          ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#1E1914]"
                          : "border-[#EAE3D6] dark:border-[#242429]"
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4 text-[#C18B58] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold">{tr("Discoverable (Admin Approval)")}</p>
                        <p className="text-[11px] text-[#6B6357] dark:text-[#9898A4]">
                          {tr("Relatives can find your family name and request to join.")}
                        </p>
                      </div>
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-xs font-medium text-[#6B6357] dark:text-[#A1A1AA] hover:text-[#181716] dark:hover:text-white"
                    >
                      {tr("Back")}
                    </button>
                    <button
                      type="button"
                      onClick={() => markDismissedAndGo("/families/join")}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C18B58] hover:underline"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{tr("I have an invitation code")}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={creating}
                    className="cursor-pointer inline-flex items-center gap-2 rounded-full bg-[#C18B58] hover:bg-[#AA7345] disabled:opacity-60 px-6 py-2.5 text-sm font-semibold text-white transition-colors"
                  >
                    {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{creating ? tr("Creating...") : tr("Create Sanctuary")}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STEP 3: Ready Checklist & Direct Shortcuts */}
          {step === 3 && createdFamily && (
            <div className="space-y-6 text-center py-2">
              <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>

              <div>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#181716] dark:text-[#FAFAFA]">
                  {createdFamily.name} {tr("is ready.")}
                </h2>
                <p className="mt-2 text-sm text-[#5F574D] dark:text-[#A1A1AA] max-w-lg mx-auto">
                  {tr("Your workspace and common Family Circle group chat have been created with you as Admin.")}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <Link
                  href={`/${createdFamily.slug}/chat`}
                  className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF9F6] dark:bg-[#18181D] hover:border-[#C18B58] p-4 flex flex-col items-center gap-2 transition-colors"
                >
                  <MessageSquare className="w-5 h-5 text-[#C18B58]" />
                  <span className="text-xs font-semibold">{tr("Open Family Chat")}</span>
                </Link>
                <Link
                  href={`/${createdFamily.slug}/tree`}
                  className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF9F6] dark:bg-[#18181D] hover:border-[#C18B58] p-4 flex flex-col items-center gap-2 transition-colors"
                >
                  <GitFork className="w-5 h-5 text-[#C18B58]" />
                  <span className="text-xs font-semibold">{tr("Open Family Tree")}</span>
                </Link>
                <Link
                  href={`/${createdFamily.slug}/dashboard`}
                  className="rounded-2xl bg-[#C18B58] hover:bg-[#AA7345] text-white p-4 flex flex-col items-center gap-2 transition-colors"
                >
                  <Compass className="w-5 h-5" />
                  <span className="text-xs font-semibold">{tr("Go to Dashboard")}</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
