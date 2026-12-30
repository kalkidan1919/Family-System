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
      ? "bg-[#2B2B2B] dark:bg-brand"
      : "bg-gradient-to-br from-[#A56C38] to-[#6E4220]";
  return (
    <span
      className={`${className} ${fill} inline-flex items-center justify-center rounded-[26%] shadow-sm transition-transform duration-300 group-hover:scale-105`}
      aria-hidden="true"
    >
      {/* Two leaves like open hands, holding what was entrusted to them */}
      <svg viewBox="0 0 40 40" className="w-[84%] h-[84%]" fill="none">
        <path d="M19 34.5C9.5 32.5 5.2 24.5 6.6 13.2C14.8 15.6 19.4 23 19 34.5Z" fill="#FFF8EE" />
        <path d="M21 34.5C30.5 32.5 34.8 24.5 33.4 13.2C25.2 15.6 20.6 23 21 34.5Z" fill="#FFF8EE" />
        <circle cx="20" cy="10" r="4.6" fill="#F3C98B" />
      </svg>
    </span>
  );
}
