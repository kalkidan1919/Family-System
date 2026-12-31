"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  ArrowRight,
  GitFork,
  UserPlus,
  Calendar,
  MapPin,
  Mail,
  Phone,
  LogOut,
  XCircle,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { clearPendingAuthNext, savePendingAuthNext } from "@/services/authRedirect";
import { useLanguage } from "@/contexts/LanguageContext";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import { HeritageBackdrop } from "@/components/common/HeritageBackdrop";
import { PreferenceControls } from "@/components/common/PreferenceControls";
import {
  EMPTY_MEMBER_DOC_DRAFT,
  OptionalMemberDocDraft,
  OptionalMemberVerificationField,
  ScannedDocFields,
  submitOptionalMemberVerification,
} from "@/components/verification/OptionalMemberVerificationField";

interface TreePersonPreview {
  id: string;
  full_name: string;
  gender: string;
  generation_level: number;
}

interface InvitationDetail {
  id: string;
  email: string;
  phone_number?: string;
  invitee_name: string;
  kinship_relation?: string;
  kinship_focal_person_id?: string | null;
  kinship_focal_person_name?: string;
  personal_message?: string;
  family_name: string;
  family_slug: string;
  origin_city?: string;
  origin_country?: string;
  role_name: string;
  inviter_name: string;
  status: string;
  expires_at: string;
  has_account: boolean;
  tree_persons_preview?: TreePersonPreview[];
}

interface AuthMeUser {
  id: string;
  email: string;
  full_name?: string;
  phone_number?: string;
}

interface MismatchItem {
  field: string;
  label: string;
  tree_value: string;
  invited_value: string;
}

interface AcceptOutcome {
  family_slug: string;
  family_name: string;
  tree_outcome?: "AUTO_ADDED" | "PENDING_APPROVAL" | "MERGE_SUGGESTED" | "NONE";
  proposal_id?: string;
  person_id?: string;
  person_name?: string;
  merge_proposal_id?: string;
  matched_person_id?: string;
  matched_person_name?: string;
  confidence_score?: number;
  match_reasons?: string[];
  has_mismatches?: boolean;
  mismatches?: MismatchItem[];
}

const RELATION_OPTIONS = [
  { value: "CHILD_OF", label: "Child of (Son / Daughter)" },
  { value: "PARENT_OF", label: "Parent of (Father / Mother)" },
  { value: "SIBLING_OF", label: "Sibling of (Brother / Sister)" },
  { value: "WIFE", label: "Wife of" },
  { value: "HUSBAND", label: "Husband of" },
  { value: "PARTNER_OF", label: "Spouse / Partner of" },
  { value: "UNCLE", label: "Uncle of", needsSide: true },
  { value: "AUNT", label: "Aunt of", needsSide: true },
  { value: "GRANDPARENT", label: "Grandparent of", needsSide: true },
  { value: "GRANDCHILD", label: "Grandchild of" },
  { value: "NEPHEW", label: "Nephew of" },
  { value: "NIECE", label: "Niece of" },
  { value: "COUSIN", label: "Cousin of", needsSide: true },
];

function splitFullName(fullName: string): { first: string; father: string; grandfather: string } {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  return {
    first: parts[0] || "",
    father: parts[1] || "",
    grandfather: parts.slice(2).join(" ") || "",
  };
}

function InvitationAcceptanceContent() {
  const { token } = useParams() as { token: string };
  const router = useRouter();
  const searchParams = useSearchParams();
  const { tr } = useLanguage();

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  const topBar = (
    <header className="relative z-20 shrink-0 border-b border-[#EAE3D6]/90 bg-white/90 px-4 py-2.5 backdrop-blur-md dark:border-[#242429] dark:bg-[#141417]/90 sm:px-6">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            aria-label={tr("Go back")}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#5A5A5A] transition-colors hover:border-[#C18B58] hover:text-[#2B2B2B] dark:border-[#2D2D34] dark:bg-[#1A1A1F] dark:text-[#D4D4DC] dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-brand-ink" />
            <span>{tr("Back")}</span>
          </button>

          <Link href="/" className="flex items-center gap-2">
            <KinKeepLogoMark className="h-7 w-7" />
            <span className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Adera")}
            </span>
          </Link>
        </div>

        <PreferenceControls compact />
      </div>
    </header>
  );

  const urlAction = searchParams.get("action");

  const [invite, setInvite] = useState<InvitationDetail | null>(null);
  const [user, setUser] = useState<AuthMeUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Full relative tree profile form
  const [firstName, setFirstName] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [grandfatherName, setGrandfatherName] = useState("");
  const [amharicName, setAmharicName] = useState("");
  const [nickname, setNickname] = useState("");
  const [maidenName, setMaidenName] = useState("");
  const [aliases, setAliases] = useState("");
  const [gender, setGender] = useState<"MALE" | "FEMALE" | "OTHER" | "UNKNOWN">("UNKNOWN");
  const [birthDate, setBirthDate] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [birthDateApprox, setBirthDateApprox] = useState(false);
  const [birthPlace, setBirthPlace] = useState("");
  const [culturalTitles, setCulturalTitles] = useState("");
  const [biography, setBiography] = useState("");

  // Tree connection
  const [relativeId, setRelativeId] = useState("");
  const [relationKind, setRelationKind] = useState("CHILD_OF");
  const [relationshipType, setRelationshipType] = useState("BIOLOGICAL");
  const [lineageSide, setLineageSide] = useState<"" | "PATERNAL" | "MATERNAL">("");
  const [relationExplanation, setRelationExplanation] = useState("");
  const [verificationDoc, setVerificationDoc] = useState<OptionalMemberDocDraft>(EMPTY_MEMBER_DOC_DRAFT);

  // Outcome states
  const [submitting, setSubmitting] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [declinedDone, setDeclinedDone] = useState(false);
  const [acceptedOutcome, setAcceptedOutcome] = useState<AcceptOutcome | null>(null);
  const [docWarning, setDocWarning] = useState<string | null>(null);
  const step2Ref = useRef<HTMLFormElement | null>(null);
  const hasScrolledToStep2Ref = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [invRes, meRes] = await Promise.all([
      apiRequest<InvitationDetail>(`/api/v1/invitations/${token}`),
      apiRequest<{ user?: AuthMeUser } & Partial<AuthMeUser>>("/api/v1/auth/me"),
    ]);

    if (!invRes.success || !invRes.data) {
      clearPendingAuthNext();
      setErrorMsg(invRes.error?.message || tr("Invitation link is invalid or has expired."));
      setLoading(false);
      return;
    }

    const inv = invRes.data;
    setInvite(inv);

    const parsed = splitFullName(inv.invitee_name || "");
    setFirstName((prev) => prev || parsed.first);
    setFatherName((prev) => prev || parsed.father);
    setGrandfatherName((prev) => prev || parsed.grandfather);

    if (inv.kinship_focal_person_id) {
      setRelativeId(inv.kinship_focal_person_id);
    } else if (inv.tree_persons_preview && inv.tree_persons_preview.length > 0) {
      setRelativeId(inv.tree_persons_preview[0].id);
    }

    const resolvedUser: AuthMeUser | null = meRes.data?.user?.email
      ? meRes.data.user
      : meRes.data?.email
      ? (meRes.data as AuthMeUser)
      : null;

    const acceptReturnPath = `/invitations/${token}?action=accept`;
    if (meRes.success && resolvedUser?.email) {
      setUser(resolvedUser);
      const matchesInviteEmail =
        resolvedUser.email.trim().toLowerCase() === (inv.email || "").trim().toLowerCase();
      if (matchesInviteEmail || inv.status !== "PENDING") {
        clearPendingAuthNext();
      }
      if (!parsed.first && resolvedUser.full_name) {
        const fromUser = splitFullName(resolvedUser.full_name);
        setFirstName(fromUser.first);
        setFatherName(fromUser.father);
        setGrandfatherName(fromUser.grandfather);
      }
    } else {
      setUser(null);
      if (inv.status === "PENDING") {
        savePendingAuthNext(acceptReturnPath, inv.email);
      } else {
        clearPendingAuthNext();
      }
    }

    setLoading(false);
  }, [token, tr]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (
      !loading &&
      urlAction === "accept" &&
      invite?.status === "PENDING" &&
      user &&
      (user.email || "").trim().toLowerCase() === (invite.email || "").trim().toLowerCase() &&
      !hasScrolledToStep2Ref.current
    ) {
      hasScrolledToStep2Ref.current = true;
      window.setTimeout(() => {
        step2Ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    }
  }, [loading, urlAction, invite, user]);

  const ethiopianBirth = useMemo(() => {
    if (!birthDate) return null;
    return gregorianToEthiopian(birthDate);
  }, [birthDate]);

  const needsSide = useMemo(
    () => RELATION_OPTIONS.find((r) => r.value === relationKind)?.needsSide ?? false,
    [relationKind]
  );

  const nextUrl = `/invitations/${token}?action=accept`;
  const registerUrl = invite
    ? `/register?next=${encodeURIComponent(nextUrl)}&email=${encodeURIComponent(invite.email)}&name=${encodeURIComponent(invite.invitee_name || "")}`
    : "/register";
  const loginUrl = invite
    ? `/login?next=${encodeURIComponent(nextUrl)}&email=${encodeURIComponent(invite.email)}`
    : "/login";

  const handleDecline = async () => {
    if (!invite) return;
    setDeclining(true);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/invitations/${token}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    setDeclining(false);
    if (res.success) {
      clearPendingAuthNext();
      setDeclinedDone(true);
    } else {
      setErrorMsg(res.error?.message || tr("Could not decline invitation right now."));
    }
  };

  const handleSwitchAccount = async () => {
    if (invite) {
      savePendingAuthNext(nextUrl, invite.email);
    }
    await apiRequest("/api/v1/auth/logout", { method: "POST", body: JSON.stringify({}) });
    window.location.href = loginUrl;
  };

  const submitAcceptance = async (skipProfile: boolean) => {
    if (!invite) return;
    if (!skipProfile && !firstName.trim()) {
      setErrorMsg(tr("Please enter your First Name to add your profile to the Family Tree."));
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setDocWarning(null);

    const payload: Record<string, any> = skipProfile
      ? {}
      : {
          first_name: firstName.trim(),
          father_name: fatherName.trim(),
          grandfather_name: grandfatherName.trim(),
          amharic_name: amharicName.trim(),
          nickname: nickname.trim(),
          maiden_name: maidenName.trim(),
          aliases: aliases.trim(),
          gender,
          is_living: true,
          birth_date: birthDate || null,
          birth_year: birthYear.trim() ? Number(birthYear.trim()) : null,
          birth_date_is_approximate: birthDateApprox,
          birth_place: birthPlace.trim(),
          cultural_titles: culturalTitles.trim(),
          biography: biography.trim(),
          relationships:
            relativeId && relationKind
              ? [
                  {
                    relative_id: relativeId,
                    relation_kind: relationKind,
                    relationship_type:
                      relationKind === "WIFE" || relationKind === "HUSBAND" || relationKind === "PARTNER_OF"
                        ? "MARRIED"
                        : relationshipType,
                    lineage_side: needsSide ? lineageSide : "",
                    explanation: relationExplanation.trim(),
                  },
                ]
              : [],
        };

    const res = await apiRequest<AcceptOutcome>(`/api/v1/invitations/${token}/accept`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (!res.success || !res.data) {
      setSubmitting(false);
      setErrorMsg(res.error?.message || tr("Failed to accept invitation. Please review your details."));
      return;
    }

    if (verificationDoc.file && res.data.family_slug) {
      const subjectType =
        verificationDoc.documentType === "BIRTH_CERTIFICATE" ||
        verificationDoc.documentType === "MARRIAGE_CERTIFICATE"
          ? "GENEALOGY_RECORD"
          : "USER_IDENTITY";
      const docRes = await submitOptionalMemberVerification({
        familySlug: res.data.family_slug,
        targetPersonId: res.data.person_id || null,
        subjectType,
        doc: verificationDoc,
        extraNote: tr("Submitted while accepting family invitation"),
      });
      if (!docRes.ok) {
        setDocWarning(docRes.error || tr("Membership succeeded, but supporting document upload failed. You can re-upload inside your profile."));
      }
    }

    setAcceptedOutcome(res.data);
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] dark:bg-[#0B0B0D]">
        <HeritageBackdrop />
        {topBar}
        <div className="relative z-10 flex flex-1 overflow-y-auto px-4 py-6">
          <div className="m-auto rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-10 text-center shadow-lg">
            <Loader2 className="w-8 h-8 animate-spin text-brand-ink mx-auto" />
            <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Loading family invitation...")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!invite) {
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] dark:bg-[#0B0B0D]">
        <HeritageBackdrop />
        {topBar}
        <div className="relative z-10 flex flex-1 overflow-y-auto px-4 py-8">
          <div className="m-auto max-w-md w-full rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-8 text-center shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h1 className="mt-4 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Invitation Unavailable")}
          </h1>
          <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {errorMsg || tr("This invitation may have expired, been declined, or already been used.")}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
          >
            {tr("Visit Adera")}
          </Link>
          </div>
        </div>
      </div>
    );
  }

  if (declinedDone || invite.status === "REVOKED") {
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] dark:bg-[#0B0B0D]">
        <HeritageBackdrop />
        {topBar}
        <div className="relative z-10 flex flex-1 overflow-y-auto px-4 py-8">
          <div className="m-auto max-w-md w-full rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-8 text-center shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <XCircle className="w-10 h-10 text-[#736B5E] mx-auto" />
          <h1 className="mt-4 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Invitation Declined")}
          </h1>
          <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("You have declined the invitation to join")} <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{invite.family_name}</strong>.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-5 py-2.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1D22]"
          >
            {tr("Visit Adera")}
          </Link>
          </div>
        </div>
      </div>
    );
  }

  if (invite.status === "ACCEPTED" && !acceptedOutcome) {
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] dark:bg-[#0B0B0D]">
        <HeritageBackdrop />
        {topBar}
        <div className="relative z-10 flex flex-1 overflow-y-auto px-4 py-8">
          <div className="m-auto max-w-md w-full rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-8 text-center shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <h1 className="mt-4 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Already Accepted")}
          </h1>
          <p className="mt-2 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
            {tr("This invitation to")} <strong>{invite.family_name}</strong> {tr("has already been accepted.")}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              href={`/${invite.family_slug}/tree`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              <GitFork className="w-3.5 h-3.5" />
              {tr("Open Family Tree")}
            </Link>
          </div>
          </div>
        </div>
      </div>
    );
  }

  if (acceptedOutcome) {
    const isMergeSuggested = acceptedOutcome.tree_outcome === "MERGE_SUGGESTED";
    return (
      <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] dark:bg-[#0B0B0D]">
        <HeritageBackdrop />
        {topBar}
        <div className="relative z-10 flex flex-1 overflow-y-auto px-4 py-8">
          <div className="m-auto max-w-xl w-full rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-8 shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Welcome to")} {acceptedOutcome.family_name}
          </h1>

          {isMergeSuggested ? (
            <div className="mt-4 rounded-2xl border border-[#C18B58]/40 bg-[#FBF7F0] dark:bg-[#1E1913] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#C18B58]">
                <GitFork className="w-4 h-4" />
                {acceptedOutcome.has_mismatches
                  ? tr("Tree Match Found — Differences Detected for Review")
                  : tr("Potential Match Found on Family Tree")}
              </div>
              <p className="text-xs text-[#4E473D] dark:text-[#D4CFC7] leading-relaxed">
                {tr("Our system found an existing relative on the Family Tree who closely resembles your submitted profile:")}{" "}
                <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{acceptedOutcome.matched_person_name}</strong>{" "}
                ({acceptedOutcome.confidence_score}% {tr("match")}).{" "}
                {acceptedOutcome.has_mismatches
                  ? tr("Both you and the Family Admin/Steward were notified of mismatched details. You can rewrite your info or wait for admin approval before merging into the tree.")
                  : tr("This submission is queued for Family Admin / Steward approval before merging cleanly into the Family Tree.")}
              </p>
              {Array.isArray(acceptedOutcome.mismatches) && acceptedOutcome.mismatches.length > 0 && (
                <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1.5 text-[11px]">
                  <p className="font-semibold text-amber-900 dark:text-amber-300">
                    {tr("Detected Mismatches (Tree Record vs. Your Info):")}
                  </p>
                  {acceptedOutcome.mismatches.map((mm, idx) => (
                    <p key={idx} className="text-amber-900 dark:text-amber-200">
                      <strong>{tr(mm.label)}:</strong> {tr("Tree has")} &ldquo;{mm.tree_value}&rdquo; &rarr;{" "}
                      {tr("You entered")} &ldquo;{mm.invited_value}&rdquo;
                    </p>
                  ))}
                </div>
              )}
            </div>
          ) : acceptedOutcome.tree_outcome === "PENDING_APPROVAL" ? (
            <div className="mt-4 rounded-2xl border border-[#C18B58]/40 bg-[#FBF7F0] dark:bg-[#1E1913] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#C18B58]">
                <GitFork className="w-4 h-4" />
                {tr("Submitted for Admin / Steward Tree Approval")}
              </div>
              <p className="text-xs text-[#4E473D] dark:text-[#D4CFC7] leading-relaxed">
                {tr("Your membership is active! Your profile")} (
                <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{acceptedOutcome.person_name}</strong>){" "}
                {tr("has been checked against the family tree and sent to your Family Admin or Legacy Steward for approval before entering the tree. You can also review or rewrite your submitted details anytime.")}
              </p>
            </div>
          ) : acceptedOutcome.tree_outcome === "AUTO_ADDED" ? (
            <p className="mt-3 text-xs text-[#4E473D] dark:text-[#D4CFC7] leading-relaxed">
              {tr("Your membership is active and your relative profile")} (
              <strong>{acceptedOutcome.person_name}</strong>){" "}
              {tr("has been automatically added and linked on your Family Tree.")}
            </p>
          ) : (
            <p className="mt-3 text-xs text-[#4E473D] dark:text-[#D4CFC7]">
              {tr("Your family membership is now active.")}
            </p>
          )}

          {docWarning && (
            <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {docWarning}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            {(isMergeSuggested || acceptedOutcome.tree_outcome === "PENDING_APPROVAL") && (
              <Link
                href={`/${acceptedOutcome.family_slug}/tree/proposals`}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C18B58] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#A97544]"
              >
                <GitFork className="w-4 h-4" />
                {acceptedOutcome.has_mismatches ? tr("Review & Rewrite Submitted Info") : tr("Track Tree Approval")}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            <Link
              href={`/${acceptedOutcome.family_slug}/tree`}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold ${
                isMergeSuggested || acceptedOutcome.tree_outcome === "PENDING_APPROVAL"
                  ? "border border-[#EAE3D6] dark:border-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1D22]"
                  : "bg-[#C18B58] text-white hover:bg-[#A97544]"
              }`}
            >
              <GitFork className="w-4 h-4" />
              {tr("Explore Family Tree")}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          </div>
        </div>
      </div>
    );
  }

  const emailMismatch =
    Boolean(user) &&
    (user?.email || "").trim().toLowerCase() !== (invite.email || "").trim().toLowerCase();

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#1D150F] dark:bg-[#0B0B0D]">
      <HeritageBackdrop />
      {topBar}
      <div className="relative z-10 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 md:py-10">
        {/* Header Invitation Summary Card */}
        <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-6 md:p-8 shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C18B58]/15 px-3 py-1 text-[12px] font-semibold text-brand-ink">
                <Sparkles className="w-3.5 h-3.5" />
                {tr("Family Workspace Invitation")}
              </span>
              <h1 className="mt-3 font-serif text-2xl md:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {invite.family_name}
              </h1>
              <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Invited by")} <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{invite.inviter_name}</strong>{" "}
                · {tr("Role")}: <strong className="text-brand-ink">{tr(invite.role_name)}</strong>
              </p>
            </div>
            {(invite.origin_city || invite.origin_country) && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-1.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                <MapPin className="w-3.5 h-3.5 text-brand-ink" />
                {[invite.origin_city, invite.origin_country].filter(Boolean).join(", ")}
              </div>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#18181D] p-4 text-xs">
            <div className="flex items-center gap-2 text-[#4E473D] dark:text-[#D4CFC7]">
              <Mail className="w-4 h-4 text-brand-ink shrink-0" />
              <span className="truncate">{invite.email}</span>
            </div>
            {invite.phone_number && (
              <div className="flex items-center gap-2 text-[#4E473D] dark:text-[#D4CFC7]">
                <Phone className="w-4 h-4 text-brand-ink shrink-0" />
                <span>{invite.phone_number}</span>
              </div>
            )}
            {invite.personal_message && (
              <p className="sm:col-span-2 text-xs italic text-[#736B5E] dark:text-[#A1A1AA] border-t border-[#EAE3D6] dark:border-[#242429] pt-2.5 mt-1">
                &ldquo;{invite.personal_message}&rdquo;
              </p>
            )}
          </div>

          {urlAction === "decline" && (
            <div className="mt-5 rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-red-700 dark:text-red-300">
                {tr("You selected Decline Invitation from your email. Confirm below if you do not wish to join.")}
              </p>
              <button
                type="button"
                onClick={handleDecline}
                disabled={declining}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {declining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                {tr("Confirm Decline")}
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Step 1: Authentication Gate */}
        {!user ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-6 md:p-8 shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)] space-y-5">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Step 1: Verify Your Account to Continue")}
              </h2>
              <p className="mt-1.5 text-xs text-[#736B5E] dark:text-[#A1A1AA] leading-relaxed">
                {tr("To protect your family's private heritage, please register or sign in with")}{" "}
                <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{invite.email}</strong>.{" "}
                {tr("Right after verifying your account, you will return here to complete your Family Tree profile.")}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!invite.has_account ? (
                <>
                  <Link
                    href={registerUrl}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-xs font-semibold text-white hover:bg-brand-dark shadow-sm"
                  >
                    <UserPlus className="w-4 h-4" />
                    {tr("Create Account & Accept Invitation")}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href={loginUrl}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-5 py-3 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1D22]"
                  >
                    {tr("Already Have an Account? Sign In")}
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href={loginUrl}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-xs font-semibold text-white hover:bg-brand-dark shadow-sm"
                  >
                    {tr("Sign In to Complete Profile")}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href={registerUrl}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-5 py-3 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1D22]"
                  >
                    {tr("Create New Account")}
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={handleDecline}
                disabled={declining}
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA] hover:text-red-600"
              >
                {tr("Decline Invitation")}
              </button>
            </div>
          </div>
        ) : emailMismatch ? (
          <div className="rounded-3xl border border-amber-300 dark:border-amber-800 bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-6 md:p-8 shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)] space-y-4">
            <h2 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Switch to the Invited Email Address")}
            </h2>
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] leading-relaxed">
              {tr("This invitation was sent to")} <strong>{invite.email}</strong>, {tr("but you are currently signed in as")}{" "}
              <strong>{user.email}</strong>. {tr("Please sign out and sign in with")} <strong>{invite.email}</strong>.
            </p>
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              <LogOut className="w-4 h-4" />
              {tr("Switch Account")}
            </button>
          </div>
        ) : (
          /* Step 2: Full Family Tree Relative Profile Form */
          <form
            ref={step2Ref}
            onSubmit={(e) => {
              e.preventDefault();
              submitAcceptance(false);
            }}
            className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-6 md:p-8 shadow-[0_20px_60px_rgba(36,27,18,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.65)] space-y-6"
          >
            <div className="border-b border-[#EAE3D6] dark:border-[#242429] pb-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-brand-ink">
                <GitFork className="w-4 h-4" />
                {tr("Step 2: Upload Document & Complete Your Family Tree Profile")}
              </div>
              <h2 className="mt-1 font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Tell Us Where You Belong in the Lineage")}
              </h2>
              <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Upload your National ID, Passport, or Birth Certificate first to auto-fill your details, complete any remaining fields below, and submit for Admin / Steward review against the family tree.")}
              </p>
            </div>

            {/* Step 2A: Always-Visible Document Upload + Scanner at Top */}
            <OptionalMemberVerificationField
              value={verificationDoc}
              onChange={setVerificationDoc}
              alwaysExpanded
              enableScan
              onScanExtracted={(ext: ScannedDocFields) => {
                if (ext.first_name) setFirstName(ext.first_name);
                if (ext.father_name) setFatherName(ext.father_name);
                if (ext.grandfather_name) setGrandfatherName(ext.grandfather_name);
                if (ext.amharic_name) setAmharicName(ext.amharic_name);
                if (ext.gender === "MALE" || ext.gender === "FEMALE") setGender(ext.gender);
                if (ext.birth_date) setBirthDate(ext.birth_date);
                if (ext.birth_year) setBirthYear(String(ext.birth_year));
                if (ext.birth_place) setBirthPlace(ext.birth_place);
                if (ext.document_number_last4 || ext.detected_document_type) {
                  setVerificationDoc((prev) => ({
                    ...prev,
                    documentType: ext.detected_document_type || prev.documentType,
                    documentNumberLast4: ext.document_number_last4 || prev.documentNumberLast4,
                  }));
                }
              }}
            />

            {/* Ethiopian 3-Part Name + Amharic */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("First Name *")}
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder={tr("e.g. Dawit")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Father's Name")}
                </label>
                <input
                  type="text"
                  value={fatherName}
                  onChange={(e) => setFatherName(e.target.value)}
                  placeholder={tr("e.g. Kebede")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Grandfather's Name")}
                </label>
                <input
                  type="text"
                  value={grandfatherName}
                  onChange={(e) => setGrandfatherName(e.target.value)}
                  placeholder={tr("e.g. Tessema")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Amharic Name (በአማርኛ)")}
                </label>
                <input
                  type="text"
                  value={amharicName}
                  onChange={(e) => setAmharicName(e.target.value)}
                  placeholder="ለምሳሌ፡ ዳዊት ከበደ ተሰማ"
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Gender")}
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as any)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                >
                  <option value="UNKNOWN">{tr("Prefer not to say / Unknown")}</option>
                  <option value="MALE">{tr("Male")}</option>
                  <option value="FEMALE">{tr("Female")}</option>
                  <option value="OTHER">{tr("Other")}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Nickname")}
                </label>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={tr("Optional")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Maiden / Family Name")}
                </label>
                <input
                  type="text"
                  value={maidenName}
                  onChange={(e) => setMaidenName(e.target.value)}
                  placeholder={tr("Optional")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Cultural Title / Aliases")}
                </label>
                <input
                  type="text"
                  value={culturalTitles || aliases}
                  onChange={(e) => {
                    setCulturalTitles(e.target.value);
                    setAliases(e.target.value);
                  }}
                  placeholder={tr("e.g. Dr., Ato, W/ro")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
            </div>

            {/* Birth Date + Ethiopian Calendar + Birth Place */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Birth Date (Gregorian)")}
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
                {ethiopianBirth && (
                  <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-brand-ink">
                    <Calendar className="w-3 h-3" />
                    {ethiopianBirth.formattedAmharic} ({ethiopianBirth.formattedEnglish})
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Birth Year (if exact date unknown)")}
                </label>
                <input
                  type="number"
                  min={1850}
                  max={2026}
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  placeholder="1992"
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
                <label className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                  <input
                    type="checkbox"
                    checked={birthDateApprox}
                    onChange={(e) => setBirthDateApprox(e.target.checked)}
                    className="rounded border-[#D5C9B8]"
                  />
                  {tr("Approximate year")}
                </label>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Birth Place")}
                </label>
                <input
                  type="text"
                  value={birthPlace}
                  onChange={(e) => setBirthPlace(e.target.value)}
                  placeholder={tr("e.g. Addis Ababa, Ethiopia")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
                />
              </div>
            </div>

            {/* Family Tree Relationship Connection */}
            {invite.tree_persons_preview && invite.tree_persons_preview.length > 0 && (
              <div className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 space-y-3">
                <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("How are you related to someone already in")} {invite.family_name}?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#736B5E] dark:text-[#A1A1AA] mb-1">
                      {tr("I am the...")}
                    </label>
                    <select
                      value={relationKind}
                      onChange={(e) => setRelationKind(e.target.value)}
                      className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      {RELATION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {tr(opt.label)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#736B5E] dark:text-[#A1A1AA] mb-1">
                      {tr("Of Relative")}
                    </label>
                    <select
                      value={relativeId}
                      onChange={(e) => setRelativeId(e.target.value)}
                      className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      <option value="">{tr("Do not link right now")}</option>
                      {invite.tree_persons_preview.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {relativeId && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {needsSide && (
                      <div>
                        <label className="block text-[12px] font-medium text-[#736B5E] dark:text-[#A1A1AA] mb-1">
                          {tr("Family Side")}
                        </label>
                        <select
                          value={lineageSide}
                          onChange={(e) => setLineageSide(e.target.value as any)}
                          className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                        >
                          <option value="">{tr("Either / Unspecified")}</option>
                          <option value="PATERNAL">{tr("Paternal (Father's side)")}</option>
                          <option value="MATERNAL">{tr("Maternal (Mother's side)")}</option>
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-[12px] font-medium text-[#736B5E] dark:text-[#A1A1AA] mb-1">
                        {tr("Relationship Basis")}
                      </label>
                      <select
                        value={relationshipType}
                        onChange={(e) => setRelationshipType(e.target.value)}
                        className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                      >
                        <option value="BIOLOGICAL">{tr("Biological")}</option>
                        <option value="ADOPTED">{tr("Adopted")}</option>
                        <option value="STEP">{tr("Step")}</option>
                        <option value="FOSTER">{tr("Foster")}</option>
                      </select>
                    </div>
                  </div>
                )}

                {relativeId && (
                  <input
                    type="text"
                    value={relationExplanation}
                    onChange={(e) => setRelationExplanation(e.target.value)}
                    placeholder={tr("Optional lineage note (e.g. youngest daughter from Addis branch)")}
                    className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Short Biography / Note")}
              </label>
              <textarea
                rows={3}
                value={biography}
                onChange={(e) => setBiography(e.target.value)}
                placeholder={tr("Share a brief bio, hometown memories, or career milestone for your family archive...")}
                className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAE3D6] dark:border-[#242429]">
              <button
                type="button"
                onClick={handleDecline}
                disabled={declining || submitting}
                className="rounded-xl px-4 py-2.5 text-xs font-medium text-[#736B5E] dark:text-[#A1A1AA] hover:text-red-600"
              >
                {tr("Decline Invitation")}
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => submitAcceptance(true)}
                  disabled={submitting}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2.5 text-xs font-semibold text-[#736B5E] dark:text-[#D4CFC7] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1D22] disabled:opacity-50"
                >
                  {tr("Skip Profile & Join Workspace")}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark shadow-sm disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {tr("Submit Profile & Join Family")}
                </button>
              </div>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}

export default function InvitationAcceptancePage() {
  return (
    <Suspense
      fallback={
        <div className="relative min-h-screen overflow-hidden flex items-center justify-center bg-[#1D150F] dark:bg-[#0B0B0D]">
          <HeritageBackdrop />
          <div className="relative z-10 rounded-2xl bg-white/90 dark:bg-[#141417]/90 p-6 backdrop-blur-md shadow-lg">
            <Loader2 className="w-8 h-8 animate-spin text-brand-ink" />
          </div>
        </div>
      }
    >
      <InvitationAcceptanceContent />
    </Suspense>
  );
}
