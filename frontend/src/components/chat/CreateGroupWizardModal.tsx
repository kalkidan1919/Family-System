"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Globe, ImagePlus, Lock, Search, Trash2, Users, X } from "lucide-react";
import { FamilyRosterItem, getInitials } from "./types";
import { PhotoCropAdjusterModal } from "./PhotoCropAdjusterModal";

interface CreateGroupWizardModalProps {
  open: boolean;
  onClose: () => void;
  familyRoster: FamilyRosterItem[];
  currentUserId: string;
  creating: boolean;
  onSubmitGroup: (payload: {
    name: string;
    description: string;
    visibility: "PUBLIC" | "PRIVATE";
    memberIds: string[];
    avatarFile: File | null;
  }) => Promise<boolean>;
  tr: (s: string) => string;
}

export function CreateGroupWizardModal({
  open,
  onClose,
  familyRoster,
  currentUserId,
  creating,
  onSubmitGroup,
  tr,
}: CreateGroupWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string>("");
  const [cropCandidateFile, setCropCandidateFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setName("");
    setDescription("");
    setVisibility("PUBLIC");
    setMemberIds([]);
    setMemberSearch("");
    setAvatarFile(null);
    setAvatarPreviewUrl("");
  }, [open]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  const selectableMembers = useMemo(
    () => familyRoster.filter((r) => r.user_id !== currentUserId),
    [familyRoster, currentUserId]
  );

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return selectableMembers;
    return selectableMembers.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.family_role.toLowerCase().includes(q)
    );
  }, [selectableMembers, memberSearch]);

  const selectedMembers = useMemo(
    () => selectableMembers.filter((r) => memberIds.includes(r.user_id)),
    [selectableMembers, memberIds]
  );

  if (!open) return null;

  const handleSelectImage = (file: File | null) => {
    if (!file) return;
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const toggleMember = (uid: string) => {
    setMemberIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  };

  const handleCreate = async () => {
    if (!name.trim() || creating) return;
    await onSubmitGroup({
      name: name.trim(),
      description: description.trim(),
      visibility,
      memberIds,
      avatarFile,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#FAF7F2] dark:bg-[#141417] border border-[#E5DDD0] dark:border-[#2A2622] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header & 3-Step Indicator */}
        <div className="px-6 pt-5 pb-4 border-b border-[#E5DDD0] dark:border-[#26231E] bg-white dark:bg-[#18181D]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A755E] dark:text-[#C89D72]">
                {tr("CREATE GROUP")} · {tr("STEP")} {step}/3
              </p>
              <h3 className="font-serif text-2xl font-bold text-[#181716] dark:text-[#FAFAFA] mt-0.5">
                {step === 1
                  ? tr("Group details")
                  : step === 2
                  ? tr("Add members")
                  : tr("Review your group")}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr("Close")}
              className="p-1.5 rounded-lg border border-[#E5DDD0] dark:border-[#2D2D34] text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#181716] dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-4">
            {[
              { n: 1, label: tr("Details") },
              { n: 2, label: tr("Members") },
              { n: 3, label: tr("Review") },
            ].map((item) => {
              const active = step === item.n;
              const done = step > item.n;
              return (
                <button
                  key={item.n}
                  type="button"
                  disabled={item.n > 1 && !name.trim()}
                  onClick={() => {
                    if (item.n === 1 || name.trim()) setStep(item.n as 1 | 2 | 3);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-semibold transition ${
                    active
                      ? "bg-[#EFE5D7] dark:bg-[#2A2017] border-[#C18B58] text-[#181716] dark:text-[#FAFAFA]"
                      : done
                      ? "bg-white dark:bg-[#1E1E24] border-[#D8CBB8] dark:border-[#3A3027] text-[#8E5B2D] dark:text-[#E5B88B]"
                      : "bg-[#FAF7F2] dark:bg-[#141417] border-[#E5DDD0] dark:border-[#26262C] text-[#736B5E] dark:text-[#9898A4] disabled:opacity-50"
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white/80 dark:bg-black/30 flex items-center justify-center text-[10px]">
                    {done ? <Check className="w-3 h-3" /> : item.n}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {step === 1 && (
            <>
              <div>
                <label className="block font-semibold text-[#343434] dark:text-[#E4E4E7] mb-1.5">
                  {tr("Group name")} *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tr("e.g. Sunday Coffee or Family Stories")}
                  className="w-full rounded-xl border border-[#DED4C5] dark:border-[#2E2E36] bg-white dark:bg-[#1E1E24] px-3.5 py-2.5 text-sm text-[#181716] dark:text-[#FAFAFA] focus:outline-none focus:border-[#C18B58]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#343434] dark:text-[#E4E4E7] mb-1.5">
                  {tr("Description (optional)")}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tr("Share stories, recipes, or plan family gatherings")}
                  className="w-full rounded-xl border border-[#DED4C5] dark:border-[#2E2E36] bg-white dark:bg-[#1E1E24] px-3.5 py-2 text-sm text-[#181716] dark:text-[#FAFAFA] focus:outline-none focus:border-[#C18B58]"
                />
              </div>

              {/* Group Image Upload */}
              <div>
                <label className="block font-semibold text-[#343434] dark:text-[#E4E4E7] mb-1.5">
                  {tr("Group image (optional)")}
                </label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    if (f) setCropCandidateFile(f);
                    e.target.value = "";
                  }}
                />
                <div className="flex items-center gap-3 p-3 rounded-xl border border-[#E5DDD0] dark:border-[#2A2A32] bg-white dark:bg-[#1A1A20]">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#EFE5D7] dark:bg-[#271F17] border border-[#DDD0BE] dark:border-[#3A2E23] flex items-center justify-center shrink-0">
                    {avatarPreviewUrl ? (
                      <img src={avatarPreviewUrl} alt={name || "Group"} className="w-full h-full object-cover" />
                    ) : (
                      <Users className="w-5 h-5 text-[#9C6635] dark:text-[#E5B88B]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[#181716] dark:text-[#FAFAFA] truncate">
                      {avatarFile ? avatarFile.name : tr("Choose a group cover photo")}
                    </p>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] mt-0.5">
                      {tr("Displayed in conversation list and group header.")}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D8CBB8] dark:border-[#383842] bg-[#FAF7F2] dark:bg-[#23232A] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[#C18B58]" />
                      <span>{avatarFile ? tr("Change") : tr("Upload")}</span>
                    </button>
                    {avatarFile && (
                      <button
                        type="button"
                        onClick={() => {
                          if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
                          setAvatarFile(null);
                          setAvatarPreviewUrl("");
                        }}
                        aria-label={tr("Remove photo")}
                        className="p-1.5 rounded-lg border border-[#E5DDD0] dark:border-[#2E2E36] text-[#736B5E] hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Privacy Selector */}
              <div>
                <label className="block font-semibold text-[#343434] dark:text-[#E4E4E7] mb-1.5">
                  {tr("Group Privacy & Member Permissions")}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(["PUBLIC", "PRIVATE"] as const).map((vis) => {
                    const selected = visibility === vis;
                    return (
                      <button
                        key={vis}
                        type="button"
                        onClick={() => setVisibility(vis)}
                        className={`p-3.5 rounded-xl border text-left transition ${
                          selected
                            ? "border-[#C18B58] bg-[#EFE5D7] dark:bg-[#281F16]"
                            : "border-[#E5DDD0] dark:border-[#2C2C34] bg-white dark:bg-[#1A1A20]"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-[#181716] dark:text-[#FAFAFA]">
                          {vis === "PUBLIC" ? (
                            <Globe className="w-3.5 h-3.5 text-[#9C6635] dark:text-[#E5B88B]" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-[#9C6635] dark:text-[#E5B88B]" />
                          )}
                          <span>{vis === "PUBLIC" ? tr("Public Group") : tr("Private Group")}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#736B5E] dark:text-[#A1A1AA] leading-relaxed">
                          {vis === "PUBLIC"
                            ? tr("Any workspace relative can discover, join, and invite members.")
                            : tr("Only you and group admins can add or remove members.")}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#736B5E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder={tr("Search relatives by name or email...")}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DED4C5] dark:border-[#2E2E36] bg-white dark:bg-[#1E1E24] text-xs text-[#181716] dark:text-[#FAFAFA] focus:outline-none focus:border-[#C18B58]"
                />
              </div>

              {selectedMembers.length > 0 && (
                <div className="rounded-xl border border-[#DECDBA] dark:border-[#3D3125] bg-[#EFE5D7]/60 dark:bg-[#231C15] p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E5B2D] dark:text-[#E5B88B]">
                      {tr("Selected")} ({selectedMembers.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setMemberIds([])}
                      className="text-[11px] font-semibold text-[#736B5E] hover:underline"
                    >
                      {tr("Clear")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMembers.map((m) => (
                      <button
                        key={m.user_id}
                        type="button"
                        onClick={() => toggleMember(m.user_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#18181D] border border-[#DECDBA] dark:border-[#3D3125] text-[11px] font-medium text-[#181716] dark:text-[#FAFAFA]"
                      >
                        <span>{m.full_name}</span>
                        <X className="w-3 h-3 text-[#736B5E]" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {filteredMembers.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#736B5E] dark:text-[#9898A4]">
                    {tr("No relatives match your search.")}
                  </p>
                ) : (
                  filteredMembers.map((r) => {
                    const added = memberIds.includes(r.user_id);
                    return (
                      <div
                        key={r.user_id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#E5DDD0] dark:border-[#2A2A32] bg-white dark:bg-[#19191F]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-[#EFE5D7] dark:bg-[#2A221A] text-[#8E5B2D] dark:text-[#E5B88B] flex items-center justify-center text-xs font-bold shrink-0">
                            {r.avatar_url ? (
                              <img src={r.avatar_url} alt={r.full_name} className="w-full h-full object-cover" />
                            ) : (
                              getInitials(r.full_name)
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#181716] dark:text-[#FAFAFA] truncate">
                              {r.full_name}
                            </p>
                            <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] truncate">
                              {tr(r.family_role)} · {r.email}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleMember(r.user_id)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition shrink-0 ${
                            added
                              ? "bg-[#EFE5D7] dark:bg-[#2E2419] border-[#C18B58] text-[#8E5B2D] dark:text-[#E5B88B]"
                              : "bg-white dark:bg-[#1F1F26] border-[#DED4C5] dark:border-[#34343C] text-[#181716] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                          }`}
                        >
                          {added ? tr("Added") : tr("Add")}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#E5DDD0] dark:border-[#2C2C34] bg-white dark:bg-[#19191F] overflow-hidden">
                {avatarPreviewUrl ? (
                  <div className="h-36 w-full overflow-hidden border-b border-[#E5DDD0] dark:border-[#2C2C34]">
                    <img src={avatarPreviewUrl} alt={name} className="w-full h-full object-cover" />
                  </div>
                ) : (
                  <div className="h-24 w-full bg-[#EFE5D7] dark:bg-[#231C15] border-b border-[#E5DDD0] dark:border-[#2C2C34] flex items-center justify-center">
                    <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#16161B] border border-[#DDD0BE] dark:border-[#3A2E23] flex items-center justify-center font-serif font-bold text-lg text-[#9C6635] dark:text-[#E5B88B]">
                      {getInitials(name)}
                    </div>
                  </div>
                )}
                <div className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-serif text-lg font-bold text-[#181716] dark:text-[#FAFAFA]">
                      {name}
                    </h4>
                    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#EFE5D7] dark:bg-[#2C2218] text-[#8E5B2D] dark:text-[#E5B88B]">
                      {visibility === "PUBLIC" ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                      {visibility === "PUBLIC" ? tr("Public") : tr("Private")}
                    </span>
                  </div>
                  {description && (
                    <p className="text-xs text-[#6B655D] dark:text-[#A1A1AA]">{description}</p>
                  )}
                  <div className="pt-2 border-t border-[#EFE8DC] dark:border-[#26262E]">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#736B5E] dark:text-[#9898A4] mb-1">
                      {tr("Members")} ({selectedMembers.length + 1})
                    </p>
                    <p className="text-xs text-[#343434] dark:text-[#D4D4DC]">
                      {tr("You (Admin)")}
                      {selectedMembers.length > 0
                        ? ` · ${selectedMembers.map((m) => m.full_name).join(" · ")}`
                        : ""}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[#E5DDD0] dark:border-[#26231E] bg-white dark:bg-[#18181D] flex items-center justify-between gap-3">
          {step === 1 ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#DED4C5] dark:border-[#34343C] text-xs font-semibold text-[#343434] dark:text-[#D4D4DC]"
            >
              {tr("Cancel")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="px-4 py-2 rounded-xl border border-[#DED4C5] dark:border-[#34343C] text-xs font-semibold text-[#343434] dark:text-[#D4D4DC]"
            >
              {tr("Back")}
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              disabled={!name.trim()}
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="px-5 py-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7747] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              {step === 1 ? tr("Next: Add members") : tr("Next: Review")}
            </button>
          ) : (
            <button
              type="button"
              disabled={creating || !name.trim()}
              onClick={handleCreate}
              className="px-5 py-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7747] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              {creating ? tr("Creating...") : tr("Create Group")}
            </button>
          )}
        </div>
      </div>

      <PhotoCropAdjusterModal
        file={cropCandidateFile}
        title={tr("Adjust group photo")}
        confirmLabel={tr("Use Photo")}
        onCancel={() => setCropCandidateFile(null)}
        onConfirm={(cropped) => {
          handleSelectImage(cropped);
          setCropCandidateFile(null);
        }}
        tr={tr}
      />
    </div>
  );
}
