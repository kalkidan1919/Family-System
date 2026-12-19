"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Mail, AlertCircle, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { PreferenceControls } from "@/components/common/PreferenceControls";

function extractInvitationToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/invitations\/([^/?#]+)/i);
  if (match && match[1]) return decodeURIComponent(match[1]);
  return trimmed;
}

export default function JoinFamilyPage() {
  const router = useRouter();
  const { tr } = useLanguage();

  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ user: { email: string } }>("/api/v1/auth/me").then((res) => {
      if (res.success && res.data?.user?.email) {
        setUserEmail(res.data.user.email);
      }
    });
  }, []);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = extractInvitationToken(inviteCode);
    if (!token) return;

    setErrorMsg(null);
    setLoading(true);

    const res = await apiRequest(`/api/v1/invitations/${encodeURIComponent(token)}`);
    setLoading(false);

    if (!res.success || !res.data) {
      setErrorMsg(
        res.error?.message ||
          tr("Invalid or expired invitation link or token. Please ask your family administrator to resend the invitation.")
      );
      return;
    }

    router.push(`/invitations/${encodeURIComponent(token)}`);
  };

  return (
    <div className="min-h-screen bg-[#F6F1E9] flex flex-col">
      <header className="h-20 bg-white border-b border-[#EAE3D6] px-6 sm:px-10 flex items-center justify-between">
        <Link href="/" className="flex items-center">
          <span className="font-serif font-bold text-2xl text-[#2B2B2B]">KinKeep</span>
        </Link>
        <div className="flex items-center gap-3">
          <PreferenceControls compact />
          <Link
            href="/families"
            className="text-xs text-[#5A5A5A] hover:text-[#2B2B2B] flex items-center"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            {tr("Back to Family Spaces")}
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-6 py-16">
        <div className="bg-white rounded-2xl p-8 sm:p-10 border border-[#EAE3D6] shadow-[0_4px_24px_rgba(0,0,0,0.04)] space-y-8">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B]">
              {tr("Join a Family Space")}
            </h1>
            <p className="text-xs sm:text-sm text-[#5A5A5A] mt-2 font-light leading-relaxed">
              {tr("Paste the invitation link or token sent to your email by your family's Owner or Admin.")}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#2B2B2B] mb-1">
                {tr("Invitation link or token")}
              </label>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder={tr("Paste full /invitations/... link or token")}
                className="w-full px-3.5 py-2.5 rounded-md border border-[#D5C9B8] text-sm text-[#2B2B2B] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-2 focus:ring-[#C18B58] bg-white transition-all font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors flex items-center justify-center space-x-2 disabled:opacity-70"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{tr("Verify & Open Invitation")}</span>
            </button>
          </form>

          <div className="p-4 rounded-xl bg-[#F6F1E9]/70 border border-[#EAE3D6] space-y-2">
            <div className="flex items-center space-x-2 text-xs font-semibold text-[#2B2B2B]">
              <Mail className="w-4 h-4 text-[#C18B58]" />
              <span>{tr("Email-Verified Invitations")}</span>
            </div>
            <p className="text-xs text-[#5A5A5A] font-light">
              {tr("Your invitation must match your signed-in account email")}
              {userEmail ? ` (${userEmail}).` : "."}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
