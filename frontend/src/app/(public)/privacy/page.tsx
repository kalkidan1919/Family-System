"use client";

import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { PRIVACY_DOCUMENT } from "@/lib/legalDocuments";

export default function PrivacyPolicyPage() {
  return <LegalDocumentView document={PRIVACY_DOCUMENT} />;
}
