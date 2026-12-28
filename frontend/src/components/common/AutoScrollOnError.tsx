"use client";

import { useEffect } from "react";

const ERROR_SELECTOR = [
  '[role="alert"]',
  '[data-error-banner="true"]',
  'div[class*="bg-red-50"][class*="border-red-"]',
  'div[class*="bg-red-950"][class*="border-red-"]',
  'div[class*="bg-amber-50"][class*="border-amber-"]',
].join(", ");

function findErrorTarget(node: Node): HTMLElement | null {
  let el: HTMLElement | null =
    node instanceof HTMLElement ? node : node.parentElement;
  while (el && el !== document.body) {
    if (el.matches?.(ERROR_SELECTOR)) {
      return el;
    }
    el = el.parentElement;
  }
  if (node instanceof HTMLElement) {
    const nested = node.querySelector<HTMLElement>(ERROR_SELECTOR);
    if (nested) return nested;
  }
  return null;
}

/**
 * Globally watches for newly displayed error banners across the KinKeep app and smoothly
 * scrolls them into the viewport whenever an error appears off-screen.
 */
export function AutoScrollOnError() {
  useEffect(() => {
    if (typeof window === "undefined" || !document.body) return;

    let armed = false;
    const armTimer = window.setTimeout(() => {
      armed = true;
    }, 450);

    let lastScrolledText = "";
    let lastScrolledAt = 0;

    const scrollIfNeeded = (el: HTMLElement) => {
      if (!armed) return;
      if (el.closest("header, nav, [data-no-autoscroll]")) return;
      if (["BUTTON", "A", "INPUT", "SELECT"].includes(el.tagName)) return;

      const text = (el.textContent || "").trim();
      if (!text) return;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height < 28) return;

      const now = Date.now();
      if (text === lastScrolledText && now - lastScrolledAt < 600) return;

      const isVisible =
        rect.top >= 16 && rect.bottom <= window.innerHeight - 16;

      if (!isVisible) {
        lastScrolledText = text;
        lastScrolledAt = now;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList") {
          for (const added of Array.from(m.addedNodes)) {
            const match = findErrorTarget(added);
            if (match) {
              window.requestAnimationFrame(() => scrollIfNeeded(match));
              return;
            }
          }
        } else if (m.type === "characterData") {
          const match = findErrorTarget(m.target);
          if (match) {
            window.requestAnimationFrame(() => scrollIfNeeded(match));
            return;
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      window.clearTimeout(armTimer);
      observer.disconnect();
    };
  }, []);

  return null;
}
