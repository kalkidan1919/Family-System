"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const VisitorChatbotWidget = dynamic(
  () => import("@/components/common/VisitorChatbotWidget").then((m) => m.VisitorChatbotWidget),
  { ssr: false }
);

/** Delays mounting the corner visitor chatbot until the main page finishes initial paint/hydration. */
export function DeferredVisitorChatbot() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const win = window as any;
    let idleId: number | null = null;
    let timerId: number | null = null;

    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(() => setReady(true), { timeout: 2500 });
    } else {
      timerId = window.setTimeout(() => setReady(true), 1200);
    }

    return () => {
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  if (!ready) return null;
  return <VisitorChatbotWidget />;
}
