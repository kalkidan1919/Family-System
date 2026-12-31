"use client";

import Link from "next/link";
import { Compass } from "lucide-react";
import { StatusPage, statusPrimary, statusSecondary } from "@/components/common/StatusPage";
import { useLanguage } from "@/contexts/LanguageContext";

export default function NotFound() {
  const { tr } = useLanguage();
  return (
    <StatusPage
      icon={Compass}
      title="We could not find that page"
      message="The link may be old, or the page may have been moved or removed."
    >
      <Link href="/families" className={statusPrimary}>{tr("My family spaces")}</Link>
      <Link href="/" className={statusSecondary}>{tr("Go to home page")}</Link>
    </StatusPage>
  );
}
