"use client";

import { useRef, useState } from "react";
import {
  Archive,
  BellOff,
  CheckCircle2,
  Crown,
  FileText,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  Pin,
  Settings2,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { resolveMediaUrl } from "@/services/api";
import {
  ChatGroup,
  ChatMember,
  ChatMessage,
  FamilyRosterItem,
  formatBytes,
  formatClock,
  getInitials,
} from "./types";
import { PhotoCropAdjusterModal } from "./PhotoCropAdjusterModal";

interface GroupInfoDrawerProps {
  open: boolean;
  onClose: () => void;
  activeGroup: ChatGroup;
  infoTab: "MEMBERS" | "MEDIA" | "FILES" | "SETTINGS";
  setInfoTab: (tab: "MEMBERS" | "MEDIA" | "FILES" | "SETTINGS") => void;
  groupMembers: ChatMember[];
  nonMemberRelatives: FamilyRosterItem[];
  memberSearchText: string;
  setMemberSearchText: (val: string) => void;
  memberActionId: string | null;
  currentUserId: string;
  canAddToActiveGroup: boolean;
  canAdminActiveGroup: boolean;
  sharedMediaMessages: ChatMessage[];
  sharedFileMessages: ChatMessage[];
  editGroupName: string;
  setEditGroupName: (v: string) => void;
  editGroupDesc: string;
  setEditGroupDesc: (v: string) => void;
  editGroupVisibility: "PUBLIC" | "PRIVATE";
  setEditGroupVisibility: (v: "PUBLIC" | "PRIVATE") => void;
  uploadingAvatar: boolean;
  avatarNotice: string | null;
  savingGroup: boolean;
  onUploadAvatar: (file: File) => Promise<void>;
  onRemoveAvatar: () => Promise<void>;
  onAddMember: (userId: string) => void;
  onToggleMemberRole: (member: ChatMember) => void;
  onRemoveMember: (member: ChatMember) => void;
  onSaveGroupDetails: (e: React.FormEvent) => void;
  onDeleteGroup: () => void;
  onTogglePreference: (field: "is_pinned" | "is_muted" | "is_archived", value: boolean) => void;
  onOpenLightbox: (url: string) => void;
  tr: (s: string) => string;
}

export function GroupInfoDrawer({
  open,
  onClose,
  activeGroup,
  infoTab,
  setInfoTab,
  groupMembers,
  nonMemberRelatives,
  memberSearchText,
  setMemberSearchText,
  memberActionId,
  currentUserId,
  canAddToActiveGroup,
  canAdminActiveGroup,
  sharedMediaMessages,
  sharedFileMessages,
  editGroupName,
  setEditGroupName,
  editGroupDesc,
  setEditGroupDesc,
  editGroupVisibility,
  setEditGroupVisibility,
  uploadingAvatar,
  avatarNotice,
  savingGroup,
  onUploadAvatar,
  onRemoveAvatar,
  onAddMember,
  onToggleMemberRole,
  onRemoveMember,
  onSaveGroupDetails,
  onDeleteGroup,
  onTogglePreference,
  onOpenLightbox,
  tr,
}: GroupInfoDrawerProps) {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [cropCandidateFile, setCropCandidateFile] = useState<File | null>(null);
  if (!open) return null;

  const isDirect = Boolean(activeGroup.is_direct);
  const tabs = isDirect
    ? [
        { id: "MEDIA" as const, label: `${tr("Media")} (${sharedMediaMessages.length})` },
        { id: "FILES" as const, label: `${tr("Files")} (${sharedFileMessages.length})` },
      ]
    : [
        { id: "MEMBERS" as const, label: `${tr("Members")} (${groupMembers.length})` },
        { id: "MEDIA" as const, label: `${tr("Media")} (${sharedMediaMessages.length})` },
        { id: "FILES" as const, label: `${tr("Files")} (${sharedFileMessages.length})` },
        ...(canAdminActiveGroup ? [{ id: "SETTINGS" as const, label: tr("Settings") }] : []),
      ];

  const effectiveTab = isDirect && (infoTab === "MEMBERS" || infoTab === "SETTINGS") ? "MEDIA" : infoTab;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-md h-full bg-white dark:bg-[#16161B] border-l border-[#EAE3D6] dark:border-[#242429] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EAE3D6] dark:border-[#242429] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-serif text-lg font-bold text-[#181716] dark:text-[#FAFAFA] truncate">
              {activeGroup.name}
            </h3>
            <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
              {isDirect
                ? `${tr(activeGroup.other_user?.family_role || "Family Member")} · ${tr("Direct message")}`
                : activeGroup.visibility === "PRIVATE"
                ? tr("Private Group · Creator/Admin adds members")
                : tr("Public Group · Anyone can join or add relatives")}
            </p>
          </div>
          <button
            aria-label={tr("Close")}
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B6B6B] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1E1E24]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Conversation Quick Preferences */}
        <div className="px-5 py-3 border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF7F2] dark:bg-[#131317] grid grid-cols-3 gap-2 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onTogglePreference("is_pinned", !activeGroup.is_pinned)}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border transition ${
              activeGroup.is_pinned
                ? "border-[#C18B58] bg-[#EFE5D7] dark:bg-[#2A2016] text-[#8E5B2D] dark:text-[#E5B88B]"
                : "border-[#E5DDD0] dark:border-[#2A2A32] bg-white dark:bg-[#1B1B21] text-[#4D4740] dark:text-[#D4D4DC]"
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{activeGroup.is_pinned ? tr("Pinned") : tr("Pin chat")}</span>
          </button>
          <button
            type="button"
            onClick={() => onTogglePreference("is_muted", !activeGroup.is_muted)}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border transition ${
              activeGroup.is_muted
                ? "border-[#C18B58] bg-[#EFE5D7] dark:bg-[#2A2016] text-[#8E5B2D] dark:text-[#E5B88B]"
                : "border-[#E5DDD0] dark:border-[#2A2A32] bg-white dark:bg-[#1B1B21] text-[#4D4740] dark:text-[#D4D4DC]"
            }`}
          >
            <BellOff className="w-3.5 h-3.5" />
            <span>{activeGroup.is_muted ? tr("Muted") : tr("Mute")}</span>
          </button>
          <button
            type="button"
            onClick={() => onTogglePreference("is_archived", !activeGroup.is_archived)}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border transition ${
              activeGroup.is_archived
                ? "border-[#C18B58] bg-[#EFE5D7] dark:bg-[#2A2016] text-[#8E5B2D] dark:text-[#E5B88B]"
                : "border-[#E5DDD0] dark:border-[#2A2A32] bg-white dark:bg-[#1B1B21] text-[#4D4740] dark:text-[#D4D4DC]"
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{activeGroup.is_archived ? tr("Unarchive") : tr("Archive")}</span>
          </button>
        </div>

        {/* Info Tabs */}
        <div
          className={`grid border-b border-[#EAE3D6] dark:border-[#242429] text-[12px] font-semibold ${
            tabs.length === 2 ? "grid-cols-2" : tabs.length === 3 ? "grid-cols-3" : "grid-cols-4"
          }`}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setInfoTab(tab.id)}
              className={`py-2.5 px-2 text-center border-b-2 transition-colors ${
                effectiveTab === tab.id
                  ? "border-[#C18B58] text-[#9C6635] dark:text-[#E5B88B]"
                  : "border-transparent text-[#736B5E] dark:text-[#A1A1AA]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {effectiveTab === "MEMBERS" && !isDirect && (
            <>
              {canAddToActiveGroup && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {tr("Add Relatives")}
                  </h4>
                  <input
                    type="text"
                    value={memberSearchText}
                    onChange={(e) => setMemberSearchText(e.target.value)}
                    placeholder={tr("Filter family members...")}
                    className="w-full rounded-lg border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1E1E24] px-3 py-1.5 text-xs"
                  />
                  {nonMemberRelatives.length === 0 ? (
                    <p className="text-xs text-[#736B5E] italic">
                      {tr("All family members are already in this group.")}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {nonMemberRelatives.map((r) => (
                        <div
                          key={r.user_id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429]"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{r.full_name}</p>
                            <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] truncate">
                              {tr(r.family_role)}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={memberActionId === r.user_id}
                            onClick={() => onAddMember(r.user_id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C18B58] text-white text-[12px] font-semibold hover:bg-[#AA7747] disabled:opacity-50"
                          >
                            <UserPlus className="w-3 h-3" /> {tr("Add")}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {tr("Current Members")} ({groupMembers.length})
                </h4>
                <div className="space-y-2">
                  {groupMembers.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full overflow-hidden bg-[#C18B58]/20 text-[#9C6635] dark:text-[#E5B88B] flex items-center justify-center text-xs font-bold shrink-0">
                          {m.avatar_url ? (
                            <img src={resolveMediaUrl(m.avatar_url)} alt={m.full_name} className="w-full h-full object-cover" />
                          ) : (
                            getInitials(m.full_name)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate flex items-center gap-1.5">
                            {m.full_name}
                            {m.role === "ADMIN" && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] px-1.5 py-0.5 rounded bg-[#C18B58]/15 text-[#9C6635] dark:text-[#E5B88B]">
                                <Crown className="w-2.5 h-2.5" /> {tr("Group Admin")}
                              </span>
                            )}
                          </p>
                          <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] truncate">
                            {tr(m.family_role)} · {m.email}
                          </p>
                        </div>
                      </div>

                      {canAdminActiveGroup && m.user_id !== currentUserId && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={memberActionId === m.id}
                            onClick={() => onToggleMemberRole(m)}
                            title={m.role === "ADMIN" ? tr("Demote to Member") : tr("Make Group Admin")}
                            className="p-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E] hover:text-[#9C6635]"
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={memberActionId === m.id}
                            onClick={() => onRemoveMember(m)}
                            title={tr("Remove from group")}
                            className="p-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E] hover:text-red-500"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {effectiveTab === "MEDIA" && (
            <div>
              {sharedMediaMessages.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#736B5E]">
                  <ImageIcon className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  {tr("No shared photos or videos yet.")}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {sharedMediaMessages.map((m) => {
                    const src = resolveMediaUrl(m.attachment_url);
                    return m.attachment_type === "IMAGE" ? (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onOpenLightbox(src)}
                        className="aspect-square rounded-lg overflow-hidden border border-[#EAE3D6] dark:border-[#242429]"
                      >
                        <img src={src} alt={m.attachment_name} className="w-full h-full object-cover" />
                      </button>
                    ) : (
                      <video
                        key={m.id}
                        src={src}
                        className="aspect-square rounded-lg object-cover border border-[#EAE3D6] dark:border-[#242429]"
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {effectiveTab === "FILES" && (
            <div className="space-y-2">
              {sharedFileMessages.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#736B5E]">
                  <FileText className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  {tr("No voice notes or documents shared yet.")}
                </div>
              ) : (
                sharedFileMessages.map((m) => (
                  <a
                    key={m.id}
                    href={resolveMediaUrl(m.attachment_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[#EAE3D6] dark:border-[#242429] hover:border-[#C18B58]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {m.attachment_type === "AUDIO" ? (
                        <Mic className="w-4 h-4 text-[#C18B58] shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#C18B58] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{m.attachment_name || tr("Voice Note")}</p>
                        <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          {m.sender_name} · {formatClock(m.created_at)}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA] shrink-0">
                      {formatBytes(m.attachment_size)}
                    </span>
                  </a>
                ))
              )}
            </div>
          )}

          {effectiveTab === "SETTINGS" && canAdminActiveGroup && !isDirect && (
            <form onSubmit={onSaveGroupDetails} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1.5">{tr("Group Photo")}</label>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    if (f) setCropCandidateFile(f);
                    e.target.value = "";
                  }}
                />
                <div className="flex items-center gap-3 p-3 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1E1E24]">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#EFE4D4] dark:bg-[#2A2016] border border-[#DDD0BE] dark:border-[#493727] flex items-center justify-center shrink-0">
                    {activeGroup.avatar_url ? (
                      <img
                        src={resolveMediaUrl(activeGroup.avatar_url)}
                        alt={activeGroup.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Users className="w-5 h-5 text-[#8E5B2D] dark:text-[#E5B88B]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#181716] dark:text-[#FAFAFA] truncate">
                      {activeGroup.avatar_url ? tr("Current group photo") : tr("No custom photo")}
                    </p>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] mt-0.5">
                      {tr("Upload and adjust framing right away.")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C18B58] bg-white dark:bg-[#16161B] font-semibold text-[#181716] dark:text-[#FAFAFA] hover:bg-[#FAF5EE] dark:hover:bg-[#221D16] disabled:opacity-50 shrink-0"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C18B58]" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-[#C18B58]" />
                    )}
                    <span>{activeGroup.avatar_url ? tr("Change") : tr("Upload")}</span>
                  </button>
                  {activeGroup.avatar_url && (
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => {
                        void onRemoveAvatar();
                      }}
                      className="p-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#2C2C34] text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                      aria-label={tr("Remove photo")}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {avatarNotice && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{avatarNotice}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold mb-1">{tr("Group Name")}</label>
                <input
                  type="text"
                  value={editGroupName}
                  onChange={(e) => setEditGroupName(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1E1E24] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{tr("Description")}</label>
                <textarea
                  rows={3}
                  value={editGroupDesc}
                  onChange={(e) => setEditGroupDesc(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1E1E24] px-3 py-2 text-sm"
                />
              </div>

              {!activeGroup.is_default && (
                <div className="space-y-2">
                  <label className="block font-semibold">{tr("Group Access Mode")}</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["PUBLIC", "PRIVATE"] as const).map((vis) => (
                      <button
                        key={vis}
                        type="button"
                        onClick={() => setEditGroupVisibility(vis)}
                        className={`p-3 rounded-xl border text-left transition ${
                          editGroupVisibility === vis
                            ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17]"
                            : "border-[#EAE3D6] dark:border-[#242429]"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          {vis === "PUBLIC" ? (
                            <Globe className="w-3.5 h-3.5 text-[#C18B58]" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-[#C18B58]" />
                          )}
                          {vis === "PUBLIC" ? tr("Public") : tr("Private")}
                        </div>
                        <p className="mt-1 text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                          {vis === "PUBLIC"
                            ? tr("Anyone can add relatives & join")
                            : tr("Only creator / admin adds")}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                {!activeGroup.is_default ? (
                  <button
                    type="button"
                    onClick={onDeleteGroup}
                    className="text-red-600 font-semibold hover:underline"
                  >
                    {tr("Delete Group")}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={savingGroup}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C18B58] text-white font-semibold hover:bg-[#AA7747] disabled:opacity-50"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  {savingGroup ? tr("Saving...") : tr("Save Changes")}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <PhotoCropAdjusterModal
        file={cropCandidateFile}
        title={tr("Adjust group photo")}
        confirmLabel={tr("Upload Photo")}
        busy={uploadingAvatar}
        onCancel={() => setCropCandidateFile(null)}
        onConfirm={async (croppedFile) => {
          await onUploadAvatar(croppedFile);
          setCropCandidateFile(null);
        }}
        tr={tr}
      />
    </div>
  );
}
