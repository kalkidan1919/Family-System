import React from "react";

export function KinKeepLogoMark({
  className = "w-9 h-9",
  variant = "gold",
}: {
  className?: string;
  variant?: "gold" | "dark";
}) {
  const fill =
    variant === "dark"
      ? "bg-[#2B2B2B] dark:bg-[#C18B58]"
      : "bg-gradient-to-br from-[#D49E6A] via-[#C18B58] to-[#8F5B2D]";
  return (
    <span
      className={`${className} ${fill} inline-flex items-center justify-center rounded-xl text-white shadow-sm ring-1 ring-white/25 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3`}
      aria-hidden="true"
    >
      {/* Interconnected multi-generational lineage tree & orbital kinship symbol */}
      <svg viewBox="0 0 40 40" className="w-[68%] h-[68%]" fill="none">
        {/* Orbital unity ring */}
        <circle
          cx="20"
          cy="19"
          r="13.5"
          stroke="currentColor"
          strokeOpacity="0.35"
          strokeWidth="1.4"
          strokeDasharray="3 2.5"
        />
        {/* Rooted trunk & generational branches */}
        <path
          d="M20 32V17.5M20 24.5C15.5 24 12.5 20.5 11.5 16M20 22.5C24.5 22 27.5 19 28.5 14.5M14 32H26"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Crown generational stars / nodes */}
        <circle cx="20" cy="11.5" r="3" fill="#FAF5EE" />
        <circle cx="11.2" cy="15.5" r="2.3" fill="#FAF5EE" fillOpacity="0.92" />
        <circle cx="28.8" cy="14" r="2.3" fill="#FAF5EE" fillOpacity="0.92" />
        <circle cx="15.5" cy="18.2" r="1.4" fill="currentColor" />
        <circle cx="24.5" cy="17.5" r="1.4" fill="currentColor" />
      </svg>
    </span>
  );
}
