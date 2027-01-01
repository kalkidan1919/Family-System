"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Navbar } from "@/components/layout/Navbar";
import { FramerHeroCanvas } from "@/components/onboarding/FramerHeroCanvas";
import { WordRibbon } from "@/components/onboarding/WordRibbon";
import { LazySection } from "@/components/landing/LazySection";

const ScrollHairline = dynamic(
  () => import("@/components/onboarding/ScrollHairline").then((m) => m.ScrollHairline),
  { ssr: false }
);
const ScrollStatement = dynamic(() => import("@/components/landing/ScrollStatement").then((m) => m.ScrollStatement));
const FeatureStage = dynamic(() => import("@/components/landing/FeatureStage").then((m) => m.FeatureStage));
const YearsSlider = dynamic(() => import("@/components/landing/YearsSlider").then((m) => m.YearsSlider));
const AlbumWall = dynamic(() => import("@/components/landing/AlbumWall").then((m) => m.AlbumWall));
const AskAdera = dynamic(() => import("@/components/landing/AskAdera").then((m) => m.AskAdera));
const FamilyChat = dynamic(() => import("@/components/landing/FamilyChat").then((m) => m.FamilyChat));
const GuestAlbum = dynamic(() => import("@/components/landing/GuestAlbum").then((m) => m.GuestAlbum));
const TwoCalendars = dynamic(() => import("@/components/landing/TwoCalendars").then((m) => m.TwoCalendars));
const MoreInside = dynamic(() => import("@/components/landing/MoreInside").then((m) => m.MoreInside));
const StartSteps = dynamic(() => import("@/components/landing/StartSteps").then((m) => m.StartSteps));
const PrivateByDefault = dynamic(() => import("@/components/landing/PrivateByDefault").then((m) => m.PrivateByDefault));
const PricingAndClosing = dynamic(() => import("@/components/landing/PricingAndClosing").then((m) => m.PricingAndClosing));
const Footer = dynamic(() => import("@/components/layout/Footer").then((m) => m.Footer));

export default function OnboardingLandingPage() {
  const [hasScrolled, setHasScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY > 12) {
        setHasScrolled(true);
        window.removeEventListener("scroll", onScroll);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#181716] dark:text-[#FAFAFA] overflow-x-clip">
      <Navbar />
      {hasScrolled && <ScrollHairline />}

      <FramerHeroCanvas />
      <WordRibbon />
      <LazySection minHeight={360}><ScrollStatement /></LazySection>
      <LazySection id="features" minHeight={640}><FeatureStage /></LazySection>
      <LazySection id="era-timeline" minHeight={620}><YearsSlider /></LazySection>
      <LazySection id="albums" minHeight={680}><AlbumWall /></LazySection>
      <LazySection id="ask-adera" minHeight={520}><AskAdera /></LazySection>
      <LazySection id="family-chat" minHeight={560}><FamilyChat /></LazySection>
      <LazySection id="qr-vault" minHeight={540}><GuestAlbum /></LazySection>
      <LazySection id="calendars" minHeight={480}><TwoCalendars /></LazySection>
      <LazySection id="more" minHeight={420}><MoreInside /></LazySection>
      <LazySection id="how-it-works" minHeight={420}><StartSteps /></LazySection>
      <LazySection id="privacy-promise" minHeight={460}><PrivateByDefault /></LazySection>
      <LazySection id="pricing" minHeight={1100}><PricingAndClosing /></LazySection>
      <LazySection minHeight={320}><Footer /></LazySection>
    </div>
  );
}
