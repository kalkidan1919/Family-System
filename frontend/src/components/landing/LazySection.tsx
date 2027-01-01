"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

interface LazySectionProps {
  id?: string;
  minHeight?: number;
  className?: string;
  children: ReactNode;
}

/**
 * Defers hydrating heavy below-the-fold sections until they approach the viewport,
 * keeping mobile TBT and main-thread layout work low while preserving anchor links.
 */
export function LazySection({ id, minHeight = 420, className = "", children }: LazySectionProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    if (typeof window !== "undefined" && window.location.hash) {
      setMounted(true);
      return;
    }
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin: "150px 0px" }
    );
    observer.observe(el);

    const onHashOrAnchor = () => {
      if (window.location.hash) {
        setMounted(true);
        observer.disconnect();
      }
    };
    window.addEventListener("hashchange", onHashOrAnchor);

    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", onHashOrAnchor);
    };
  }, [mounted]);

  if (mounted) {
    return <div className={`kk-defer-section ${className}`}>{children}</div>;
  }

  return (
    <div
      ref={hostRef}
      id={id}
      style={{ minHeight }}
      className={`kk-defer-section scroll-mt-16 ${className}`}
      aria-busy="true"
    />
  );
}
