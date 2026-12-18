"use client";

import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { TERMS_DOCUMENT } from "@/lib/legalDocuments";

export default function TermsOfServicePage() {
  return <LegalDocumentView document={TERMS_DOCUMENT} />;
}
