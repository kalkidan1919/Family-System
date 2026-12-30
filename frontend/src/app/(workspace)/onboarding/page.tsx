"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  GitFork,
  Globe,
  Home,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Mic,
  Search,
  UserPlus,
} from "lucide-react";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { useLanguage } from "@/contexts/LanguageContext";
import { ETHIOPIAN_CITIES } from "@/lib/ethiopianCalendar";
import { apiRequest } from "@/services/api";

interface CurrentUser {
  id: string;
  email: string;
  full_name?: string;
  is_staff?: boolean;
  is_superuser?: boolean;
}

type Scene = "welcome" | "tree" | "voices" | "together" | "path" | "name" | "place" | "privacy" | "ready";
type Privacy = "PRIVATE" | "RESTRICTED";

const PHOTO: Record<Scene, string> = {
  welcome: "closing-horizon-family",
  tree: "galaxy-lineage-notebook",
  voices: "voice-recording-scene",
  together: "era-today-gathering",
  path: "hero-gallery-wall",
  name: "era-1950s-sepia",
  place: "moment-enkutatash-children",
  privacy: "galaxy-private-vault",
  ready: "celebration-dinner-qr",
};
const SCENES = Object.keys(PHOTO) as Scene[];
const TOUR: Scene[] = ["tree", "voices", "together"];
const SETUP: Scene[] = ["name", "place", "privacy"];

const BACK: Partial<Record<Scene, Scene>> = {
  tree: "welcome",
  voices: "tree",
  together: "voices",
  path: "together",
  name: "path",
  place: "name",
  privacy: "place",
};

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-[#F3C98B] px-7 py-3 text-[15px] font-semibold text-[#22160D] transition-colors hover:bg-[#FFDDA8] disabled:cursor-not-allowed disabled:opacity-45";
const QUIET =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-2 py-3 sm:px-4 text-[15px] font-medium text-[#EBDFD0] transition-colors hover:text-white";
const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3C98B]";
const CHIP = `inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-[15px] transition-colors ${FOCUS}`;
const CHIP_OFF = "border-white/25 bg-white/5 text-[#F6EDE1] hover:border-[#F3C98B] hover:bg-white/10";
const CHIP_ON = "border-[#F3C98B] bg-[#F3C98B] font-semibold text-[#22160D]";

/** A small family tree that draws itself, one generation at a time. */
function GrowingTree() {
  const people = [
    [110, 22, 0], [170, 22, 0],
    [60, 84, 1], [140, 84, 1], [220, 84, 1],
    [30, 146, 2], [90, 146, 2], [220, 146, 2],
  ];
  return (
    <svg viewBox="0 0 280 168" className="h-auto w-full max-w-[280px]" aria-hidden="true">
      <g fill="none" stroke="#F3C98B" strokeOpacity="0.75" strokeWidth="1.8" strokeLinecap="round">
        <path pathLength={1} className="kk-draw" d="M110 22H170" />
        <path pathLength={1} className="kk-draw" style={{ animationDelay: "0.4s" }} d="M140 22V84M140 53H60V84M140 53H220V84" />
        <path pathLength={1} className="kk-draw" style={{ animationDelay: "1.1s" }} d="M60 84V115M60 115H30V146M60 115H90V146M220 84V146" />
      </g>
      {people.map(([x, y, generation], i) => (
        <g key={i} className="animate-kk-pop" style={{ animationDelay: `${generation * 0.7 + 0.15}s` }}>
          <circle cx={x} cy={y} r="13" fill={i === 6 ? "#F3C98B" : "#3A281A"} stroke="#F3C98B" strokeWidth="1.8" />
          <circle cx={x} cy={y - 3} r="3.6" fill={i === 6 ? "#3A281A" : "#F3C98B"} />
          <path d={`M${x - 6} ${y + 7}a6 5 0 0 1 12 0`} fill={i === 6 ? "#3A281A" : "#F3C98B"} />
        </g>
      ))}
    </svg>
  );
}

/** A moving sound wave, standing in for an elder's recorded voice. */
function VoiceWave() {
  const bars = [10, 18, 30, 22, 38, 26, 44, 32, 20, 36, 48, 30, 18, 34, 42, 24, 14, 28, 20, 12];
  return (
    <div className="flex w-full max-w-[320px] items-center gap-4" aria-hidden="true">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F3C98B] text-[#22160D]">
        <Mic className="h-5 w-5" />
      </span>
      <span className="flex h-12 flex-1 items-center gap-1">
        {bars.map((height, i) => (
          <span
            key={i}
            className="kk-wave w-1 flex-1 rounded-full bg-[#F3C98B]/85"
            style={{ height, animationDelay: `${(i % 7) * 0.13}s` }}
          />
        ))}
      </span>
    </div>
  );
}

export default function FirstTimeOnboardingPage() {
  const router = useRouter();
  const { tr, language, setLanguage } = useLanguage();

  const [user, setUser] = useState<CurrentUser | null>(null);
  const [scene, setScene] = useState<Scene>("welcome");
  const [toured, setToured] = useState(false);
  const [familyName, setFamilyName] = useState("");
  const [city, setCity] = useState("");
  const [otherCity, setOtherCity] = useState(false);
  const [privacy, setPrivacy] = useState<Privacy>("PRIVATE");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [family, setFamily] = useState<{ name: string; slug: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstScene = useRef(true);

  useEffect(() => {
    let active = true;
    apiRequest<{ user: CurrentUser }>("/api/v1/auth/me").then((res) => {
      if (!active) return;
      if (!res.success || !res.data?.user) router.replace("/login");
      else if (res.data.user.is_staff || res.data.user.is_superuser) router.replace("/admin/dashboard");
      else setUser(res.data.user);
    });
    return () => {
      active = false;
    };
  }, [router]);

  // Screen readers and keyboards follow along when the scene changes.
  useEffect(() => {
    if (firstScene.current) {
      firstScene.current = false;
      return;
    }
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [scene]);

  const go = useCallback((next: Scene) => {
    setError(null);
    if (next === "tree") setToured(true);
    setScene(next);
  }, []);

  const nextInTour = useCallback(() => {
    const i = TOUR.indexOf(scene);
    go(TOUR[i + 1] ?? "path");
  }, [scene, go]);

  useEffect(() => {
    if (!TOUR.includes(scene)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") nextInTour();
      if (e.key === "ArrowLeft") go(BACK[scene]!);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scene, nextInTour, go]);

  const finish = () => localStorage.setItem("kinkeep_onboarding_dismissed", "1");
  const leaveTo = (href: string) => {
    finish();
    router.push(href);
  };

  const names = useMemo(() => (user?.full_name || "").trim().split(/\s+/).filter(Boolean), [user]);
  const suggestions = useMemo(() => {
    const picks = Array.from(new Set([names[names.length - 1], names[0]].filter(Boolean)));
    return picks.map((n) => (language === "am" ? `የ${n} ቤተሰብ` : `${n} Family`));
  }, [names, language]);

  const createFamily = async () => {
    setError(null);
    setCreating(true);
    const res = await apiRequest<{ name: string; slug: string }>("/api/v1/families/", {
      method: "POST",
      body: JSON.stringify({
        name: familyName.trim(),
        origin_city: city.trim(),
        origin_country: "Ethiopia",
        privacy_level: privacy,
      }),
    });
    setCreating(false);
    if (!res.success || !res.data?.slug) {
      setError(tr(res.error?.message || "Could not create family workspace. Please try again."));
      return;
    }
    finish();
    setFamily({ name: res.data.name, slug: res.data.slug });
    go("ready");
  };

  if (!user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#140E09]" role="status" aria-label={tr("Loading...")}>
        <KinKeepLogoMark className="h-14 w-14 animate-pulse" />
      </div>
    );
  }

  const chapter = TOUR.includes(scene) ? TOUR : SETUP.includes(scene) ? SETUP : null;
  const position = chapter ? chapter.indexOf(scene) : -1;
  const upcoming = SCENES[SCENES.indexOf(scene) + 1];
  const back = scene === "path" && !toured ? "welcome" : BACK[scene];

  const title = (text: string) => (
    <h1
      ref={headingRef}
      tabIndex={-1}
      className="text-balance font-serif text-[34px] font-bold leading-[1.12] text-white outline-none sm:text-5xl lg:text-[56px]"
    >
      {text}
    </h1>
  );
  const lead = (text: string) => (
    <p className="mt-4 max-w-lg text-base leading-relaxed text-[#E3D6C5] sm:text-lg">{text}</p>
  );

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[#140E09] text-white">
      {/* Photographs fade into one another and melt into the dark side that holds the words */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[56dvh] overflow-hidden lg:fixed lg:inset-y-0 lg:left-[34%] lg:right-0 lg:h-auto" aria-hidden="true">
        {SCENES.filter((s) => s === scene || s === upcoming || s === back).map((s) => (
          <div
            key={s}
            className={`absolute inset-0 transition-opacity duration-1000 motion-reduce:transition-none ${s === scene ? "opacity-100" : "opacity-0"}`}
          >
            <Image
              src={`/assets/onboarding/${PHOTO[s]}.jpg`}
              alt=""
              fill
              priority={s === "welcome"}
              sizes="(min-width: 1024px) 66vw, 100vw"
              className="animate-kk-kenburns object-cover"
            />
          </div>
        ))}
        <div className="absolute inset-0 bg-gradient-to-b from-[#140E09]/70 via-[#140E09]/10 to-[#140E09] lg:bg-[linear-gradient(90deg,#140E09_0%,rgba(20,14,9,0.82)_14%,rgba(20,14,9,0.4)_36%,rgba(20,14,9,0)_62%)]" />
        <div className="absolute inset-x-0 top-0 hidden h-32 bg-gradient-to-b from-[#140E09]/50 to-transparent lg:block" />
      </div>

      <header className="relative z-20 flex h-20 items-center justify-between gap-3 px-5 sm:px-10 lg:px-16">
        <span className="inline-flex items-center gap-2.5">
          <KinKeepLogoMark className="h-9 w-9" />
          <span className="font-serif text-xl font-bold">{tr("Adera")}</span>
        </span>
        <span className="flex items-center gap-1 sm:gap-3">
          <button
            type="button"
            onClick={() => setLanguage(language === "en" ? "am" : "en")}
            aria-label={language === "en" ? "አማርኛ" : "English"}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full bg-black/35 px-3.5 text-[13px] font-semibold backdrop-blur-sm hover:bg-black/55 ${FOCUS}`}
          >
            <Globe className="h-4 w-4" />
            {language === "en" ? "አማርኛ" : "English"}
          </button>
          {scene !== "ready" && (
            <button
              type="button"
              onClick={() => leaveTo("/families")}
              className={`min-h-10 rounded-full bg-black/35 px-3.5 text-[13px] font-semibold backdrop-blur-sm hover:bg-black/55 ${FOCUS}`}
            >
              {tr("Skip for now")}
            </button>
          )}
        </span>
      </header>

      <main className="relative z-10 flex flex-1 flex-col justify-end px-5 pb-8 pt-[24dvh] sm:px-10 lg:justify-center lg:px-16 lg:pb-16 lg:pt-4">
        <div className={`w-full ${scene === "path" ? "max-w-5xl" : "max-w-xl"}`}>
          {chapter && (
            <div
              className="mb-7 flex max-w-[220px] gap-2"
              role="progressbar"
              aria-label={tr("Progress")}
              aria-valuemin={1}
              aria-valuemax={chapter.length}
              aria-valuenow={position + 1}
            >
              {chapter.map((s, i) => (
                <span key={s} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${i <= position ? "bg-[#F3C98B]" : "bg-white/25"}`} />
              ))}
            </div>
          )}

          <div key={scene} className="animate-kk-fade-up">
            {scene === "welcome" && (
              <>
                <p className="mb-3 text-lg font-medium text-[#F3C98B]">
                  {tr("Welcome")}
                  {names[0] ? `${language === "am" ? "፣" : ","} ${names[0]}` : ""}
                </p>
                {title(tr("Every family has a story. Yours starts here."))}
                {lead(tr("Adera means something precious, entrusted to your care. Take a minute to see how it keeps your family together."))}
                <div className="mt-9 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => go("tree")} className={`${PRIMARY} ${FOCUS}`}>
                    {tr("Show me around")} <ArrowRight className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => go("path")} className={`${QUIET} ${FOCUS}`}>
                    {tr("Go straight to setup")}
                  </button>
                </div>
              </>
            )}

            {scene === "tree" && (
              <>
                <div className="mb-7"><GrowingTree /></div>
                {title(tr("See where you come from"))}
                {lead(tr("Add one person at a time and watch the generations connect, on your mother's side and your father's."))}
              </>
            )}
            {scene === "voices" && (
              <>
                <div className="mb-8"><VoiceWave /></div>
                {title(tr("Keep their voices"))}
                {lead(tr("Record your elders telling their own stories, so your grandchildren can hear them too."))}
              </>
            )}
            {scene === "together" && (
              <>
                {title(tr("Stay close, wherever you live"))}
                {lead(tr("Plan gatherings, share photos and talk in one private place made only for your family."))}
              </>
            )}

            {scene === "path" && (
              <>
                {title(tr("How would you like to begin?"))}
                <div className="mt-8 grid gap-3 sm:grid-cols-3 sm:gap-4">
                  {[
                    { icon: Home, name: "Start our family space", text: "Be the first, then bring your relatives in.", act: () => go("name"), main: true },
                    { icon: KeyRound, name: "I was invited", text: "Open the invitation a relative sent you.", act: () => leaveTo("/families/join") },
                    { icon: Search, name: "Find my family", text: "See if a relative has already started one.", act: () => leaveTo("/families/join") },
                  ].map(({ icon: Icon, name, text, act, main }) => (
                    <button
                      key={name}
                      type="button"
                      onClick={act}
                      className={`group flex items-center gap-4 rounded-3xl border p-5 text-left backdrop-blur-md transition-all duration-300 hover:-translate-y-1 sm:min-h-[220px] sm:flex-col sm:items-start sm:justify-between sm:p-6 ${FOCUS} ${
                        main ? "border-[#F3C98B] bg-[#F3C98B] text-[#22160D] hover:bg-[#FFDDA8]" : "border-white/20 bg-[#1D140D]/80 text-white hover:border-[#F3C98B]"
                      }`}
                    >
                      <Icon className={`h-7 w-7 shrink-0 ${main ? "" : "text-[#F3C98B]"}`} strokeWidth={1.7} />
                      <span>
                        <span className="block font-serif text-xl font-bold sm:text-2xl">{tr(name)}</span>
                        <span className={`mt-1.5 block text-sm leading-relaxed ${main ? "text-[#4A3220]" : "text-[#DCCFBE]"}`}>{tr(text)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {scene === "name" && (
              <>
                {title(tr("What do people call your family?"))}
                {suggestions.length > 0 && (
                  <div className="mt-7 flex flex-wrap gap-2.5">
                    {suggestions.map((s) => (
                      <button key={s} type="button" aria-pressed={familyName === s} onClick={() => setFamilyName(s)} className={`${CHIP} ${familyName === s ? CHIP_ON : CHIP_OFF}`}>
                        {familyName === s && <Check className="h-4 w-4" />}
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  type="text"
                  value={familyName}
                  maxLength={100}
                  onChange={(e) => setFamilyName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && familyName.trim()) go("place");
                  }}
                  aria-label={tr("Family Name")}
                  placeholder={tr("or write it your way")}
                  className="kk-line-input mt-6 w-full border-0 border-b-2 border-white/30 bg-transparent px-0 py-3 font-serif text-2xl text-[#F3C98B] outline-none transition-colors focus:border-[#F3C98B] focus:ring-0 sm:text-3xl"
                />
              </>
            )}

            {scene === "place" && (
              <>
                {title(tr("Where does your story begin?"))}
                {lead(tr("Choose the place your family calls its roots."))}
                <div className="mt-7 flex flex-wrap gap-2.5">
                  {ETHIOPIAN_CITIES.map((c) => {
                    const on = !otherCity && city === c.name;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          setOtherCity(false);
                          setCity(on ? "" : c.name);
                        }}
                        className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                      >
                        {on ? <Check className="h-4 w-4" /> : <MapPin className="h-4 w-4 text-[#F3C98B]" />}
                        {tr(c.name)}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={otherCity}
                    onClick={() => {
                      setOtherCity(true);
                      setCity("");
                    }}
                    className={`${CHIP} ${otherCity ? CHIP_ON : CHIP_OFF}`}
                  >
                    {tr("Somewhere else")}
                  </button>
                </div>
                {otherCity && (
                  <input
                    type="text"
                    autoFocus
                    value={city}
                    maxLength={100}
                    onChange={(e) => setCity(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) go("privacy");
                    }}
                    aria-label={tr("Town or village")}
                    placeholder={tr("Town or village")}
                    className="kk-line-input mt-5 w-full border-0 border-b-2 border-white/30 bg-transparent px-0 py-3 font-serif text-2xl text-[#F3C98B] outline-none transition-colors focus:border-[#F3C98B] focus:ring-0"
                  />
                )}
              </>
            )}

            {scene === "privacy" && (
              <>
                {title(tr("Who can find you?"))}
                <div className="mt-7 space-y-3">
                  {[
                    { id: "PRIVATE" as Privacy, icon: Lock, name: "Only people we invite", text: "Your family stays hidden from search." },
                    { id: "RESTRICTED" as Privacy, icon: Compass, name: "Relatives can look for us", text: "They find your family name and ask to join. You approve each one." },
                  ].map(({ id, icon: Icon, name, text }) => {
                    const on = privacy === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={on}
                        disabled={creating}
                        onClick={() => setPrivacy(id)}
                        className={`flex w-full items-center gap-4 rounded-2xl border p-5 text-left backdrop-blur-md transition-colors ${FOCUS} ${
                          on ? "border-[#F3C98B] bg-[#3A2817]/90" : "border-white/20 bg-[#1D140D]/80 hover:border-white/50"
                        }`}
                      >
                        <Icon className="h-6 w-6 shrink-0 text-[#F3C98B]" strokeWidth={1.7} />
                        <span className="flex-1">
                          <span className="block text-[17px] font-semibold">{tr(name)}</span>
                          <span className="mt-0.5 block text-sm text-[#DCCFBE]">{tr(text)}</span>
                        </span>
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-[#F3C98B] bg-[#F3C98B] text-[#22160D]" : "border-white/40"}`}>
                          {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-4 text-sm text-[#DCCFBE]">{tr("You can change this later in Settings.")}</p>
              </>
            )}

            {scene === "ready" && family && (
              <>
                <p className="mb-3 break-words font-serif text-2xl font-bold text-[#F3C98B] sm:text-3xl">{family.name}</p>
                {title(tr("Your family has a home now."))}
                {lead(tr("A family tree is waiting for its first name, and a family chat is ready for everyone you invite."))}
                <div className="mt-9 flex flex-wrap items-center gap-3">
                  <Link href={`/${family.slug}/tree`} className={`${PRIMARY} ${FOCUS}`}>
                    <GitFork className="h-4 w-4" /> {tr("Plant the family tree")}
                  </Link>
                  <Link href={`/${family.slug}/members/invite`} className={`inline-flex min-h-12 items-center gap-2 rounded-full border border-white/35 bg-black/30 px-6 py-3 text-[15px] font-semibold backdrop-blur-sm hover:border-[#F3C98B] ${FOCUS}`}>
                    <UserPlus className="h-4 w-4" /> {tr("Invite relatives")}
                  </Link>
                  <Link href={`/${family.slug}/dashboard`} className={`${QUIET} ${FOCUS}`}>
                    {tr("Go to our home page")}
                  </Link>
                </div>
              </>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-5 flex items-start gap-2.5 rounded-2xl border border-red-300/40 bg-red-950/80 px-4 py-3 text-sm text-red-100">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </p>
          )}

          {back && (
            <div className="mt-9 flex items-center gap-2">
              <button
                type="button"
                onClick={() => go(back)}
                disabled={creating}
                aria-label={tr("Back")}
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/30 bg-black/30 transition-colors hover:border-white ${FOCUS}`}
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              {TOUR.includes(scene) && (
                <button type="button" onClick={nextInTour} className={`${PRIMARY} ${FOCUS}`}>
                  {tr("Continue")} <ArrowRight className="h-4 w-4" />
                </button>
              )}
              {scene === "name" && (
                <button type="button" disabled={!familyName.trim()} onClick={() => go("place")} className={`${PRIMARY} ${FOCUS}`}>
                  {tr("Continue")} <ArrowRight className="h-4 w-4" />
                </button>
              )}
              {scene === "place" && (
                <button type="button" onClick={() => go("privacy")} className={`${PRIMARY} ${FOCUS}`}>
                  {city.trim() ? tr("Continue") : tr("Decide later")} <ArrowRight className="h-4 w-4" />
                </button>
              )}
              {scene === "privacy" && (
                <button type="button" disabled={creating} onClick={createFamily} className={`${PRIMARY} ${FOCUS}`}>
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  {creating ? tr("Preparing your space...") : tr("Open our family space")}
                </button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
