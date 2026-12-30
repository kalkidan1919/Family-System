"use client";

import { KinKeepLogoMark } from "@/components/common/KinKeepLogoMark";
import Link from "next/link";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Search,
  Send,
  ShieldCheck,
  AlertCircle,
  CheckCircle,
  Loader2,
  MapPin,
  Users,
  Clock,
  KeyRound,
  Eye,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";

interface DiscoverableFamily {
  id: string;
  name: string;
  slug: string;
  description?: string;
  foundation_year?: string;
  privacy?: string;
  origin_city: string;
  origin_country: string;
  cover_image_url: string;
  member_count: number;
  already_member: boolean;
  has_pending_request: boolean;
  cooldown_until?: string | null;
}

interface MyJoinRequestItem {
  id: string;
  family_name: string;
  family_slug: string;
  kinship_note: string;
  status: string;
  created_at: string;
}

export default function JoinFamilyPage() {
  const router = useRouter();
  const { tr } = useLanguage();

  const [inviteInput, setInviteInput] = useState("");
  const [joiningToken, setJoiningToken] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(true);
  const [discoverResults, setDiscoverResults] = useState<DiscoverableFamily[]>([]);
  const [myRequests, setMyRequests] = useState<MyJoinRequestItem[]>([]);

  const [requestTarget, setRequestTarget] = useState<DiscoverableFamily | null>(null);
  const [previewTarget, setPreviewTarget] = useState<DiscoverableFamily | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [kinshipNote, setKinshipNote] = useState("");
  const [requestMessage, setRequestMessage] = useState("");
  const [submittingReq, setSubmittingReq] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const extractToken = (raw: string): string => {
    const cleaned = raw.trim();
    if (!cleaned) return "";
    const invMatch = cleaned.match(/\/invitations\/([^/?#]+)/i);
    if (invMatch && invMatch[1]) return decodeURIComponent(invMatch[1]);
    return cleaned;
  };

  const loadDiscoveryAndRequests = useCallback(async (q: string, offset = 0, append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setSearching(true);
    }
    const qs = new URLSearchParams({
      paginated: "1",
      limit: "10",
      offset: String(offset),
    });
    if (q.trim()) qs.set("q", q.trim());

    const [discRes, reqRes] = await Promise.all([
      apiRequest<any>(`/api/v1/families/discover?${qs.toString()}`),
      append ? Promise.resolve(null) : apiRequest<MyJoinRequestItem[]>("/api/v1/families/my-join-requests"),
    ]);
    if (discRes.success && discRes.data) {
      const items: DiscoverableFamily[] = Array.isArray(discRes.data)
        ? discRes.data
        : Array.isArray(discRes.data.items)
        ? discRes.data.items
        : [];
      setDiscoverResults((prev) => (append ? [...prev, ...items] : items));
      setHasMore(Boolean(discRes.data.has_more));
      setTotalMatches(typeof discRes.data.total === "number" ? discRes.data.total : items.length);
    }
    if (reqRes && reqRes.success && Array.isArray(reqRes.data)) {
      setMyRequests(reqRes.data);
    }
    setSearching(false);
    setLoadingMore(false);
  }, []);

  useEffect(() => {
    loadDiscoveryAndRequests("");
  }, [loadDiscoveryAndRequests]);

  const handleJoinWithToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = extractToken(inviteInput);
    if (!token) return;

    setErrorMsg(null);
    setSuccessMsg(null);
    setJoiningToken(true);

    const inspectRes = await apiRequest(`/api/v1/invitations/${encodeURIComponent(token)}`);
    setJoiningToken(false);
    if (!inspectRes.success || !inspectRes.data) {
      setErrorMsg(
        tr(
          inspectRes.error?.message ||
            "Invalid or expired invitation link or token. Please check with your family administrator."
        )
      );
      return;
    }

    router.push(`/invitations/${encodeURIComponent(token)}`);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadDiscoveryAndRequests(searchQuery);
  };

  const handleSubmitJoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmittingReq(true);

    const res = await apiRequest(`/api/v1/families/by-slug/${requestTarget.slug}/join-requests`, {
      method: "POST",
      body: JSON.stringify({
        kinship_note: kinshipNote.trim(),
        message: requestMessage.trim(),
      }),
    });

    setSubmittingReq(false);
    if (res.success) {
      setSuccessMsg(
        `${tr("Join request sent to")} ${requestTarget.name}. ${tr("A family admin will review it shortly.")}`
      );
      setRequestTarget(null);
      setKinshipNote("");
      setRequestMessage("");
      await loadDiscoveryAndRequests(searchQuery);
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to submit join request."));
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F1E9] dark:bg-[#0B0B0D] flex flex-col">
      <header className="h-20 bg-white dark:bg-[#141417] border-b border-[#EAE3D6] dark:border-[#242429] px-4 sm:px-10 flex items-center justify-between">
        <Link href="/" className="flex items-center">
          <span className="group inline-flex items-center gap-2.5"><KinKeepLogoMark className="h-9 w-9" /><span className="font-serif font-bold text-2xl text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Adera")}</span></span>
        </Link>
        <div className="flex items-center gap-3">
          <PreferenceControls compact />
          <Link
            href="/families"
            className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] flex items-center"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            <span className="hidden sm:inline">{tr("Back to Family Spaces")}</span>
            <span className="sm:hidden">{tr("Back")}</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-12 space-y-8">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Join a Family Space")}
          </h1>
          <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] mt-1 font-light leading-relaxed">
            {tr("Enter an invitation link or token from a relative, or search for Extended Kinship Discoverable family spaces.")}
          </p>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs flex items-center space-x-2">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* 1. Direct Invitation Link / Token Card */}
        <div className="bg-white dark:bg-[#141417] rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#242429] shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
            <KeyRound className="w-4 h-4 text-brand-ink" />
            <span>{tr("Have an Invitation Link or Token?")}</span>
          </div>

          <form onSubmit={handleJoinWithToken} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              data-keyboard-mode="latin"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder={tr("Paste invitation link or token")}
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] bg-white dark:bg-[#1A1A1F] font-mono"
            />
            <button
              type="submit"
              disabled={joiningToken}
              className="px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 shrink-0"
            >
              {joiningToken && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{tr("Verify & Open Invitation")}</span>
            </button>
          </form>
        </div>

        {/* 2. Search Discoverable (RESTRICTED) Family Spaces */}
        <div className="bg-white dark:bg-[#141417] rounded-2xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#242429] shadow-xs space-y-5">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Find Discoverable Family Spaces")}
            </h2>
            <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] mt-0.5">
              {tr("Only workspaces set to Extended Kinship Discoverable appear here. Private and Strict Private spaces stay completely hidden.")}
            </p>
          </div>

          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#6B6B6B] dark:text-[#A1A1AA]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr("Search by family name or ancestral city (e.g. Gondar)...")}
                className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#1A1A1F] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF5EE] dark:hover:bg-[#1C1C22]"
            >
              {tr("Search")}
            </button>
          </form>

          {searching ? (
            <div className="py-8 flex items-center justify-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA] gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
              <span>{tr("Searching discoverable family spaces...")}</span>
            </div>
          ) : discoverResults.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
              {tr("No discoverable family spaces match your search right now.")}
            </p>
          ) : (
            <div className="space-y-3">
              {discoverResults.map((fam) => {
                const imgUrl = resolveMediaUrl(fam.cover_image_url);
                return (
                  <div
                    key={fam.id}
                    className="p-4 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-white dark:bg-[#242429] border border-[#EAE3D6] dark:border-[#34343C] flex items-center justify-center font-serif font-bold text-lg text-brand-ink shrink-0">
                        {imgUrl ? (
                          <img src={imgUrl} alt={fam.name} className="w-full h-full object-cover" />
                        ) : (
                          fam.name.charAt(0)
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                          {fam.name}
                        </h3>
                        <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] mt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-brand-ink" />
                            {[fam.origin_city, fam.origin_country].filter(Boolean).join(", ") || tr("Ethiopia")}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 text-brand-ink" />
                            {fam.member_count} {tr("Members")}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewTarget(fam)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-white dark:hover:bg-[#242429] transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-brand-ink" />
                        <span>{tr("Preview")}</span>
                      </button>
                      {fam.already_member ? (
                        <Link
                          href={`/${fam.slug}/tree`}
                          className="inline-flex items-center px-3.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 text-xs font-semibold"
                        >
                          {tr("Open Workspace")} &rarr;
                        </Link>
                      ) : fam.has_pending_request ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900 text-xs font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          {tr("Request Pending")}
                        </span>
                      ) : fam.cooldown_until ? (
                        <span
                          title={tr("Recent request declined. Please wait 24 hours before requesting again.")}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-[#242429] text-stone-600 dark:text-zinc-400 border border-[#EAE3D6] dark:border-[#34343C] text-xs font-semibold"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          {tr("Cooldown (24h)")}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRequestTarget(fam)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{tr("Request to Join")}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {hasMore && (
                <div className="pt-2 flex items-center justify-between text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
                  <span>
                    {tr("Showing")} {discoverResults.length} {tr("of")} {totalMatches}
                  </span>
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => loadDiscoveryAndRequests(searchQuery, discoverResults.length, true)}
                    className="px-4 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF5EE] dark:hover:bg-[#1C1C22] disabled:opacity-60"
                  >
                    {loadingMore ? tr("Loading...") : tr("Load More")}
                  </button>
                </div>
              )}
            </div>
          )}

          {requestTarget && (
            <form
              onSubmit={handleSubmitJoinRequest}
              className="p-4 rounded-xl border border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17] space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Requesting to Join:")} {requestTarget.name}
                </span>
                <button
                  type="button"
                  onClick={() => setRequestTarget(null)}
                  className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-white"
                >
                  {tr("Cancel")}
                </button>
              </div>
              <input
                type="text"
                required
                value={kinshipNote}
                onChange={(e) => setKinshipNote(e.target.value)}
                placeholder={tr("How are you related? (e.g. Maternal Cousin, Son of Abebe)")}
                className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3A2F22] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
              />
              <textarea
                rows={2}
                value={requestMessage}
                onChange={(e) => setRequestMessage(e.target.value)}
                placeholder={tr("Optional introduction note for family admins...")}
                className="w-full px-3 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#3A2F22] bg-white dark:bg-[#141417] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] resize-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingReq}
                  className="px-4 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                >
                  {submittingReq && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{tr("Send Join Request")}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* 3. My Join Requests History */}
        {myRequests.length > 0 && (
          <div className="bg-white dark:bg-[#141417] rounded-2xl p-6 border border-[#EAE3D6] dark:border-[#242429] space-y-3">
            <h3 className="font-serif text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Your Submitted Join Requests")}
            </h3>
            <div className="space-y-2">
              {myRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between text-xs p-3 rounded-lg bg-[#FAF8F5] dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34]"
                >
                  <div>
                    <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{req.family_name}</span>
                    {req.kinship_note && (
                      <span className="ml-2 text-[#6B6B6B] dark:text-[#A1A1AA]">· {req.kinship_note}</span>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                      req.status === "APPROVED"
                        ? "bg-emerald-100 text-emerald-800"
                        : req.status === "DECLINED"
                        ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {tr(req.status)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          <ShieldCheck className="w-4 h-4 text-brand-ink" />
          <span>{tr("All memberships require explicit invitation acceptance or family administrator approval.")}</span>
        </div>
      </main>

      {/* Safe Public Workspace Preview Modal */}
      {previewTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] rounded-2xl max-w-lg w-full overflow-hidden shadow-xl">
            <div className="h-32 bg-[#FAF5EE] dark:bg-[#1F1A14] relative flex items-center justify-center overflow-hidden border-b border-[#EAE3D6] dark:border-[#242429]">
              {resolveMediaUrl(previewTarget.cover_image_url) ? (
                <img
                  src={resolveMediaUrl(previewTarget.cover_image_url)}
                  alt={previewTarget.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-serif text-4xl font-bold text-brand-ink">
                  {previewTarget.name.charAt(0)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                aria-label={tr("Close")}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 dark:bg-[#141417]/90 text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center justify-center shadow"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-[#FAF5EE] dark:bg-[#241E17] text-brand-ink border border-[#EAE3D6] dark:border-[#3A2F22] mb-1.5">
                    {tr("Discoverable Family Space")}
                  </span>
                  <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {previewTarget.name}
                  </h3>
                </div>
                {previewTarget.foundation_year && (
                  <span className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA] shrink-0">
                    {tr("Est.")} {previewTarget.foundation_year}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-brand-ink" />
                  {[previewTarget.origin_city, previewTarget.origin_country].filter(Boolean).join(", ") || tr("Ethiopia")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-brand-ink" />
                  {previewTarget.member_count} {tr("Members")}
                </span>
              </div>

              {previewTarget.description && (
                <p className="text-xs text-[#2B2B2B] dark:text-[#D4D4D8] leading-relaxed bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3.5 rounded-xl border border-[#EAE3D6] dark:border-[#2D2D34]">
                  {previewTarget.description}
                </p>
              )}

              <div className="flex items-start gap-2 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] bg-[#FAF5EE]/60 dark:bg-[#1C1914] p-3 rounded-xl border border-[#EAE3D6] dark:border-[#2E271E]">
                <ShieldCheck className="w-4 h-4 text-brand-ink shrink-0 mt-0.5" />
                <span>
                  {tr("Privacy Protected: Family stories, photos, oral recordings, and member profiles remain hidden until an administrator approves your request.")}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="px-4 py-1.5 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
                >
                  {tr("Close")}
                </button>
                {previewTarget.already_member ? (
                  <Link
                    href={`/${previewTarget.slug}/tree`}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    {tr("Open Workspace")} &rarr;
                  </Link>
                ) : !previewTarget.has_pending_request && !previewTarget.cooldown_until ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewTarget;
                      setPreviewTarget(null);
                      setRequestTarget(target);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{tr("Request to Join")}</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
