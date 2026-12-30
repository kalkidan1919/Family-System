"use client";

import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface ConfirmOptions {
  message: string;
  title?: string;
  confirmLabel?: string;
  /** Styles the dialog for actions that remove or lock something. */
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const { tr } = useLanguage();
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((answer: boolean) => void) | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();

  const confirm = useCallback<ConfirmFn>((input) => {
    resolver.current?.(false);
    setOptions(typeof input === "string" ? { message: input } : input);
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const answer = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  }, []);

  useEffect(() => {
    if (!options) return;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        answer(false);
      } else if (event.key === "Tab") {
        const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>("button");
        if (!buttons?.length) return;
        event.preventDefault();
        const list = Array.from(buttons);
        const at = list.indexOf(document.activeElement as HTMLButtonElement);
        list[(at + (event.shiftKey ? -1 : 1) + list.length) % list.length].focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previous?.focus?.();
    };
  }, [options, answer]);

  const Icon = options?.danger ? AlertTriangle : HelpCircle;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <div
          className="fixed inset-0 z-[200] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) answer(false);
          }}
        >
          <div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={messageId}
            className="animate-kk-pop w-full max-w-md rounded-3xl border border-[#EAE3D6] bg-white p-6 shadow-2xl dark:border-[#2D2D34] dark:bg-[#141417]"
          >
            <div className="flex items-start gap-4">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                  options.danger
                    ? "bg-red-50 text-red-700 dark:text-red-300"
                    : "bg-[#FAF5EE] text-brand-ink dark:bg-[#241E17]"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 pt-0.5">
                <h2 id={titleId} className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {options.title || tr("Are you sure?")}
                </h2>
                <p id={messageId} className="mt-1.5 break-words text-sm leading-relaxed text-[#5A5A5A] dark:text-[#D4D4DC]">
                  {options.message}
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                ref={cancelRef}
                type="button"
                onClick={() => answer(false)}
                className="rounded-xl border border-[#D5C9B8] px-5 py-2.5 text-sm font-semibold text-[#2B2B2B] transition hover:bg-[#FAF5EE] dark:border-[#34343C] dark:text-[#FAFAFA] dark:hover:bg-[#1C1C22]"
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                onClick={() => answer(true)}
                className={`rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition ${
                  options.danger ? "bg-[#9A3B3B] hover:bg-[#833030]" : "bg-[#A56F3D] hover:bg-[#8E5C36]"
                }`}
              >
                {options.confirmLabel || tr("Yes, continue")}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
