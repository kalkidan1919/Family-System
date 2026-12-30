"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CloudOff } from "lucide-react";
import { StatusPage, statusPrimary, statusSecondary } from "@/components/common/StatusPage";
import { useLanguage } from "@/contexts/LanguageContext";

export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { tr } = useLanguage();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage
      icon={CloudOff}
      title="This page did not open"
      message="Nothing you saved is lost. Try again, and contact support if it keeps happening."
      inline
    >
      <button type="button" onClick={reset} className={statusPrimary}>{tr("Try again")}</button>
      <Link href="/support" className={statusSecondary}>{tr("Contact support")}</Link>
    </StatusPage>
  );
}
