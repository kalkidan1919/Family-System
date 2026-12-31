"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, UserPlus, Mail, Copy, Check, Shield, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { WorkspacePermissionGuard } from "@/components/auth/WorkspacePermissionGuard";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  EMPTY_MEMBER_DOC_DRAFT,
  OptionalMemberDocDraft,
  OptionalMemberVerificationField,
  submitOptionalMemberVerification,
} from "@/components/verification/OptionalMemberVerificationField";

export default function InviteMemberPage() {
  const params = useParams();
  const router = useRouter();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const access = useWorkspaceAccess();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [kinship, setKinship] = useState("Cousin");
  const [focalPersonId, setFocalPersonId] = useState<string>("");
  const [treePersons, setTreePersons] = useState<{ id: string; full_name: string }[]>([]);
  const [showRoleComparison, setShowRoleComparison] = useState(false);
  const [role, setRole] = useState("FAMILY_EDITOR");
  const [message, setMessage] = useState(
    "Come help us keep our family’s stories, photos, and traditions together on Adera."
  );
  const [nominateAsSteward, setNominateAsSteward] = useState(false);
  const [verificationDoc, setVerificationDoc] = useState<OptionalMemberDocDraft>(EMPTY_MEMBER_DOC_DRAFT);

  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [smsCopied, setSmsCopied] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [generatedInviteLink, setGeneratedInviteLink] = useState("");
  const [smsPreviewText, setSmsPreviewText] = useState("");
  const [smsDispatched, setSmsDispatched] = useState(false);
  const [smsChannel, setSmsChannel] = useState("");
  const [smsError, setSmsError] = useState("");

  const inviteLink = generatedInviteLink;

  const handleCopyLink = () => {
    if (inviteLink) {
      navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  useEffect(() => {
    if (!slug) return;
    let active = true;
    apiRequest<any[]>(`/api/v1/families/by-slug/${slug}/persons/`).then((res) => {
      if (!active) return;
      if (res.success && Array.isArray(res.data)) {
        setTreePersons(res.data.map((p: any) => ({ id: p.id, full_name: p.full_name })));
      }
    });
    return () => {
      active = false;
    };
  }, [slug]);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setLoading(true);
    setErrorMessage("");

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/invitations`, {
      method: "POST",
      body: JSON.stringify({
        email,
        phone_number: phoneNumber.trim(),
        role,
        full_name: fullName,
        kinship,
        kinship_focal_person_id: focalPersonId || null,
        personal_message: message,
        nominate_as_steward: nominateAsSteward,
      }),
    });

    setLoading(false);

    if (res.success && res.data) {
      if (verificationDoc.file) {
        const docRes = await submitOptionalMemberVerification({
          familySlug: slug,
          targetPersonId: focalPersonId || null,
          subjectType: "GENEALOGY_RECORD",
          doc: verificationDoc,
          extraNote: `Invited member: ${fullName.trim() || email.trim()} (${email.trim()}) — ${kinship}`,
        });
        if (!docRes.ok) {
          setErrorMessage(tr(docRes.error || "Invitation sent, but optional supporting document upload failed."));
        }
      }
      if (res.data.invitation_token && typeof window !== "undefined") {
        setGeneratedInviteLink(`${window.location.origin}/invitations/${res.data.invitation_token}`);
      }
      if (res.data.sms_status?.sms_text) {
        setSmsPreviewText(res.data.sms_status.sms_text);
        setSmsDispatched(Boolean(res.data.sms_status.sent));
        setSmsChannel(res.data.sms_status.channel || "");
        setSmsError(res.data.sms_status.error || "");
      }
      setSentSuccess(true);
    } else {
      const details = res.error?.details;
      let detailMessage: string | null = null;
      if (details && typeof details === "object") {
        const firstVal = Object.values(details)[0];
        if (Array.isArray(firstVal) && firstVal.length > 0) {
          detailMessage = String(firstVal[0]);
        } else if (typeof firstVal === "string") {
          detailMessage = firstVal;
        }
      }
      setErrorMessage(tr(detailMessage || res.error?.message || "Failed to dispatch invitation."));
    }
  };

  return (
    <WorkspacePermissionGuard familySlug={slug} required="members.manage">
    <div className="max-w-2xl mx-auto space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-4 border-b border-[#EAE3D6] dark:border-[#242429]">
        <Link
          href={`/${slug}/members`}
          className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Members")}
        </Link>
      </div>

      {sentSuccess ? (
        <div className="bg-white dark:bg-[#141417] rounded-2xl p-8 border border-[#EAE3D6] dark:border-[#242429] shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
            <Check className="w-6 h-6" />
          </div>
          <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Invitation Dispatched")}
          </h2>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] max-w-sm mx-auto">
            {tr("We’ve created an invitation for")} <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{email}</span> ({tr(role)}).
          </p>

          {inviteLink && (
            <div className="max-w-md mx-auto p-3 bg-[#F6F1E9] dark:bg-[#0B0B0D] rounded-lg border border-[#EAE3D6] dark:border-[#242429] flex items-center justify-between space-x-2 text-left">
              <span className="text-[12px] font-mono text-[#5A5A5A] dark:text-[#A1A1AA] truncate">{inviteLink}</span>
              <button
                onClick={handleCopyLink}
                className="shrink-0 px-2.5 py-1 rounded bg-brand text-white text-[12px] font-medium flex items-center space-x-1"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr("Copied") : tr("Copy")}</span>
              </button>
            </div>
          )}

          {smsPreviewText && (
            <div className="max-w-md mx-auto p-3.5 bg-[#FAF5EE] dark:bg-[#231D17] rounded-xl border border-[#EAE3D6] dark:border-[#3A2F22] text-left space-y-2">
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${smsDispatched ? "text-emerald-600 dark:text-emerald-400" : "text-brand-ink"}`}>
                  {smsDispatched
                    ? tr("SMS Notice Sent Automatically")
                    : tr("SMS Notice Text (Not Sent Automatically)")}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(smsPreviewText);
                    setSmsCopied(true);
                    setTimeout(() => setSmsCopied(false), 2000);
                  }}
                  className="text-[12px] font-semibold text-brand-ink hover:underline"
                >
                  {smsCopied ? tr("Copied!") : tr("Copy SMS")}
                </button>
              </div>
              <p className="text-[12px] text-[#4D4740] dark:text-[#D4D4DC] leading-relaxed">{smsPreviewText}</p>
              {!smsDispatched && phoneNumber.trim() && (
                <p className="text-[12px] rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-2.5 py-1.5 text-amber-800 dark:text-amber-300">
                  {smsChannel === "smsethiopia" && smsError
                    ? `${tr("SMSEthiopia could not deliver SMS:")} ${smsError}. ${tr("On free SMSEthiopia accounts, add the recipient phone number under Campaign -> Whitelist.")}`
                    : tr("Automatic SMS is waiting for SMSETHIOPIA_API_KEY on Render (or redeploying). You can also send it directly using your phone SMS app below.")}
                </p>
              )}
              {phoneNumber.trim() && (
                <a
                  href={`sms:${encodeURIComponent(phoneNumber.trim())}?body=${encodeURIComponent(smsPreviewText)}`}
                  className="inline-block text-[12px] font-semibold text-brand-ink hover:underline"
                >
                  {tr("Send via Phone SMS App")} &rarr;
                </a>
              )}
            </div>
          )}

          <div className="pt-4 flex justify-center space-x-3">
            <button
              onClick={() => {
                setSentSuccess(false);
                setEmail("");
                setFullName("");
                setPhoneNumber("");
                setSmsPreviewText("");
                setSmsDispatched(false);
                setSmsChannel("");
                setSmsError("");
                setGeneratedInviteLink("");
              }}
              className="px-4 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
            >
              {tr("Invite Another Relative")}
            </button>
            <Link
              href={`/${slug}/members`}
              className="px-5 py-2 rounded-md bg-brand text-white text-xs font-semibold"
            >
              {tr("Back to Members List")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#141417] rounded-2xl p-8 sm:p-10 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_4px_24px_rgba(0,0,0,0.04)] space-y-6">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-[#6B6B6B] dark:text-[#A1A1AA] font-semibold">
              {tr("INVITE RELATIVE")}
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-1">
              {tr("Add a Family Member")}
            </h1>
            <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
              {tr("They will receive a secure invitation link to join your family space.")}
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSendInvite} className="space-y-5">
            {/* Full Name, Email & Phone Number */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Full Name")} *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={tr("e.g. Hana Mekonnen")}
                  className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Email Address")} *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={tr("hana@example.com")}
                  className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Phone Number")} *
                </label>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+251 911 234 567"
                  className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                />
              </div>
            </div>

            {/* Kinship Relation with Explicit Reference Person */}
            <div className="space-y-3 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3.5">
              <div>
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Relationship of Invited Person")}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={kinship}
                    onChange={(e) => setKinship(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="Grandparent">{tr("Grandparent of")}</option>
                    <option value="Parent">{tr("Parent of")}</option>
                    <option value="Sibling">{tr("Sibling of")}</option>
                    <option value="Child">{tr("Child of")}</option>
                    <option value="Aunt">{tr("Aunt of")}</option>
                    <option value="Uncle">{tr("Uncle of")}</option>
                    <option value="Cousin">{tr("Cousin of")}</option>
                    <option value="Spouse">{tr("Spouse / Partner of")}</option>
                    <option value="In-Law">{tr("In-Law of")}</option>
                  </select>
                  <select
                    value={focalPersonId}
                    onChange={(e) => setFocalPersonId(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="">{tr("Myself (Inviter)")}</option>
                    {treePersons.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="mt-1.5 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Clarifies how this person connects to the selected relative in the family tree (never guesses from names).")}
                </p>
              </div>
            </div>

            {/* Workspace Role Selection Cards */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Workspace Role & Permissions")}
                </label>
                <button
                  type="button"
                  onClick={() => setShowRoleComparison((v) => !v)}
                  className="text-[12px] font-semibold text-brand-ink hover:underline"
                >
                  {showRoleComparison ? tr("Hide role details") : tr("Compare role permissions")}
                </button>
              </div>
              {showRoleComparison && (
                <div className="mb-3 rounded-lg border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] space-y-1">
                  <p><strong>{tr("Admin:")}</strong> {tr("Invites members, moderates uploads, approves tree proposals/merges, manages events, private chat groups & settings.")}</p>
                  <p><strong>{tr("Editor:")}</strong> {tr("Adds/edits people & relationships, publishes stories, uploads memories, creates events, and chats in Family Groups.")}</p>
                  <p><strong>{tr("Viewer / Member:")}</strong> {tr("Read-only access to tree/heritage/memories, plus participates and creates groups in Family Group Chat.")}</p>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label
                  onClick={() => setRole("FAMILY_ADMIN")}
                  className={`p-3 rounded-lg border cursor-pointer transition-all ${
                    role === "FAMILY_ADMIN"
                      ? "border-[#C18B58] bg-[#F6F1E9]/60 shadow-xs"
                      : "border-[#D5C9B8] dark:border-[#34343C] hover:bg-[#F6F1E9]/30"
                  }`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Admin")}</span>
                    <input
                      type="radio"
                      name="role"
                      checked={role === "FAMILY_ADMIN"}
                      onChange={() => setRole("FAMILY_ADMIN")}
                      className="text-brand-ink"
                    />
                  </div>
                  <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
                    {tr("Invites members, approves tree edits, manages private groups, and updates settings.")}
                  </p>
                </label>

                <label
                  onClick={() => setRole("FAMILY_EDITOR")}
                  className={`p-3 rounded-lg border cursor-pointer transition-all ${
                    role === "FAMILY_EDITOR"
                      ? "border-[#C18B58] bg-[#F6F1E9]/60 shadow-xs"
                      : "border-[#D5C9B8] dark:border-[#34343C] hover:bg-[#F6F1E9]/30"
                  }`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Editor")}</span>
                    <input
                      type="radio"
                      name="role"
                      checked={role === "FAMILY_EDITOR"}
                      onChange={() => setRole("FAMILY_EDITOR")}
                      className="text-brand-ink"
                    />
                  </div>
                  <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
                    {tr("Adds/edits persons, writes stories, creates events, uploads photos, and chats.")}
                  </p>
                </label>

                <label
                  onClick={() => setRole("FAMILY_VIEWER")}
                  className={`p-3 rounded-lg border cursor-pointer transition-all ${
                    role === "FAMILY_VIEWER"
                      ? "border-[#C18B58] bg-[#F6F1E9]/60 shadow-xs"
                      : "border-[#D5C9B8] dark:border-[#34343C] hover:bg-[#F6F1E9]/30"
                  }`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Member / Viewer")}</span>
                    <input
                      type="radio"
                      name="role"
                      checked={role === "FAMILY_VIEWER"}
                      onChange={() => setRole("FAMILY_VIEWER")}
                      className="text-brand-ink"
                    />
                  </div>
                  <p className="text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] font-light">
                    {tr("Views tree, heritage, and memories, and participates in Family Group Chat.")}
                  </p>
                </label>
              </div>
            </div>

            {/* Personal Message */}
            <div>
              <label className="block text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                {tr("Personal Note in Invitation Email")}
              </label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
              />
            </div>

            {/* Option B: Nominate During Member Invitation (Stewards/Founder Only) */}
            {!access.loading && access.isSteward && (
              <label className="flex items-start space-x-3 p-4 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF5EE]/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={nominateAsSteward}
                  onChange={(e) => setNominateAsSteward(e.target.checked)}
                  className="mt-0.5 rounded border-[#D5C9B8] dark:border-[#34343C] text-brand-ink focus:ring-[#C18B58]"
                />
                <div>
                  <span className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Nominate this person as the future Family Steward.")}
                  </span>
                  <span className="block text-[12px] text-[#5A5A5A] dark:text-[#A1A1AA] mt-0.5 font-light">
                    {tr("Creates a pending successor nomination linked to this invitation. They must accept the invitation first and then explicitly accept or decline stewardship.")}
                  </span>
                </div>
              </label>
            )}

            {/* Optional Supporting Verification Document When Adding Member */}
            <OptionalMemberVerificationField value={verificationDoc} onChange={setVerificationDoc} />

            {/* Quick Shareable Link Box */}
            <div className="p-3.5 bg-[#F6F1E9]/60 rounded-lg border border-[#EAE3D6] dark:border-[#242429] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] uppercase font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {tr("Or share invite link directly")}
                </p>
                <p className="text-xs font-mono text-[#2B2B2B] dark:text-[#FAFAFA] break-words">
                  {inviteLink || tr("Generated securely once you send the invitation email.")}
                </p>
              </div>
              {inviteLink && (
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 rounded bg-white dark:bg-[#141417] border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] flex items-center space-x-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? tr("Copied!") : tr("Copy")}</span>
                </button>
              )}
            </div>

            {/* Submit Actions */}
            <div className="pt-2 flex items-center justify-between">
              <Link
                href={`/${slug}/members`}
                className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
              >
                {tr("Cancel")}
              </Link>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2.5 rounded-md bg-brand hover:bg-brand-dark text-white text-xs font-semibold shadow-sm transition-colors flex items-center space-x-2"
              >
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{tr("Send Invitation Email")}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
    </WorkspacePermissionGuard>
  );
}
