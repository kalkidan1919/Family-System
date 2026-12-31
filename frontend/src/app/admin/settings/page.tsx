"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Save,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Bell,
  Plus,
  Trash2,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";

export default function AdminSettingsPage() {
  const { t, tr } = useLanguage();
  const confirm = useConfirm();
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    "Adera is currently undergoing scheduled platform maintenance. Family archives are safe and access will resume shortly."
  );
  const [allowRegistrations, setAllowRegistrations] = useState(true);
  const [defaultStorageQuota, setDefaultStorageQuota] = useState(5);
  const [sessionTimeoutHours, setSessionTimeoutHours] = useState(24);

  const [notices, setNotices] = useState<any[]>([]);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeType, setNoticeType] = useState("FEATURE");
  const [targetAudience, setTargetAudience] = useState("ALL_USERS");
  const [scheduledFor, setScheduledFor] = useState("");
  const [noticeBody, setNoticeBody] = useState("");
  const [savingNotice, setSavingNotice] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [sRes, nRes] = await Promise.all([
      apiRequest("/api/v1/platform-admin/settings/"),
      apiRequest("/api/v1/platform-admin/notices/"),
    ]);
    setLoading(false);

    if (sRes.success && sRes.data) {
      const cfg = sRes.data.effective_general_operations || {};
      setMaintenanceMode(Boolean(cfg.maintenance_mode));
      if (cfg.maintenance_message) setMaintenanceMessage(cfg.maintenance_message);
      if (cfg.allow_registrations !== undefined) setAllowRegistrations(Boolean(cfg.allow_registrations));
      if (cfg.default_storage_quota_gb !== undefined) setDefaultStorageQuota(Number(cfg.default_storage_quota_gb));
      if (cfg.session_timeout_hours !== undefined) setSessionTimeoutHours(Number(cfg.session_timeout_hours));
    } else {
      setErrorMsg(tr(sRes.error?.message || "Failed to load platform settings."));
    }

    if (nRes.success && Array.isArray(nRes.data)) {
      setNotices(nRes.data);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      maintenanceMode &&
      !(await confirm({ message: tr("Confirm enabling Maintenance Mode? Ordinary users will be blocked from workspace APIs and directed to the maintenance page. Super Admins retain access."), title: tr("Turn on maintenance mode?"), confirmLabel: tr("Turn on"), danger: true }))
    ) {
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSavedFeedback(null);

    const res = await apiRequest("/api/v1/platform-admin/settings/", {
      method: "POST",
      body: JSON.stringify({
        key: "general_operations",
        value: {
          maintenance_mode: maintenanceMode,
          maintenance_message: maintenanceMessage.trim(),
          allow_registrations: allowRegistrations,
          default_storage_quota_gb: Number(defaultStorageQuota),
          session_timeout_hours: Number(sessionTimeoutHours),
        },
        description: "System-wide maintenance, registration, quota, and session settings",
      }),
    });

    setSaving(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to save platform settings."));
      return;
    }
    setSavedFeedback(tr(res.message || "Platform settings saved and enforced."));
  };

  const handleCreateNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotice(true);
    setErrorMsg(null);
    setSavedFeedback(null);
    const res = await apiRequest("/api/v1/platform-admin/notices/", {
      method: "POST",
      body: JSON.stringify({
        title: noticeTitle.trim(),
        notice_type: noticeType,
        target_audience: targetAudience,
        scheduled_for: scheduledFor ? new Date(scheduledFor).toISOString() : null,
        message: noticeBody.trim(),
        is_active: true,
      }),
    });
    setSavingNotice(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Failed to publish platform notice."));
      return;
    }
    setNoticeTitle("");
    setNoticeBody("");
    setScheduledFor("");
    setSavedFeedback(tr(res.message || "Platform notice created."));
    loadAll();
  };

  const handleToggleNotice = async (notice: any) => {
    const res = await apiRequest(`/api/v1/platform-admin/notices/${notice.id}/`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: !notice.is_active }),
    });
    if (res.success) {
      loadAll();
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to update notice."));
    }
  };

  const handleDeleteNotice = async (notice: any) => {
    if (!(await confirm({ message: `${tr("Delete platform notice")} "${notice.title}"?`, title: tr("Delete this notice?"), confirmLabel: tr("Delete"), danger: true }))) return;
    const res = await apiRequest(`/api/v1/platform-admin/notices/${notice.id}/`, {
      method: "DELETE",
    });
    if (res.success) {
      loadAll();
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to delete notice."));
    }
  };

  if (loading) {
    return (
      <div className="p-10 flex justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-ink" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10">
      <div>
        <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2B2B2B] dark:text-[#F4EDE2] md:text-3xl">
          {t("admin.settingsNotices", "Settings & Notices")}
        </h1>
        <p className="mt-1 text-xs text-[#736B5E] dark:text-[#B9AA95]">
          {t("admin.platformControls", "Platform Controls")} — {t("admin.manageNotices", "Manage Platform Notices")}
        </p>
      </div>

      {errorMsg && (
        <div className="mt-6 max-w-3xl rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {savedFeedback && (
        <div className="mt-6 max-w-3xl rounded-2xl border border-[#4A7C59]/40 bg-[#EAF3EC] p-4 text-xs text-[#2B5338] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedFeedback}</span>
        </div>
      )}

      <div className="mt-8 max-w-3xl space-y-8">
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8 space-y-5">
            <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Platform Operations & Access Controls")}
            </h3>

            <div className="flex items-center justify-between rounded-2xl border border-[#EAE3D6] dark:border-[#342B22] bg-[#FAF8F5] dark:bg-[#221C17] p-4">
              <div>
                <h4 className="text-xs font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
                  {t("admin.allowRegistrations", "Allow New User Registrations")}
                </h4>
                <p className="text-[12px] text-[#736B5E] dark:text-[#B9AA95]">
                  {tr("Controls public sign-up and new Google OAuth account creation. Existing users can always log in.")}
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowRegistrations}
                onChange={(e) => setAllowRegistrations(e.target.checked)}
                className="h-4 w-4 rounded text-brand-ink"
              />
            </div>

            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-amber-950 dark:text-amber-200">
                    {t("admin.maintenanceMode", "Maintenance Mode")}
                  </h4>
                  <p className="text-[12px] text-amber-900">
                    {tr("Blocks family workspaces and shows members the maintenance page. Super Admins keep full access.")}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="h-4 w-4 rounded text-amber-700"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-amber-950 mb-1">
                  {tr("Public Maintenance Message")}
                </label>
                <input
                  type="text"
                  value={maintenanceMessage}
                  onChange={(e) => setMaintenanceMessage(e.target.value)}
                  className="w-full rounded-xl border border-amber-200 bg-white dark:bg-[#141417] px-3 py-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Default Free Storage Quota (GB)")}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={defaultStorageQuota}
                  onChange={(e) => setDefaultStorageQuota(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                  {tr("Session Timeout (Hours)")}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={sessionTimeoutHours}
                  onChange={(e) => setSessionTimeoutHours(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? "Saving..." : "Save Platform Settings"}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Platform Notices Manager */}
        <div id="notices" className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8 space-y-6">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-brand-ink" />
            <div>
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Platform Announcements & In-App Delivery")}
              </h3>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Automatically dispatches deduplicated in-app notifications to the selected audience and tracks delivery counts.")}
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateNotice} className="rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                placeholder={tr("Notice headline...")}
                className="sm:col-span-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2"
              />
              <select
                value={noticeType}
                onChange={(e) => setNoticeType(e.target.value)}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 font-semibold"
              >
                <option value="FEATURE">{tr("FEATURE")}</option>
                <option value="MAINTENANCE">{tr("MAINTENANCE")}</option>
                <option value="SECURITY">{tr("SECURITY")}</option>
                <option value="POLICY">{tr("POLICY")}</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1 text-[#736B5E] dark:text-[#A1A1AA]">{tr("Target Audience")}</label>
                <select
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2 font-semibold"
                >
                  <option value="ALL_USERS">{tr("All Active Users")}</option>
                  <option value="FAMILY_OWNERS">{tr("Family Owners & Stewards")}</option>
                  <option value="FAMILY_ADMINS">{tr("Family Admins & Owners")}</option>
                  <option value="PLATFORM_STAFF">{tr("Platform Administrators Only")}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1 text-[#736B5E] dark:text-[#A1A1AA]">
                  {tr("Schedule Delivery (Optional — Leave blank for Immediate)")}
                </label>
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-2"
                />
              </div>
            </div>

            <textarea
              rows={2}
              required
              value={noticeBody}
              onChange={(e) => setNoticeBody(e.target.value)}
              placeholder={tr("Notice message body...")}
              className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-3"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingNotice}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2B2B2B] px-4 py-2 font-semibold text-white hover:bg-black disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{savingNotice ? tr("Publishing...") : tr("Publish Announcement")}</span>
              </button>
            </div>
          </form>

          {notices.length === 0 ? (
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("No platform notices created yet.")}</p>
          ) : (
            <div className="divide-y divide-[#EAE3D6] dark:divide-[#242429] text-xs">
              {notices.map((n) => (
                <div key={n.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#FAF5EE] dark:bg-[#241E17] px-2 py-0.5 text-[11px] font-bold text-brand-ink">
                        {n.notice_type}
                      </span>
                      <span className="rounded bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] px-2 py-0.5 text-[11px] font-semibold text-[#736B5E] dark:text-[#A1A1AA]">
                        {n.target_audience}
                      </span>
                      <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{n.title}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          n.is_active ? "bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]" : "bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#736B5E] dark:text-[#A1A1AA]"
                        }`}
                      >
                        {n.is_active ? tr("Published") : tr("Unpublished")}
                      </span>
                    </div>
                    <p className="mt-1 text-[#736B5E] dark:text-[#A1A1AA]">{n.message}</p>
                    <p className="mt-1 text-[11px] text-faint">
                      {tr("Delivered to")} <strong>{n.delivered_count ?? 0}</strong> {tr("accounts")}
                      {n.scheduled_for ? ` · ${tr("Scheduled:")} ${new Date(n.scheduled_for).toLocaleString()}` : ""}
                      {n.last_published_at ? ` · ${tr("Last delivered:")} ${new Date(n.last_published_at).toLocaleString()}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleNotice(n)}
                      className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-3 py-1.5 font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                    >
                      {n.is_active ? tr("Unpublish") : tr("Publish")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNotice(n)}
                      title={tr("Delete notice")}
                      className="rounded-xl border border-red-200 bg-red-50 p-1.5 text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
