"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import * as THREE from "three";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import {
  Bot,
  Camera,
  GitFork,
  HardDrive,
  Lock,
  MessageSquare,
  Mic,
  Pause,
  Play,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import RealQRCode from "@/components/events/RealQRCode";
import { useLanguage } from "@/contexts/LanguageContext";

interface OrbitPlanet {
  id: string;
  title: string;
  badge: string;
  isSoon?: boolean;
  icon: typeof GitFork;
  image: string;
  imageAlt: string;
  /** Position on the circular orbital ring (% inside square orbit stage) */
  angleDeg: number;
  orbColor: string;
}

const ORBIT_PLANETS: OrbitPlanet[] = [
  {
    id: "tree",
    title: "Family Tree",
    badge: "Live Feature",
    icon: GitFork,
    image: "/assets/onboarding/galaxy-lineage-notebook.jpg",
    imageAlt: "Ethiopian grandfather and adult son tracing their branching family lineage beside vintage portraits",
    angleDeg: -90,
    orbColor: "from-[#C18B58] to-[#8F5B2D]",
  },
  {
    id: "heritage",
    title: "Voice & Stories",
    badge: "Live Feature",
    icon: Mic,
    image: "/assets/onboarding/voice-recording-scene.jpg",
    imageAlt: "Ethiopian grandmother speaking into a microphone while granddaughter records her voice memoir",
    angleDeg: -38,
    orbColor: "from-[#B5653B] to-[#7A3B22]",
  },
  {
    id: "memories",
    title: "Photo Vault",
    badge: "Live Feature",
    icon: Camera,
    image: "/assets/onboarding/story-grandfather-album.jpg",
    imageAlt: "Ethiopian grandfather and granddaughter flipping through preserved family albums",
    angleDeg: 14,
    orbColor: "from-[#D49E6A] to-[#A66E3E]",
  },
  {
    id: "events",
    title: "Events & QR",
    badge: "Live Feature",
    icon: QrCode,
    image: "/assets/onboarding/events-qr-scanning.jpg",
    imageAlt: "Ethiopian wedding guest scanning a brass QR stand on the dinner table",
    angleDeg: 66,
    orbColor: "from-[#9C6635] to-[#6B4220]",
  },
  {
    id: "workspace",
    title: "Private Space",
    badge: "Live Feature",
    icon: ShieldCheck,
    image: "/assets/onboarding/galaxy-private-vault.jpg",
    imageAlt: "Ethiopian couple smiling beside a carved wooden keepsake sanctuary chest of framed photos",
    angleDeg: 118,
    orbColor: "from-[#7E8D68] to-[#4A5D3B]",
  },
  {
    id: "chat",
    title: "Family Chat",
    badge: "Live Feature",
    isSoon: false,
    icon: MessageSquare,
    image: "/assets/onboarding/family-chat-scene.jpg",
    imageAlt: "Ethiopian mother and daughter smiling together over a phone message circle",
    angleDeg: 168,
    orbColor: "from-[#8F6D52] to-[#4D3828]",
  },
  {
    id: "ai",
    title: "AI Assistant",
    badge: "Coming Soon",
    isSoon: true,
    icon: Bot,
    image: "/assets/onboarding/ai-heritage-scene.jpg",
    imageAlt: "Ethiopian father searching archival family portraits and lineage on a laptop",
    angleDeg: 218,
    orbColor: "from-[#B08D57] to-[#5E4728]",
  },
];

export function UniverseGalaxy3D() {
  const { tr } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const [selectedId, setSelectedId] = useState<string>("tree");
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [webglReady, setWebglReady] = useState(true);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });
  const stageScale = useTransform(scrollYProgress, [0, 0.4, 0.9], [0.95, 1, 0.97]);

  const activePlanet = useMemo(
    () => ORBIT_PLANETS.find((p) => p.id === selectedId) || ORBIT_PLANETS[0],
    [selectedId]
  );

  // Three.js rotating golden heritage spiral inside the left galaxy orb stage
  useEffect(() => {
    const container = canvasRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const w = container.clientWidth || 460;
    const h = container.clientHeight || 460;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 100);
    camera.position.set(0, 1.1, 4.9);
    camera.lookAt(0, 0, 0);

    const group = new THREE.Group();
    scene.add(group);

    // 4-arm Meskel-inspired golden spiral particles
    const count = 620;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const gold = new THREE.Color("#C18B58");
    const amber = new THREE.Color("#E4BD88");
    const rust = new THREE.Color("#8C4A32");

    for (let i = 0; i < count; i++) {
      const arm = i % 4;
      const r = Math.pow(Math.random(), 0.78) * 2.8;
      const ang = (arm * Math.PI) / 2 + r * 1.25;
      const scatter = (Math.random() - 0.5) * 0.4;
      pos[i * 3] = Math.cos(ang) * r + scatter;
      pos[i * 3 + 1] = (Math.random() - 0.5) * (0.35 / (r + 0.6));
      pos[i * 3 + 2] = Math.sin(ang) * r + scatter;

      const mix = gold.clone().lerp(i % 5 === 0 ? rust : amber, Math.random());
      col[i * 3] = mix.r;
      col[i * 3 + 1] = mix.g;
      col[i * 3 + 2] = mix.b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.048,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    const spiral = new THREE.Points(starGeo, starMat);
    group.add(spiral);

    // Golden sun core
    const sunGeo = new THREE.SphereGeometry(0.24, 28, 28);
    const sunMat = new THREE.MeshBasicMaterial({ color: "#E4BD88" });
    const sun = new THREE.Mesh(sunGeo, sunMat);
    group.add(sun);

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || !renderer) return;
      camera.aspect = Math.max(240, rect.width) / Math.max(240, rect.height);
      camera.updateProjectionMatrix();
      renderer.setSize(Math.max(240, rect.width), Math.max(240, rect.height));
    });
    ro.observe(container);

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = window.requestAnimationFrame(animate);
      const t = shouldReduceMotion ? 0 : clock.getElapsedTime();
      if (!shouldReduceMotion) {
        spiral.rotation.y = t * 0.07;
        sun.scale.setScalar(1 + Math.sin(t * 2.2) * 0.07);
      }
      renderer?.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      starGeo.dispose();
      starMat.dispose();
      sunGeo.dispose();
      sunMat.dispose();
      renderer?.dispose();
    };
  }, [shouldReduceMotion]);

  const ActiveIcon = activePlanet.icon;

  return (
    <section
      id="features"
      ref={sectionRef}
      className="relative bg-gradient-to-b from-[#17110C] via-[#120D09] to-[#17110C] text-white py-8 sm:py-12 min-h-[calc(100vh-4rem)] flex items-center overflow-hidden scroll-mt-16 md:snap-start"
    >
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 34, scale: 0.96 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: false, amount: 0.14 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        style={shouldReduceMotion ? undefined : { scale: stageScale }}
        className="relative z-10 max-w-7xl w-full mx-auto px-6 sm:px-8 lg:px-12 will-change-transform"
      >
        {/* Minimal Cosmic Section Title (clean direct hierarchy, no repetitive eyebrow) */}
        <div className="mb-5 max-w-2xl">
          <h2 className="font-serif text-2xl sm:text-[1.95rem] lg:text-[2.2rem] font-normal text-balance">
            {tr("Click an orbiting planet to explore.")}
          </h2>
        </div>

        {/* SPLIT GALAXY LAYOUT: Left = Interactive Planetary Ring | Right = Visual Image Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center rounded-3xl border border-[#C18B58]/25 bg-[#0F0B08]/95 p-4 sm:p-6 shadow-[0_28px_72px_rgba(0,0,0,0.55)]">
          {/* LEFT SIDE: 3D Heritage Galaxy + Circular Orbital Feature Planets */}
          <div className="lg:col-span-5 flex flex-col items-center">
            {/* Circular Orbital Canvas Stage */}
            <div className="relative w-full max-w-[300px] sm:max-w-[330px] aspect-square flex items-center justify-center">
              {webglReady && (
                <div
                  ref={canvasRef}
                  className="absolute inset-0 rounded-full overflow-hidden"
                  aria-label={tr("Interactive 3D Heritage Galaxy")}
                />
              )}

              {/* Concentric Orbit Rings */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-6 sm:inset-8 rounded-full border border-dashed border-[#C18B58]/35"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-20 sm:inset-24 rounded-full border border-[#C18B58]/20"
              />

              {/* Center Sun Icon Emblem */}
              <div className="relative z-10 w-16 h-16 rounded-full bg-gradient-to-br from-[#E4BD88] to-[#C18B58] flex items-center justify-center text-[#18120D] shadow-[0_0_40px_rgba(228,189,136,0.55)] ring-4 ring-[#C18B58]/25 pointer-events-none">
                <ActiveIcon className="w-7 h-7" />
              </div>

              {/* Orbiting Icon Circles Placed Cleanly Around the Ring */}
              {ORBIT_PLANETS.map((planet, idx) => {
                const Icon = planet.icon;
                const active = planet.id === selectedId;
                const rad = (planet.angleDeg * Math.PI) / 180;
                const radiusPct = 39; // cleanly inside the square container without clipping
                const leftPct = 50 + Math.cos(rad) * radiusPct;
                const topPct = 50 + Math.sin(rad) * radiusPct;

                return (
                  <button
                    key={planet.id}
                    type="button"
                    onClick={() => setSelectedId(planet.id)}
                    aria-label={`${tr(planet.title)}${planet.isSoon ? ` (${tr("Coming Soon")})` : ""}`}
                    aria-pressed={active}
                    style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    className="group cursor-pointer -translate-x-1/2 -translate-y-1/2 absolute z-20 p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88] rounded-full"
                  >
                    <span
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br ${planet.orbColor} flex items-center justify-center text-white transition-transform duration-200 ease-out group-hover:scale-110 group-active:scale-95 ${
                        active
                          ? "scale-115 ring-4 ring-[#E4BD88] shadow-[0_0_24px_rgba(228,189,136,0.65)]"
                          : "ring-2 ring-white/25 opacity-90 group-hover:opacity-100"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    {planet.isSoon && (
                      <span className="absolute -top-0.5 -right-1 rounded-full bg-amber-300 text-[#181716] px-1.5 py-0.5 text-[8px] font-bold uppercase shadow">
                        {tr("Soon")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Compact Icon Legend Strip Below Orbit */}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {ORBIT_PLANETS.map((planet) => {
                const active = planet.id === selectedId;
                return (
                  <button
                    key={planet.id}
                    type="button"
                    onClick={() => setSelectedId(planet.id)}
                    className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-medium border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4BD88] ${
                      active
                        ? "bg-[#C18B58] text-white border-[#E4BD88]"
                        : "bg-white/5 text-white/80 border-white/15 hover:text-white hover:border-white/35"
                    }`}
                  >
                    {tr(planet.title)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT SIDE: Image-First Expanding Visual Feature Card */}
          <div className="lg:col-span-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={activePlanet.id}
                initial={{ opacity: 0, scale: 0.97, x: 10 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.98, x: -8 }}
                transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                className="relative aspect-[16/10] max-h-[380px] w-full rounded-3xl overflow-hidden border border-[#C18B58]/45 bg-[#19130E] shadow-2xl"
              >
                <Image
                  src={activePlanet.image}
                  alt={activePlanet.imageAlt}
                  fill
                  sizes="(max-width: 1024px) 100vw, 680px"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/20" />

                {/* Top Badge Overlay (Strictly selected language only) */}
                <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-black/60 backdrop-blur-md border border-white/20 px-3.5 py-1.5 text-xs font-semibold text-white">
                    <ActiveIcon className="w-3.5 h-3.5 text-[#E4BD88]" />
                    <span>{tr(activePlanet.title)}</span>
                  </span>

                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider ${
                      activePlanet.isSoon
                        ? "bg-amber-300 text-[#181716]"
                        : "bg-[#C18B58] text-white"
                    }`}
                  >
                    {tr(activePlanet.badge)}
                  </span>
                </div>

                {/* Feature-Specific Visual Overlay (Minimal Text, Visual First!) */}
                <div className="absolute bottom-4 left-4 right-4">
                  {activePlanet.id === "tree" && (
                    <div className="rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-white">
                        <span className="px-2.5 py-1 rounded-lg bg-[#C18B58]/30 border border-[#C18B58]/60">
                          {tr("Gen 1")}
                        </span>
                        <span className="text-[#E4BD88]">→</span>
                        <span className="px-2.5 py-1 rounded-lg bg-[#C18B58]/30 border border-[#C18B58]/60">
                          {tr("Gen 2")}
                        </span>
                        <span className="text-[#E4BD88]">→</span>
                        <span className="px-2.5 py-1 rounded-lg bg-[#C18B58] text-white font-bold">
                          ∞
                        </span>
                      </div>
                      <span className="text-[11px] text-[#EADBC8]">
                        {tr("Parents · Spouses · Uncles · Aunts")}
                      </span>
                    </div>
                  )}

                  {activePlanet.id === "heritage" && (
                    <div className="rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3.5 flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => setVoicePlaying((v) => !v)}
                        aria-label={voicePlaying ? tr("Pause voice sample") : tr("Play voice sample")}
                        className="w-9 h-9 rounded-full bg-[#C18B58] text-white flex items-center justify-center shrink-0 hover:bg-[#AA7345]"
                      >
                        {voicePlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                      </button>
                      <div className="flex-1 flex items-end gap-1 h-5">
                        {[40, 75, 95, 55, 85, 100, 60, 80, 50, 90, 65, 45, 75, 55].map((h, i) => (
                          <span
                            key={i}
                            style={{
                              height: voicePlaying ? `${h}%` : `${Math.round(h * 0.62)}%`,
                              transitionDelay: `${i * 25}ms`,
                            }}
                            className={`flex-1 rounded-full bg-[#E4BD88] transition-all duration-300 ${
                              voicePlaying && !shouldReduceMotion ? "animate-pulse" : ""
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-white/90">02:14</span>
                    </div>
                  )}

                  {activePlanet.id === "memories" && (
                    <div className="rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs text-white">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <HardDrive className="w-3.5 h-3.5 text-[#E4BD88]" />
                          <span>{tr("Family Vault Storage")}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[#E4BD88]">6.4 / 25 GB</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/15 flex overflow-hidden">
                        <div className="w-[45%] bg-[#C18B58]" />
                        <div className="w-[20%] bg-[#E4BD88]" />
                        <div className="w-[10%] bg-emerald-500" />
                      </div>
                    </div>
                  )}

                  {activePlanet.id === "events" && (
                    <div className="rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3.5 flex items-center gap-4">
                      <div className="rounded-xl bg-white p-1.5 shrink-0">
                        <RealQRCode value="https://kinkeep.app/events/rsvp/demo" size={62} />
                      </div>
                      <div className="space-y-1">
                        <p className="font-serif text-sm font-semibold text-white">
                          {tr("Meskel Reunion · Meskerem 17")}
                        </p>
                        <p className="text-[11px] text-[#EADBC8]">
                          {tr("Gregorian ⇄ Ethiopian · Scan to Upload")}
                        </p>
                      </div>
                    </div>
                  )}

                  {activePlanet.id === "workspace" && (
                    <div className="rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Lock className="w-3.5 h-3.5 text-[#E4BD88]" />
                        <span>{tr("Private or Discoverable Access")}</span>
                      </span>
                      <span className="rounded-full bg-[#C18B58]/30 border border-[#C18B58]/50 px-2.5 py-0.5 text-[10px]">
                        {tr("Admin Approval")}
                      </span>
                    </div>
                  )}

                  {activePlanet.id === "chat" && (
                    <div className="rounded-2xl bg-black/70 backdrop-blur-md border border-[#C18B58]/45 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#E4BD88] font-semibold">
                        <span># {tr("Family Circle")}</span>
                        <span>{tr("Admin & Media Sharing")}</span>
                      </div>
                      <div className="flex flex-col gap-1.5 text-xs">
                        <div className="self-start rounded-xl bg-white/15 px-3 py-1.5 text-white">
                          <span className="text-[#E4BD88] font-semibold mr-1.5">Aster:</span>
                          {tr("Sunday coffee photos uploaded!")}
                        </div>
                        <div className="self-end rounded-xl bg-[#C18B58]/80 px-3 py-1.5 text-white">
                          <span className="font-semibold mr-1.5">Dawit:</span>
                          {tr("Viewing from Toronto now")}
                        </div>
                      </div>
                    </div>
                  )}

                  {activePlanet.id === "ai" && (
                    <div className="rounded-2xl bg-black/70 backdrop-blur-md border border-amber-300/35 p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-white">
                        <Bot className="w-4 h-4 text-[#E4BD88] shrink-0" />
                        <span>“{tr("Find 2016 Gondar photos")}”</span>
                      </div>
                      <span className="rounded-full bg-amber-300 text-[#181716] px-2.5 py-0.5 text-[10px] font-bold uppercase shrink-0">
                        {tr("Coming Soon")}
                      </span>
                    </div>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
