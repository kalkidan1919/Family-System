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
      <svg viewBox="0 0 40 40" className="w-[62%] h-[62%]" fill="none">
        <path
          d="M11 8V32M11 21L26 9M17 16.5L28.5 32"
          stroke="currentColor"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="30" cy="9.5" r="2.7" fill="#FAF5EE" />
      </svg>
    </span>
  );
}
