"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  Crown,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  Search,
  Send,
  Settings2,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";

interface LastMessagePreview {
  id: string;
  sender_name: string;
  text: string;
  created_at: string;
}

interface ChatGroup {
  id: string;
  name: string;
  description: string;
  is_default: boolean;
  created_by_id: string | null;
  created_by_name: string;
  my_role: "ADMIN" | "MEMBER";
  is_group_admin: boolean;
  member_count: number;
  unread_count: number;
  last_message: LastMessagePreview | null;
}

interface ChatMember {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  avatar_url?: string;
  role: "ADMIN" | "MEMBER";
  family_role: string;
  joined_at: string;
}

interface FamilyRosterItem {
  user_id: string;
  full_name: string;
  email: string;
  avatar_url?: string;
  family_role: string;
  family_role_code: string;
}

interface ChatMessage {
  id: string;
  group_id: string;
  sender_id: string | null;
  sender_name: string;
  sender_role: "ADMIN" | "MEMBER";
  text: string;
  attachment_url: string;
  attachment_name: string;
  attachment_type: "NONE" | "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT";
  attachment_mime: string;
  attachment_size: number;
  reply_to_id: string | null;
  reply_preview: { id: string; sender_name: string; text: string } | null;
  created_at: string;
  edited_at: string | null;
}

function getInitials(name: string): string {
  const parts = (name || "M").trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (name || "M").slice(0, 2).toUpperCase();
}

function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function FamilyGroupChatPage() {
  const params = useParams<{ familySlug: string }>();
  const familySlug = params.familySlug;
  const access = useWorkspaceAccess();
  const { tr } = useLanguage();

  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [groups, setGroups] = useState<ChatGroup[]>([]);
  const [canCreateGroup, setCanCreateGroup] = useState(false);
  const [familyRoster, setFamilyRoster] = useState<FamilyRosterItem[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>("");

  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [groupMembers, setGroupMembers] = useState<ChatMember[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [composerText, setComposerText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Admin Group & Member Management Modals
  const [manageOpen, setManageOpen] = useState(false);
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupDesc, setEditGroupDesc] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);
  const [memberActionId, setMemberActionId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");
  const [newGroupMemberIds, setNewGroupMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("kinkeep_user");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.id) setCurrentUserId(String(parsed.id));
      }
    } catch {
      // ignore storage error
    }
  }, []);

  const loadGroups = useCallback(
    async (preserveSelection = true) => {
      const res = await apiRequest<{
        groups: ChatGroup[];
        can_create_group: boolean;
        family_roster: FamilyRosterItem[];
      }>(`/api/v1/families/by-slug/${familySlug}/chat/groups/`);

      setLoadingGroups(false);
      if (!res.success || !res.data) {
        setErrorMsg(tr(res.error?.message || "Unable to load family group chats."));
        return;
      }

      const list = res.data.groups || [];
      setGroups(list);
      setCanCreateGroup(Boolean(res.data.can_create_group));
      setFamilyRoster(res.data.family_roster || []);

      setActiveGroupId((prev) => {
        if (preserveSelection && prev && list.some((g) => g.id === prev)) return prev;
        return list[0]?.id || "";
      });
    },
    [familySlug, tr]
  );

  const loadActiveGroupData = useCallback(
    async (groupId: string, q = "", scrollToEnd = false) => {
      if (!groupId) return;
      const msgUrl = `/api/v1/families/by-slug/${familySlug}/chat/groups/${groupId}/messages/${
        q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""
      }`;
      const [msgRes, detailRes] = await Promise.all([
        apiRequest<ChatMessage[]>(msgUrl),
        apiRequest<{ group: ChatGroup; members: ChatMember[] }>(
          `/api/v1/families/by-slug/${familySlug}/chat/groups/${groupId}/`
        ),
      ]);

      setLoadingMessages(false);
      if (msgRes.success && Array.isArray(msgRes.data)) {
        setMessages(msgRes.data);
        if (scrollToEnd) {
          setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
        }
      }
      if (detailRes.success && detailRes.data) {
        setGroupMembers(detailRes.data.members || []);
        setEditGroupName(detailRes.data.group.name);
        setEditGroupDesc(detailRes.data.group.description || "");
      }
    },
    [familySlug]
  );

  useEffect(() => {
    loadGroups(false);
  }, [loadGroups]);

  useEffect(() => {
    if (!activeGroupId) return;
    setLoadingMessages(true);
    loadActiveGroupData(activeGroupId, searchText, true);
  }, [activeGroupId, searchText, loadActiveGroupData]);

  // Background poll every 4 seconds while visible for Telegram-style live updates
  useEffect(() => {
    if (!activeGroupId) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadActiveGroupData(activeGroupId, searchText, false);
      }
    }, 4000);
    return () => window.clearInterval(interval);
  }, [activeGroupId, searchText, loadActiveGroupData]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );
  const canAdminActiveGroup = Boolean(
    activeGroup?.is_group_admin || access.isOwner || access.isSteward
  );

  const nonMemberRelatives = useMemo(() => {
    const memberIds = new Set(groupMembers.map((m) => m.user_id));
    return familyRoster.filter((r) => !memberIds.has(r.user_id));
  }, [familyRoster, groupMembers]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeGroupId || sending) return;
    const text = composerText.trim();
    if (!text && !selectedFile) return;

    setErrorMsg(null);
    setSending(true);

    if (editingMessageId) {
      const editRes = await apiRequest<ChatMessage>(
        `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/${editingMessageId}/`,
        {
          method: "PATCH",
          body: JSON.stringify({ text }),
        }
      );
      setSending(false);
      if (!editRes.success || !editRes.data) {
        setErrorMsg(tr(editRes.error?.message || "Failed to update message."));
        return;
      }
      setMessages((prev) => prev.map((m) => (m.id === editingMessageId ? editRes.data! : m)));
      setEditingMessageId(null);
      setComposerText("");
      return;
    }

    let res;
    if (selectedFile) {
      const form = new FormData();
      if (text) form.append("text", text);
      if (replyTarget) form.append("reply_to_id", replyTarget.id);
      form.append("file", selectedFile);
      res = await apiRequest<ChatMessage>(
        `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/`,
        { method: "POST", body: form }
      );
    } else {
      res = await apiRequest<ChatMessage>(
        `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/`,
        {
          method: "POST",
          body: JSON.stringify({
            text,
            reply_to_id: replyTarget ? replyTarget.id : null,
          }),
        }
      );
    }

    setSending(false);
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Could not send message."));
      return;
    }

    setMessages((prev) => [...prev, res.data!]);
    setComposerText("");
    setSelectedFile(null);
    setReplyTarget(null);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    loadGroups(true);
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeGroupId) return;
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/${msgId}/`,
      { method: "DELETE" }
    );
    if (res.success) {
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } else {
      setErrorMsg(tr(res.error?.message || "Could not delete message."));
    }
  };

  const handleUpdateGroupSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupId) return;
    setSavingGroup(true);
    const res = await apiRequest<ChatGroup>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/`,
      {
        method: "PATCH",
        body: JSON.stringify({
          name: editGroupName.trim(),
          description: editGroupDesc.trim(),
        }),
      }
    );
    setSavingGroup(false);
    if (res.success && res.data) {
      setGroups((prev) => prev.map((g) => (g.id === activeGroupId ? res.data! : g)));
    } else {
      setErrorMsg(tr(res.error?.message || "Failed to update group."));
    }
  };

  const handleAddRelative = async (userId: string) => {
    if (!activeGroupId) return;
    setMemberActionId(userId);
    const res = await apiRequest<ChatMember>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/members/`,
      { method: "POST", body: JSON.stringify({ user_id: userId }) }
    );
    setMemberActionId(null);
    if (res.success && res.data) {
      setGroupMembers((prev) => [...prev, res.data!]);
      loadGroups(true);
    } else {
      setErrorMsg(tr(res.error?.message || "Could not add relative."));
    }
  };

  const handleToggleMemberRole = async (member: ChatMember) => {
    if (!activeGroupId) return;
    setMemberActionId(member.id);
    const nextRole = member.role === "ADMIN" ? "MEMBER" : "ADMIN";
    const res = await apiRequest<ChatMember>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/members/${member.id}/`,
      { method: "PATCH", body: JSON.stringify({ role: nextRole }) }
    );
    setMemberActionId(null);
    if (res.success && res.data) {
      setGroupMembers((prev) => prev.map((m) => (m.id === member.id ? res.data! : m)));
    } else {
      setErrorMsg(tr(res.error?.message || "Could not update member role."));
    }
  };

  const handleRemoveMember = async (member: ChatMember) => {
    if (!activeGroupId) return;
    setMemberActionId(member.id);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/members/${member.id}/`,
      { method: "DELETE" }
    );
    setMemberActionId(null);
    if (res.success) {
      setGroupMembers((prev) => prev.filter((m) => m.id !== member.id));
      loadGroups(true);
    } else {
      setErrorMsg(tr(res.error?.message || "Could not remove member."));
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreatingGroup(true);
    const res = await apiRequest<ChatGroup>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/`,
      {
        method: "POST",
        body: JSON.stringify({
          name: newGroupName.trim(),
          description: newGroupDesc.trim(),
          member_ids: newGroupMemberIds,
        }),
      }
    );
    setCreatingGroup(false);
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Failed to create group chat."));
      return;
    }
    setCreateOpen(false);
    setNewGroupName("");
    setNewGroupDesc("");
    setNewGroupMemberIds([]);
    await loadGroups(false);
    setActiveGroupId(res.data.id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Family Group Chat")}
          </h1>
          <p className="text-xs text-[#6B6357] dark:text-[#A1A1AA]">
            {tr("Share updates, photos, voice clips, and documents in one private family circle.")}
          </p>
        </div>

        {canCreateGroup && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] hover:bg-[#AA7345] px-4 py-2 text-xs font-semibold text-white transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{tr("New Group")}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} aria-label={tr("Dismiss")}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Telegram-Inspired Split Chat Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] overflow-hidden shadow-sm min-h-[560px] h-[calc(100vh-14.5rem)]">
        {/* LEFT COLUMN: Group List */}
        <aside className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#18181D] flex flex-col">
          <div className="px-4 py-3 border-b border-[#EAE3D6] dark:border-[#242429] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5A5A5A] dark:text-[#D4D4D8] flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#C18B58]" />
              <span>{tr("Family Groups")}</span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#8A8174]">
              {groups.length}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingGroups ? (
              <div className="p-6 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[#C18B58]" />
              </div>
            ) : groups.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#736B5E] dark:text-[#9898A4] space-y-2">
                <p>{tr("You are not currently in any group chat.")}</p>
                {canCreateGroup && (
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="text-xs font-semibold text-[#C18B58] hover:underline"
                  >
                    {tr("Create a group chat")}
                  </button>
                )}
              </div>
            ) : (
              groups.map((g) => {
                const active = g.id === activeGroupId;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setActiveGroupId(g.id)}
                    className={`w-full cursor-pointer rounded-xl p-3 text-left flex items-start gap-3 transition-colors ${
                      active
                        ? "bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58]/60"
                        : "hover:bg-white dark:hover:bg-[#1E1E24] border border-transparent"
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#C18B58] to-[#8F5B2D] text-white font-serif font-bold text-sm flex items-center justify-center shrink-0">
                      {getInitials(g.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                          {g.name}
                        </span>
                        {g.unread_count > 0 && (
                          <span className="rounded-full bg-[#C18B58] text-white px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                            {g.unread_count}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6B6357] dark:text-[#A1A1AA] truncate mt-0.5">
                        {g.last_message
                          ? `${g.last_message.sender_name}: ${g.last_message.text}`
                          : `${g.member_count} ${tr("members")}`}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT COLUMN: Conversation Thread & Composer */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col min-h-0">
          {activeGroup ? (
            <>
              {/* Conversation Header */}
              <header className="px-4 sm:px-5 py-3 border-b border-[#EAE3D6] dark:border-[#242429] flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#141417]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#C18B58]/15 text-[#C18B58] font-serif font-bold text-xs flex items-center justify-center shrink-0">
                    {getInitials(activeGroup.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                        {activeGroup.name}
                      </h2>
                      {activeGroup.is_group_admin && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#E4DDD0] dark:border-[#3A2F22] px-2 py-0.5 text-[10px] font-semibold text-[#C18B58]">
                          <Crown className="w-3 h-3" />
                          <span>{tr("Group Admin")}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] truncate tabular-nums">
                      {groupMembers.length || activeGroup.member_count} {tr("members")}
                      {activeGroup.description ? ` · ${activeGroup.description}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSearchOpen((v) => !v)}
                    aria-label={tr("Search messages")}
                    className="cursor-pointer p-2 rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58]"
                  >
                    <Search className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setManageOpen(true)}
                    className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF9F6] dark:bg-[#1A1A20] hover:border-[#C18B58] px-3 py-1.5 text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
                  >
                    {canAdminActiveGroup ? (
                      <Settings2 className="w-3.5 h-3.5 text-[#C18B58]" />
                    ) : (
                      <Users className="w-3.5 h-3.5 text-[#C18B58]" />
                    )}
                    <span>{canAdminActiveGroup ? tr("Manage Group") : tr("Members")}</span>
                  </button>
                </div>
              </header>

              {searchOpen && (
                <div className="px-4 py-2 border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#18181D] flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#8A8174]" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={tr("Search messages or filenames...")}
                    className="flex-1 bg-transparent text-xs focus:outline-none text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                  {searchText && (
                    <button
                      type="button"
                      onClick={() => setSearchText("")}
                      className="text-xs text-[#8A8174] hover:text-[#2B2B2B]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Scrollable Message Stream */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#FAF7F2] dark:bg-[#0E0E12]">
                {loadingMessages && messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#C18B58]" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto space-y-2 py-10">
                    <MessageSquare className="w-8 h-8 text-[#C18B58]" />
                    <p className="font-serif text-base font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Start the conversation")}
                    </p>
                    <p className="text-xs text-[#736B5E] dark:text-[#9898A4]">
                      {tr("Send a greeting, share a family photograph, or coordinate your next gathering.")}
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.sender_id && msg.sender_id === currentUserId;
                    const resolvedAttachment = resolveMediaUrl(msg.attachment_url);
                    const canDelete = Boolean(isMine || canAdminActiveGroup);

                    return (
                      <div
                        key={msg.id}
                        className={`flex items-end gap-2.5 ${isMine ? "justify-end" : "justify-start"}`}
                      >
                        {!isMine && (
                          <div className="w-7 h-7 rounded-full bg-[#E4DDD0] dark:bg-[#242429] text-[#5A5247] dark:text-[#D4D4D8] text-[10px] font-bold flex items-center justify-center shrink-0">
                            {getInitials(msg.sender_name)}
                          </div>
                        )}

                        <div
                          className={`group/msg max-w-[82%] sm:max-w-[68%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                            isMine
                              ? "bg-[#C18B58] text-white rounded-br-sm"
                              : "bg-white dark:bg-[#18181D] border border-[#EAE3D6] dark:border-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-bl-sm"
                          }`}
                        >
                          {!isMine && (
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="text-[11px] font-bold text-[#9C6635] dark:text-[#E4BD88]">
                                {msg.sender_name}
                              </span>
                              {msg.sender_role === "ADMIN" && (
                                <span className="text-[9px] uppercase tracking-wider font-semibold text-[#C18B58]">
                                  {tr("Admin")}
                                </span>
                              )}
                            </div>
                          )}

                          {msg.reply_preview && (
                            <div
                              className={`mb-2 rounded-lg border-l-2 px-2.5 py-1 text-[11px] ${
                                isMine
                                  ? "bg-black/15 border-white/70 text-white/90"
                                  : "bg-[#FAF5EE] dark:bg-[#241E17] border-[#C18B58] text-[#5F574D] dark:text-[#C8C8D0]"
                              }`}
                            >
                              <p className="font-semibold text-[10px]">{msg.reply_preview.sender_name}</p>
                              <p className="truncate">{msg.reply_preview.text}</p>
                            </div>
                          )}

                          {/* Attachment Media Rendering */}
                          {msg.attachment_type === "IMAGE" && resolvedAttachment && (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(resolvedAttachment)}
                              className="block mb-2 rounded-xl overflow-hidden max-w-xs cursor-pointer"
                            >
                              <img
                                src={resolvedAttachment}
                                alt={msg.attachment_name || "Shared photo"}
                                className="max-h-64 w-auto object-cover rounded-xl"
                              />
                            </button>
                          )}

                          {msg.attachment_type === "AUDIO" && resolvedAttachment && (
                            <div className="mb-2">
                              <audio controls src={resolvedAttachment} className="max-w-full h-9" />
                            </div>
                          )}

                          {msg.attachment_type === "VIDEO" && resolvedAttachment && (
                            <div className="mb-2 rounded-xl overflow-hidden max-w-xs">
                              <video controls src={resolvedAttachment} className="max-h-56 w-full rounded-xl" />
                            </div>
                          )}

                          {msg.attachment_type === "DOCUMENT" && resolvedAttachment && (
                            <a
                              href={resolvedAttachment}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`mb-2 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                                isMine
                                  ? "bg-black/20 text-white hover:bg-black/30"
                                  : "bg-[#FAF5EE] dark:bg-[#242429] text-[#2B2B2B] dark:text-[#FAFAFA]"
                              }`}
                            >
                              <FileText className="w-4 h-4 shrink-0" />
                              <span className="truncate">{msg.attachment_name}</span>
                              <span className="text-[10px] opacity-75 shrink-0">
                                {formatBytes(msg.attachment_size)}
                              </span>
                            </a>
                          )}

                          {msg.text && (
                            <p className="text-xs sm:text-[13px] whitespace-pre-wrap break-words leading-relaxed">
                              {msg.text}
                            </p>
                          )}

                          <div
                            className={`mt-1 flex items-center justify-end gap-2 text-[10px] ${
                              isMine ? "text-white/80" : "text-[#8A8174] dark:text-[#8E8E98]"
                            }`}
                          >
                            {msg.edited_at && <span>{tr("edited")}</span>}
                            <span className="tabular-nums">{formatClock(msg.created_at)}</span>

                            <div className="inline-flex items-center gap-1 opacity-75 sm:opacity-0 sm:group-hover/msg:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMessageId(null);
                                  setReplyTarget(msg);
                                }}
                                aria-label={tr("Reply")}
                                className="hover:opacity-100 p-0.5"
                              >
                                <Reply className="w-3 h-3" />
                              </button>
                              {isMine && msg.text && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTarget(null);
                                    setEditingMessageId(msg.id);
                                    setComposerText(msg.text);
                                  }}
                                  aria-label={tr("Edit")}
                                  className="hover:opacity-100 p-0.5"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(msg.id)}
                                  aria-label={tr("Delete")}
                                  className="hover:opacity-100 p-0.5"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer Area */}
              <form
                onSubmit={handleSendMessage}
                className="p-3 sm:p-4 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] space-y-2"
              >
                {(replyTarget || editingMessageId || selectedFile) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] border border-[#E4DDD0] dark:border-[#3A2F22] px-3 py-1.5 text-xs">
                    <div className="truncate text-[#5F574D] dark:text-[#EADBC8]">
                      {editingMessageId
                        ? tr("Editing message...")
                        : replyTarget
                        ? `${tr("Replying to")} ${replyTarget.sender_name}: ${
                            replyTarget.text || replyTarget.attachment_name
                          }`
                        : `${tr("Attachment")}: ${selectedFile?.name} (${formatBytes(selectedFile?.size || 0)})`}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTarget(null);
                        setEditingMessageId(null);
                        setSelectedFile(null);
                      }}
                      className="text-[#8A8174] hover:text-[#2B2B2B] dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,audio/*,video/*,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setSelectedFile(f);
                      e.target.value = "";
                    }}
                  />
                  {!editingMessageId && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title={tr("Attach photo, audio, video, or PDF")}
                      aria-label={tr("Attach file")}
                      className="cursor-pointer p-2.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] text-[#6B6357] dark:text-[#A1A1AA] hover:border-[#C18B58] hover:text-[#C18B58] shrink-0"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                  )}

                  <textarea
                    rows={1}
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder={tr("Write a message to your family...")}
                    className="flex-1 resize-none rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF9F6] dark:bg-[#1A1A20] px-3.5 py-2.5 text-sm text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none focus:ring-2 focus:ring-[#C18B58]"
                  />

                  <button
                    type="submit"
                    disabled={sending || (!composerText.trim() && !selectedFile)}
                    aria-label={tr("Send message")}
                    className="cursor-pointer p-2.5 rounded-xl bg-[#C18B58] hover:bg-[#AA7345] disabled:opacity-50 text-white shrink-0 transition-colors"
                  >
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[#736B5E] dark:text-[#9898A4]">
              {tr("Select or create a family group chat to start messaging.")}
            </div>
          )}
        </section>
      </div>

      {/* LIGHTBOX FOR SHARED PHOTOS */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label={tr("Close")}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Shared photo preview"
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain"
          />
        </div>
      )}

      {/* MANAGE GROUP & RELATIVES MODAL */}
      {manageOpen && activeGroup && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {canAdminActiveGroup ? tr("Manage Group & Relatives") : tr("Group Members")}
              </h3>
              <button type="button" onClick={() => setManageOpen(false)}>
                <X className="w-4 h-4 text-[#8A8174]" />
              </button>
            </div>

            {canAdminActiveGroup && (
              <form onSubmit={handleUpdateGroupSettings} className="space-y-3 pb-5 border-b border-[#EAE3D6] dark:border-[#242429]">
                <div>
                  <label className="block text-xs font-medium mb-1">{tr("Group Name")}</label>
                  <input
                    type="text"
                    required
                    value={editGroupName}
                    onChange={(e) => setEditGroupName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A20] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr("Description")}</label>
                  <input
                    type="text"
                    value={editGroupDesc}
                    onChange={(e) => setEditGroupDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A20] text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingGroup}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#C18B58] hover:bg-[#AA7345] px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingGroup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{tr("Save Group Settings")}</span>
                </button>
              </form>
            )}

            {/* Current Members */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8A8174]">
                {tr("Current Members")} ({groupMembers.length})
              </h4>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {groupMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                        {m.full_name || m.email}
                      </p>
                      <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] truncate">
                        {m.role === "ADMIN" ? tr("Group Admin") : tr("Member")}
                        {m.family_role ? ` · ${tr(m.family_role)}` : ""}
                      </p>
                    </div>
                    {canAdminActiveGroup && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={memberActionId === m.id}
                          onClick={() => handleToggleMemberRole(m)}
                          title={m.role === "ADMIN" ? tr("Set as Member") : tr("Make Group Admin")}
                          className="cursor-pointer p-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] text-[#C18B58] hover:bg-[#FAF5EE] dark:hover:bg-[#241E17]"
                        >
                          <Shield className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={memberActionId === m.id}
                          onClick={() => handleRemoveMember(m)}
                          title={tr("Remove from group")}
                          className="cursor-pointer p-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Add Relatives (Admin only) */}
            {canAdminActiveGroup && (
              <div className="space-y-2.5 pt-3 border-t border-[#EAE3D6] dark:border-[#242429]">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8A8174]">
                  {tr("Add Relatives to Group")}
                </h4>
                {nonMemberRelatives.length === 0 ? (
                  <p className="text-xs text-[#736B5E] dark:text-[#9898A4]">
                    {tr("All active relatives in this family are already in this group.")}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {nonMemberRelatives.map((r) => (
                      <div
                        key={r.user_id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{r.full_name}</p>
                          <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] truncate">
                            {tr(r.family_role)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={memberActionId === r.user_id}
                          onClick={() => handleAddRelative(r.user_id)}
                          className="cursor-pointer inline-flex items-center gap-1 rounded-lg bg-[#C18B58] hover:bg-[#AA7345] px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>{tr("Add")}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE NEW GROUP MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Create Family Group Chat")}
              </h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-4 h-4 text-[#8A8174]" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {tr("Group Name")} <span className="text-[#C18B58]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder={tr("e.g., Reunion Planning")}
                  className="w-full px-3 py-2 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A20] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">{tr("Description")}</label>
                <input
                  type="text"
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder={tr("What this group is for...")}
                  className="w-full px-3 py-2 rounded-xl border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A20] text-sm"
                />
              </div>

              {familyRoster.length > 1 && (
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    {tr("Include Relatives")}
                  </label>
                  <div className="max-h-36 overflow-y-auto space-y-1.5 border border-[#EAE3D6] dark:border-[#242429] rounded-xl p-2.5">
                    {familyRoster
                      .filter((r) => r.user_id !== currentUserId)
                      .map((r) => {
                        const checked = newGroupMemberIds.includes(r.user_id);
                        return (
                          <label
                            key={r.user_id}
                            className="flex items-center gap-2 text-xs cursor-pointer py-0.5"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setNewGroupMemberIds((prev) =>
                                  e.target.checked
                                    ? [...prev, r.user_id]
                                    : prev.filter((id) => id !== r.user_id)
                                );
                              }}
                              className="rounded border-[#C18B58] text-[#C18B58]"
                            />
                            <span className="truncate">{r.full_name}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] text-xs font-medium"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="cursor-pointer inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7345] text-xs font-semibold text-white"
                >
                  {creatingGroup && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{tr("Create Group")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
