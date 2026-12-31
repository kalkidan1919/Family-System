"use client";

import React from "react";
import { Check } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface PasswordRequirementsProps {
  password: string;
}

export function PasswordRequirements({ password }: PasswordRequirementsProps) {
  const { tr } = useLanguage();

  const hasMinRequired = password.length >= 8;
  const hasRecommendedLen = password.length >= 12;
  const hasNotAllNumeric = password.length > 0 && !/^\d+$/.test(password);
  const hasUpperLower = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  const score = [
    hasMinRequired,
    hasNotAllNumeric,
    hasUpperLower,
    hasNumber && hasSymbol,
  ].filter(Boolean).length;

  const strengthLabel =
    password.length === 0
      ? tr("Enter password")
      : !hasMinRequired || !hasNotAllNumeric
      ? tr("Weak")
      : score <= 2
      ? tr("Fair")
      : score === 3 || !hasRecommendedLen
      ? tr("Good")
      : tr("Strong");

  const strengthColor =
    password.length === 0
      ? "bg-[#EAE3D6] dark:bg-[#2D2D34]"
      : !hasMinRequired || !hasNotAllNumeric
      ? "bg-red-500"
      : score <= 2
      ? "bg-amber-500"
      : score === 3 || !hasRecommendedLen
      ? "bg-blue-500"
      : "bg-emerald-600";

  const barWidth =
    password.length === 0
      ? "0%"
      : `${Math.max(20, Math.round((score / 4) * 100))}%`;

  const rules = [
    {
      label: tr("At least 8 characters (12+ recommended)"),
      met: hasMinRequired,
    },
    {
      label: tr("Not all numbers (include letters)"),
      met: hasNotAllNumeric,
    },
    {
      label: tr("Uppercase & lowercase letters"),
      met: hasUpperLower,
    },
    {
      label: tr("At least one number & symbol"),
      met: hasNumber && hasSymbol,
    },
  ];

  return (
    <div className="mt-2.5 p-3 bg-[#F6F1E9]/80 dark:bg-[#1A1A1F] rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] space-y-2 text-left">
      <div className="flex items-center justify-between text-[12px]">
        <span className="font-semibold text-[#5A5A5A] dark:text-[#A1A1AA]">
          {tr("Password Specification")}
        </span>
        <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
          {strengthLabel}
        </span>
      </div>

      <div className="w-full h-1.5 bg-[#EAE3D6] dark:bg-[#2D2D34] rounded-full overflow-hidden">
        <div
          className={`h-full ${strengthColor} transition-all duration-300`}
          style={{ width: barWidth }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5 text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA]">
        {rules.map((r) => (
          <div key={r.label} className="flex items-center gap-1.5">
            {r.met ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <span className="w-1.5 h-1.5 rounded-full bg-[#9A9A9A] mx-1 shrink-0" />
            )}
            <span className={r.met ? "text-[#2B2B2B] dark:text-[#E4E4E7]" : ""}>
              {r.label}
            </span>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-[#6B6B6B] dark:text-[#8E8E98]">
        {tr("Avoid common passwords or repeating your name/email.")}
      </p>
    </div>
  );
}
