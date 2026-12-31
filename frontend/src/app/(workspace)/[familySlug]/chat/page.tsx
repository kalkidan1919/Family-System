"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Crown,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Send,
  Settings2,
  Shield,
  Smile,
  Square,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";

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
  visibility: "PUBLIC" | "PRIVATE";
  is_default: boolean;
  created_by_id: string | null;
  created_by_name: string;
  my_role: "ADMIN" | "MEMBER";
  is_group_admin: boolean;
  is_joined: boolean;
  can_add_members: boolean;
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
  is_pinned?: boolean;
  reactions?: Record<string, string[]>;
  created_at: string;
  edited_at: string | null;
}

const QUICK_REACTIONS = ["❤️", "👍", "😂", "🙏", "🔥", "👏"];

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

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function FamilyGroupChatPage() {
  const params = useParams<{ familySlug: string }>();
  const familySlug = params.familySlug;
  const access = useWorkspaceAccess();
  const { tr } = useLanguage();
  const confirm = useConfirm();

  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [groups, setGroups] = useState<ChatGroup[]>([]);
  const [canCreateGroup, setCanCreateGroup] = useState(true);
  const [familyRoster, setFamilyRoster] = useState<FamilyRosterItem[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>("");
  const [groupFilterText, setGroupFilterText] = useState("");
  const [mobileShowChat, setMobileShowChat] = useState(false);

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
  const [joiningGroupId, setJoiningGroupId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openPickerForId, setOpenPickerForId] = useState<string | null>(null);
  const [pinnedCycleIdx, setPinnedCycleIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Voice Note Recorder
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Group Info & Management Drawer (Telegram-style)
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<"MEMBERS" | "MEDIA" | "FILES" | "SETTINGS">("MEMBERS");
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupDesc, setEditGroupDesc] = useState("");
  const [editGroupVisibility, setEditGroupVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [savingGroup, setSavingGroup] = useState(false);
  const [memberActionId, setMemberActionId] = useState<string | null>(null);
  const [memberSearchText, setMemberSearchText] = useState("");

  // Create Group Modal (Everyone can create Public or Private)
  const [createOpen, setCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");
  const [newGroupVisibility, setNewGroupVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [newGroupMemberIds, setNewGroupMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  // Scroll only the message list, so the page header stays in view.
  const scrollToLatest = () => {
    const list = messagesEndRef.current?.closest(".overflow-y-auto");
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  };
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const groupsRef = useRef<ChatGroup[]>(groups);
  groupsRef.current = groups;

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
        current_user_id?: string;
      }>(`/api/v1/families/by-slug/${familySlug}/chat/groups/`);

      setLoadingGroups(false);
      if (!res.success || !res.data) {
        setErrorMsg(tr(res.error?.message || "Unable to load family group chats."));
        return;
      }

      if (res.data.current_user_id) {
        setCurrentUserId(String(res.data.current_user_id));
      }

      const list = res.data.groups || [];
      setGroups(list);
      setCanCreateGroup(res.data.can_create_group !== false);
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
      const target = groupsRef.current.find((g) => g.id === groupId);
      if (target && !target.is_joined) {
        setMessages([]);
        setGroupMembers([]);
        setLoadingMessages(false);
        return;
      }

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
        setGroups((prev) =>
          prev.map((g) => (g.id === groupId && g.unread_count !== 0 ? { ...g, unread_count: 0 } : g))
        );
        if (scrollToEnd) {
          setTimeout(() => scrollToLatest(), 60);
        }
      }
      if (detailRes.success && detailRes.data) {
        setGroupMembers(detailRes.data.members || []);
        setEditGroupName(detailRes.data.group.name);
        setEditGroupDesc(detailRes.data.group.description || "");
        setEditGroupVisibility(detailRes.data.group.visibility || "PUBLIC");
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
        loadGroups(true);
      }
    }, 4000);
    return () => window.clearInterval(interval);
  }, [activeGroupId, searchText, loadActiveGroupData, loadGroups]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );

  const canAdminActiveGroup = Boolean(
    activeGroup?.is_group_admin || access.isOwner || access.roleCode === "FAMILY_ADMIN"
  );

  const canAddToActiveGroup = Boolean(
    activeGroup?.can_add_members ||
      (activeGroup?.visibility === "PUBLIC" && activeGroup?.is_joined) ||
      canAdminActiveGroup
  );

  const filteredGroups = useMemo(() => {
    const q = groupFilterText.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.description || "").toLowerCase().includes(q)
    );
  }, [groups, groupFilterText]);

  const nonMemberRelatives = useMemo(() => {
    const memberIds = new Set(groupMembers.map((m) => m.user_id));
    const q = memberSearchText.trim().toLowerCase();
    return familyRoster.filter(
      (r) =>
        !memberIds.has(r.user_id) &&
        (!q || r.full_name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q))
    );
  }, [familyRoster, groupMembers, memberSearchText]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => Boolean(m.is_pinned)),
    [messages]
  );

  const sharedMediaMessages = useMemo(
    () =>
      messages.filter(
        (m) => m.attachment_url && (m.attachment_type === "IMAGE" || m.attachment_type === "VIDEO")
      ),
    [messages]
  );

  const sharedFileMessages = useMemo(
    () =>
      messages.filter(
        (m) => m.attachment_url && (m.attachment_type === "DOCUMENT" || m.attachment_type === "AUDIO")
      ),
    [messages]
  );

  const scrollToMessage = (messageId: string) => {
    const el = messageRefs.current[messageId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-[#C18B58]");
      setTimeout(() => el.classList.remove("ring-2", "ring-[#C18B58]"), 1400);
    }
  };

  const handleJoinPublicGroup = async (groupId: string) => {
    setJoiningGroupId(groupId);
    setErrorMsg(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${familySlug}/chat/groups/${groupId}/join/`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    setJoiningGroupId(null);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not join group."));
      return;
    }
    await loadGroups(true);
    setActiveGroupId(groupId);
    setMobileShowChat(true);
  };

  const handleSendMessage = async (e?: React.FormEvent, directFile?: File) => {
    if (e) e.preventDefault();
    const fileToSend = directFile || selectedFile;
    if (!activeGroupId || sending || !activeGroup?.is_joined) return;
    const text = composerText.trim();
    if (!text && !fileToSend) return;

    setErrorMsg(null);
    setSending(true);

    if (editingMessageId && !directFile) {
      const editRes = await apiRequest<ChatMessage>(
        `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/${editingMessageId}/`,
        {
          method: "PATCH",
          body: JSON.stringify({ text }),
        }
      );
      setSending(false);
      if (!editRes.success || !editRes.data) {
        setErrorMsg(tr(editRes.error?.message || "Could not update message."));
        return;
      }
      setMessages((prev) => prev.map((m) => (m.id === editingMessageId ? editRes.data! : m)));
      setEditingMessageId(null);
      setComposerText("");
      return;
    }

    let res;
    if (fileToSend) {
      const fd = new FormData();
      if (text) fd.append("text", text);
      if (replyTarget) fd.append("reply_to_id", replyTarget.id);
      fd.append("attachment", fileToSend);
      res = await apiRequest<ChatMessage>(
        `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/`,
        { method: "POST", body: fd }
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
      setErrorMsg(tr(res.error?.message || "Failed to send message."));
      return;
    }

    setMessages((prev) => [...prev, res.data!]);
    if (!directFile) {
      setComposerText("");
      setSelectedFile(null);
    }
    setReplyTarget(null);
    loadGroups(true);
    setTimeout(() => scrollToLatest(), 50);
  };

  // Telegram Voice Note Recorder
  const startVoiceRecording = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(tr("Voice recording is not supported in this browser."));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
        const blob = new Blob(audioChunksRef.current, { type: mimeType || "audio/webm" });
        if (blob.size > 500) {
          const ext = (mimeType || "").includes("mp4") ? "m4a" : "webm";
          const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
            type: mimeType || "audio/webm",
          });
          await handleSendMessage(undefined, file);
        }
        setIsRecording(false);
        setRecordSeconds(0);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg(tr("Microphone permission denied or unavailable."));
    }
  };

  const stopVoiceRecording = (send: boolean) => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (!send) {
      rec.ondataavailable = null;
      rec.onstop = () => {
        rec.stream.getTracks().forEach((t) => t.stop());
      };
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      setIsRecording(false);
      setRecordSeconds(0);
    }
    if (rec.state !== "inactive") rec.stop();
  };

  const handleToggleReaction = async (msgId: string, emoji: string) => {
    if (!activeGroupId) return;
    setOpenPickerForId(null);
    const res = await apiRequest<ChatMessage>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/${msgId}/react/`,
      {
        method: "POST",
        body: JSON.stringify({ emoji }),
      }
    );
    if (res.success && res.data) {
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.data! : m)));
    }
  };

  const handleTogglePin = async (msgId: string) => {
    if (!activeGroupId) return;
    const res = await apiRequest<ChatMessage>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/${msgId}/pin/`,
      { method: "POST", body: JSON.stringify({}) }
    );
    if (res.success && res.data) {
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.data! : m)));
    } else if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not update pinned status."));
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeGroupId) return;
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/messages/${msgId}/`,
      { method: "DELETE" }
    );
    if (res.success) {
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      loadGroups(true);
    } else {
      setErrorMsg(tr(res.error?.message || "Unable to delete this message."));
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text || msg.attachment_name || "");
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleAddMemberToGroup = async (userId: string) => {
    if (!activeGroupId) return;
    setMemberActionId(userId);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/members/`,
      {
        method: "POST",
        body: JSON.stringify({ user_id: userId, role: "MEMBER" }),
      }
    );
    setMemberActionId(null);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not add relative to group."));
      return;
    }
    await Promise.all([loadActiveGroupData(activeGroupId, searchText, false), loadGroups(true)]);
  };

  const handleToggleMemberRole = async (member: ChatMember) => {
    if (!activeGroupId) return;
    setMemberActionId(member.id);
    const nextRole = member.role === "ADMIN" ? "MEMBER" : "ADMIN";
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/members/${member.id}/`,
      {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole }),
      }
    );
    setMemberActionId(null);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not update member role."));
      return;
    }
    await loadActiveGroupData(activeGroupId, searchText, false);
  };

  const handleRemoveMember = async (member: ChatMember) => {
    if (!activeGroupId) return;
    setMemberActionId(member.id);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/members/${member.id}/`,
      { method: "DELETE" }
    );
    setMemberActionId(null);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not remove member."));
      return;
    }
    await Promise.all([loadActiveGroupData(activeGroupId, searchText, false), loadGroups(true)]);
  };

  const handleSaveGroupDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupId || !editGroupName.trim()) return;
    setSavingGroup(true);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/`,
      {
        method: "PATCH",
        body: JSON.stringify({
          name: editGroupName.trim(),
          description: editGroupDesc.trim(),
          visibility: editGroupVisibility,
        }),
      }
    );
    setSavingGroup(false);
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not save group settings."));
      return;
    }
    await Promise.all([loadGroups(true), loadActiveGroupData(activeGroupId, searchText, false)]);
  };

  const handleDeleteGroup = async () => {
    if (!activeGroup || activeGroup.is_default) return;
    if (!(await confirm({ message: tr("Archive and remove this chat group?"), title: tr("Remove this chat group?"), confirmLabel: tr("Remove group"), danger: true }))) return;
    const res = await apiRequest(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroup.id}/`,
      { method: "DELETE" }
    );
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not archive group."));
      return;
    }
    setInfoOpen(false);
    await loadGroups(false);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim() || creatingGroup) return;
    setCreatingGroup(true);
    setErrorMsg(null);
    const res = await apiRequest<ChatGroup>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/`,
      {
        method: "POST",
        body: JSON.stringify({
          name: newGroupName.trim(),
          description: newGroupDesc.trim(),
          visibility: newGroupVisibility,
          member_ids: newGroupMemberIds,
        }),
      }
    );
    setCreatingGroup(false);
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Failed to create chat group."));
      return;
    }
    setCreateOpen(false);
    setNewGroupName("");
    setNewGroupDesc("");
    setNewGroupVisibility("PUBLIC");
    setNewGroupMemberIds([]);
    await loadGroups(false);
    setActiveGroupId(res.data.id);
    setMobileShowChat(true);
  };

  return (
    <div className="-mb-20 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
            {tr("Family Group Chat")}
          </h1>
          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] mt-0.5">
            {tr("Create public or private circles, share voice notes & photos, pin messages, and react in real time.")}
          </p>
        </div>

        {canCreateGroup && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand hover:bg-[#AA7747] text-white px-4 py-2 text-xs font-semibold shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{tr("New Group")}</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button aria-label={tr("Close")} type="button" onClick={() => setErrorMsg(null)} className="hover:opacity-70">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Telegram-style Split Workspace */}
      <div className="relative grid grid-cols-1 lg:grid-cols-12 h-[calc(100dvh-215px)] min-h-[480px] rounded-2xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] shadow-sm overflow-hidden">
        {/* LEFT SIDEBAR: Group Threads */}
        <aside
          className={`lg:col-span-4 border-r border-[#EAE3D6] dark:border-[#242429] flex flex-col bg-[#FAF8F5] dark:bg-[#111114] min-h-0 ${
            mobileShowChat ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="px-4 py-3 border-b border-[#EAE3D6] dark:border-[#242429] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6B6B6B] dark:text-[#A1A1AA]">
                {tr("Family Channels")} ({groups.length})
              </span>
              {canCreateGroup && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="text-xs font-semibold text-brand-ink hover:underline"
                >
                  + {tr("New")}
                </button>
              )}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B6B6B] dark:text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={groupFilterText}
                onChange={(e) => setGroupFilterText(e.target.value)}
                placeholder={tr("Search groups...")}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#18181D] text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none focus:border-[#C18B58]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#EAE3D6]/70 dark:divide-[#242429]/70">
            {loadingGroups ? (
              <div className="flex items-center justify-center py-14 text-xs text-[#736B5E] gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
                <span>{tr("Loading chats...")}</span>
              </div>
            ) : filteredGroups.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#736B5E]">
                {tr("No chat groups found.")}
              </div>
            ) : (
              filteredGroups.map((g) => {
                const isActive = g.id === activeGroupId;
                return (
                  <div
                    key={g.id}
                    onClick={() => {
                      setActiveGroupId(g.id);
                      setSearchText("");
                      setReplyTarget(null);
                      setEditingMessageId(null);
                      setMobileShowChat(true);
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 cursor-pointer ${
                      isActive
                        ? "bg-[#EFE6D8] dark:bg-[#1E1B18]"
                        : "hover:bg-[#F3ECE0]/60 dark:hover:bg-[#18181D]"
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        g.is_default
                          ? "bg-brand text-white"
                          : g.visibility === "PRIVATE"
                          ? "bg-[#2B2B2B] text-white dark:bg-[#27272E]"
                          : "bg-[#EAE3D6] text-[#2B2B2B] dark:bg-[#242429] dark:text-[#FAFAFA]"
                      }`}
                    >
                      {getInitials(g.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] truncate flex items-center gap-1.5">
                          <span className="truncate">{g.name}</span>
                          {g.visibility === "PRIVATE" ? (
                            <Lock className="w-3 h-3 text-[#6B6B6B] dark:text-[#A1A1AA] shrink-0" />
                          ) : (
                            <Globe className="w-3 h-3 text-brand-ink shrink-0" />
                          )}
                        </p>
                        <span className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA] shrink-0">
                          {g.last_message ? formatClock(g.last_message.created_at) : ""}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        {!g.is_joined && g.visibility === "PUBLIC" ? (
                          <span className="text-[12px] font-medium text-brand-ink">
                            {tr("Public group · Tap to join")}
                          </span>
                        ) : (
                          <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA] truncate">
                            {g.last_message
                              ? `${g.last_message.sender_name}: ${g.last_message.text}`
                              : tr("Start the conversation")}
                          </p>
                        )}
                        {g.unread_count > 0 && g.is_joined && (
                          <span className="px-1.5 py-0.5 rounded-full bg-brand text-white text-[11px] font-bold shrink-0">
                            {g.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Active Conversation */}
        <section
          className={`lg:col-span-8 flex flex-col min-h-0 bg-[#FBF9F5] dark:bg-[#141417] ${
            mobileShowChat ? "flex" : "hidden lg:flex"
          }`}
        >
          {!activeGroup ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#736B5E]">
              <MessageSquare className="w-10 h-10 text-[#C18B58]/60 mb-3" />
              <p className="text-sm font-medium">{tr("Select a family group chat to open messages")}</p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="px-4 sm:px-5 py-3 border-b border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#16161B] flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="lg:hidden p-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E]"
                    aria-label={tr("Back to groups")}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => activeGroup.is_joined && setInfoOpen(true)}
                    className="min-w-0 text-left group"
                  >
                    <div className="flex items-center gap-2">
                      <h2 className="font-serif text-base sm:text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA] truncate group-hover:text-brand-ink transition-colors">
                        {activeGroup.name}
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          activeGroup.visibility === "PRIVATE"
                            ? "bg-[#2B2B2B]/10 text-[#2B2B2B] dark:bg-white/10 dark:text-[#E4E4E7]"
                            : "bg-[#C18B58]/15 text-[#9C6635] dark:text-[#E5B88B]"
                        }`}
                      >
                        {activeGroup.visibility === "PRIVATE" ? (
                          <Lock className="w-2.5 h-2.5" />
                        ) : (
                          <Globe className="w-2.5 h-2.5" />
                        )}
                        {activeGroup.visibility === "PRIVATE" ? tr("Private") : tr("Public")}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA] truncate">
                      {activeGroup.member_count} {tr("members")}
                      {activeGroup.visibility === "PUBLIC"
                        ? ` · ${tr("All members can add relatives")}`
                        : ` · ${tr("Admin adds relatives")}`}
                    </p>
                  </button>
                </div>

                {activeGroup.is_joined ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen((v) => !v);
                        if (searchOpen) setSearchText("");
                      }}
                      title={tr("Search messages")}
                      className="p-2 rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
                    >
                      <Search className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInfoTab("MEMBERS");
                        setInfoOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                    >
                      {canAddToActiveGroup ? <UserPlus className="w-3.5 h-3.5 text-brand-ink" /> : <Users className="w-3.5 h-3.5 text-brand-ink" />}
                      <span className="hidden sm:inline">{tr("Group Info")}</span>
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Pinned Message Banner (Telegram-style) */}
              {activeGroup.is_joined && pinnedMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const target = pinnedMessages[pinnedCycleIdx % pinnedMessages.length];
                    if (target) scrollToMessage(target.id);
                    setPinnedCycleIdx((i) => (i + 1) % pinnedMessages.length);
                  }}
                  className="px-4 py-2 border-b border-[#EAE3D6] dark:border-[#242429] bg-[#FBF7F0] dark:bg-[#1B1712] flex items-center justify-between gap-3 text-left hover:bg-[#F5EDE0] dark:hover:bg-[#221D16] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Pin className="w-3.5 h-3.5 text-brand-ink shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-brand-ink block">
                        {tr("Pinned Message")} ({pinnedMessages.length})
                      </span>
                      <p className="text-xs text-[#2B2B2B] dark:text-[#FAFAFA] truncate">
                        {pinnedMessages[pinnedCycleIdx % pinnedMessages.length]?.text ||
                          pinnedMessages[pinnedCycleIdx % pinnedMessages.length]?.attachment_name ||
                          tr("Media attachment")}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-brand-ink shrink-0">{tr("Jump")}</span>
                </button>
              )}

              {/* Search Bar */}
              {searchOpen && activeGroup.is_joined && (
                <div className="px-5 py-2 border-b border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#16161B] flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#6B6B6B] dark:text-[#A1A1AA]" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={tr("Search in this group...")}
                    className="flex-1 bg-transparent text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none"
                  />
                  {searchText && (
                    <button type="button" onClick={() => setSearchText("")} className="text-xs text-brand-ink">
                      {tr("Clear")}
                    </button>
                  )}
                </div>
              )}

              {/* Public Group Join Gate */}
              {!activeGroup.is_joined ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-[#C18B58]/15 flex items-center justify-center text-brand-ink">
                    <Globe className="w-8 h-8" />
                  </div>
                  <div className="max-w-sm space-y-1.5">
                    <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {activeGroup.name}
                    </h3>
                    <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                      {activeGroup.description ||
                        tr("This is a public family group. Any member of your family workspace can join and invite relatives.")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={joiningGroupId === activeGroup.id}
                    onClick={() => handleJoinPublicGroup(activeGroup.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand hover:bg-[#AA7747] text-white px-6 py-2.5 text-xs font-semibold shadow-sm disabled:opacity-50"
                  >
                    {joiningGroupId === activeGroup.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    {tr("Join Public Group")}
                  </button>
                </div>
              ) : (
                <>
                  {/* Messages Stream */}
                  <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3">
                    {loadingMessages && messages.length === 0 ? (
                      <div className="flex items-center justify-center py-16 text-xs text-[#736B5E] gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-brand-ink" />
                        <span>{tr("Loading conversation...")}</span>
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-20 text-center text-xs text-[#736B5E]">
                        <MessageSquare className="w-8 h-8 text-[#C18B58]/60 mb-2" />
                        <p>{tr("No messages yet. Say Selam to your family!")}</p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = Boolean(currentUserId && msg.sender_id === currentUserId);
                        const canDelete = isMine || canAdminActiveGroup;
                        const canPin =
                          activeGroup.visibility === "PUBLIC" || canAdminActiveGroup;
                        const mediaSrc = msg.attachment_url ? resolveMediaUrl(msg.attachment_url) : "";
                        const reactionEntries = Object.entries(msg.reactions || {}).filter(
                          ([, users]) => Array.isArray(users) && users.length > 0
                        );

                        return (
                          <div
                            key={msg.id}
                            ref={(el) => {
                              messageRefs.current[msg.id] = el;
                            }}
                            className={`flex flex-col rounded-2xl transition-all ${
                              isMine ? "items-end" : "items-start"
                            }`}
                          >
                            <div
                              className={`group relative max-w-[85%] sm:max-w-[72%] rounded-2xl px-4 py-2.5 shadow-sm border ${
                                isMine
                                  ? "bg-brand text-white border-[#B37D4C] rounded-br-sm"
                                  : "bg-white dark:bg-[#1E1E24] text-[#2B2B2B] dark:text-[#FAFAFA] border-[#EAE3D6] dark:border-[#2C2C34] rounded-bl-sm"
                              }`}
                            >
                              {/* Sender Name & Badges */}
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span
                                  className={`text-[12px] font-bold flex items-center gap-1 ${
                                    isMine ? "text-white/95" : "text-brand-ink"
                                  }`}
                                >
                                  {!isMine && msg.sender_name}
                                  {!isMine && msg.sender_role === "ADMIN" && (
                                    <span className="inline-flex items-center gap-0.5 text-[12px] uppercase px-1.5 py-0.2 rounded bg-[#C18B58]/15 text-brand-ink">
                                      <Crown className="w-2.5 h-2.5" /> {tr("Admin")}
                                    </span>
                                  )}
                                  {msg.is_pinned && (
                                    <span
                                      className={`inline-flex items-center gap-0.5 text-[12px] font-semibold ${
                                        isMine ? "text-white/85" : "text-brand-ink"
                                      }`}
                                    >
                                      <Pin className="w-2.5 h-2.5" /> {tr("Pinned")}
                                    </span>
                                  )}
                                </span>
                              </div>

                              {/* Reply Quote (Clickable) */}
                              {msg.reply_preview && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    msg.reply_preview && scrollToMessage(msg.reply_preview.id)
                                  }
                                  className={`w-full text-left mb-2 pl-2.5 py-1 pr-2 rounded border-l-2 text-[12px] transition-opacity hover:opacity-90 ${
                                    isMine
                                      ? "bg-white/15 border-white/80 text-white"
                                      : "bg-[#FAF6EF] dark:bg-[#141418] border-[#C18B58] text-[#555] dark:text-[#BDBDC5]"
                                  }`}
                                >
                                  <p className="font-semibold truncate">
                                    {msg.reply_preview.sender_name}
                                  </p>
                                  <p className="truncate opacity-85">{msg.reply_preview.text}</p>
                                </button>
                              )}

                              {/* Attachments */}
                              {mediaSrc && msg.attachment_type === "IMAGE" && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxUrl(mediaSrc)}
                                  className="block mb-2 rounded-xl overflow-hidden max-w-xs border border-black/10"
                                >
                                  <img
                                    src={mediaSrc}
                                    alt={msg.attachment_name || "Photo"}
                                    className="max-h-64 w-auto object-cover"
                                  />
                                </button>
                              )}

                              {mediaSrc && msg.attachment_type === "VIDEO" && (
                                <video
                                  controls
                                  src={mediaSrc}
                                  className="mb-2 rounded-xl max-h-64 max-w-xs border border-black/10"
                                />
                              )}

                              {mediaSrc && msg.attachment_type === "AUDIO" && (
                                <div className="mb-2">
                                  <audio controls src={mediaSrc} className="max-w-xs h-9" />
                                </div>
                              )}

                              {mediaSrc && msg.attachment_type === "DOCUMENT" && (
                                <a
                                  href={mediaSrc}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={`mb-2 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border ${
                                    isMine
                                      ? "bg-white/15 border-white/30 text-white"
                                      : "bg-[#FAF6EF] dark:bg-[#141418] border-[#EAE3D6] dark:border-[#2C2C34] text-[#2B2B2B] dark:text-[#FAFAFA]"
                                  }`}
                                >
                                  <FileText className="w-4 h-4 shrink-0" />
                                  <span className="truncate max-w-[180px]">{msg.attachment_name}</span>
                                  {msg.attachment_size > 0 && (
                                    <span className="opacity-75 text-[11px]">
                                      {formatBytes(msg.attachment_size)}
                                    </span>
                                  )}
                                </a>
                              )}

                              {/* Message Body */}
                              {msg.text && (
                                <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.text}
                                </p>
                              )}

                              {/* Reaction Pills */}
                              {reactionEntries.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {reactionEntries.map(([emoji, users]) => {
                                    const reacted = Boolean(currentUserId && users.includes(currentUserId));
                                    return (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => handleToggleReaction(msg.id, emoji)}
                                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium border transition ${
                                          reacted
                                            ? isMine
                                              ? "bg-white text-[#9C6635] border-white"
                                              : "bg-[#C18B58]/20 text-[#9C6635] dark:text-[#E5B88B] border-[#C18B58]"
                                            : isMine
                                            ? "bg-white/15 text-white border-white/25"
                                            : "bg-[#FAF6EF] dark:bg-[#141418] text-[#555] dark:text-[#DDD] border-[#EAE3D6] dark:border-[#2C2C34]"
                                        }`}
                                      >
                                        <span>{emoji}</span>
                                        <span>{users.length}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Timestamp & Quick Actions */}
                              <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[11px] opacity-80">
                                {msg.edited_at && <span>{tr("edited")}</span>}
                                <span>{formatClock(msg.created_at)}</span>

                                <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-1 ml-1">
                                  <div className="relative">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenPickerForId((prev) => (prev === msg.id ? null : msg.id))
                                      }
                                      title={tr("React")}
                                      className="p-0.5 hover:scale-110"
                                    >
                                      <Smile className="w-3.5 h-3.5" />
                                    </button>
                                    {openPickerForId === msg.id && (
                                      <div
                                        className={`absolute bottom-6 ${
                                          isMine ? "right-0" : "left-0"
                                        } z-20 flex items-center gap-1 rounded-full border border-[#EAE3D6] dark:border-[#2C2C34] bg-white dark:bg-[#18181D] px-2 py-1 shadow-lg`}
                                      >
                                        {QUICK_REACTIONS.map((emoji) => (
                                          <button
                                            key={emoji}
                                            type="button"
                                            onClick={() => handleToggleReaction(msg.id, emoji)}
                                            className="hover:scale-125 transition-transform px-0.5 text-sm"
                                          >
                                            {emoji}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTarget(msg);
                                      setEditingMessageId(null);
                                    }}
                                    title={tr("Reply")}
                                    className="p-0.5 hover:scale-110"
                                  >
                                    <Reply className="w-3 h-3" />
                                  </button>

                                  {msg.text && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopyMessage(msg)}
                                      title={tr("Copy")}
                                      className="p-0.5 hover:scale-110"
                                    >
                                      {copiedId === msg.id ? (
                                        <Check className="w-3 h-3" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}

                                  {canPin && (
                                    <button
                                      type="button"
                                      onClick={() => handleTogglePin(msg.id)}
                                      title={msg.is_pinned ? tr("Unpin") : tr("Pin")}
                                      className="p-0.5 hover:scale-110"
                                    >
                                      {msg.is_pinned ? (
                                        <PinOff className="w-3 h-3" />
                                      ) : (
                                        <Pin className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}

                                  {isMine && msg.text && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMessageId(msg.id);
                                        setComposerText(msg.text);
                                        setReplyTarget(null);
                                      }}
                                      title={tr("Edit")}
                                      className="p-0.5 hover:scale-110"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}

                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteMessage(msg.id)}
                                      title={tr("Delete")}
                                      className="p-0.5 hover:scale-110"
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

                  {/* Reply / Edit / File Pending Bar */}
                  {(replyTarget || editingMessageId || selectedFile) && (
                    <div className="px-4 py-2 border-t border-[#EAE3D6] dark:border-[#242429] bg-[#FAF6EF] dark:bg-[#19191F] flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        {editingMessageId ? (
                          <span className="font-semibold text-brand-ink">{tr("Editing message")}</span>
                        ) : replyTarget ? (
                          <span className="truncate block text-[#736B5E] dark:text-[#A1A1AA]">
                            <strong className="text-brand-ink">{tr("Replying to")} {replyTarget.sender_name}:</strong>{" "}
                            {replyTarget.text || replyTarget.attachment_name}
                          </span>
                        ) : selectedFile ? (
                          <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA] truncate block">
                            {tr("Attachment ready:")} {selectedFile.name} ({formatBytes(selectedFile.size)})
                          </span>
                        ) : null}
                      </div>
                      <button aria-label={tr("Close")}
                        type="button"
                        onClick={() => {
                          setReplyTarget(null);
                          setEditingMessageId(null);
                          setSelectedFile(null);
                          if (editingMessageId) setComposerText("");
                        }}
                        className="p-1 text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Message Composer + Voice Recorder */}
                  <form
                    onSubmit={(e) => handleSendMessage(e)}
                    className="px-4 py-3 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#16161B] flex items-center gap-2"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      accept="image/*,video/*,audio/*,.pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        if (f) setSelectedFile(f);
                        e.target.value = "";
                      }}
                    />

                    {isRecording ? (
                      <div className="flex-1 flex items-center justify-between rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/20 px-4 py-2 text-xs">
                        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-semibold">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                          <span>{tr("Recording voice note...")} {formatDuration(recordSeconds)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => stopVoiceRecording(false)}
                            className="px-2.5 py-1 rounded-lg text-[#736B5E] hover:text-red-600 font-medium"
                          >
                            {tr("Cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={() => stopVoiceRecording(true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1 text-white font-semibold hover:bg-[#AA7747]"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            {tr("Send Voice")}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          title={tr("Attach photo, video, audio, or document")}
                          className="p-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E] hover:text-brand-ink shrink-0"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>

                        <input
                          type="text"
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          placeholder={tr("Write a message to your family...")}
                          className="flex-1 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1E1E24] px-4 py-2 text-sm text-[#2B2B2B] dark:text-[#FAFAFA] focus:outline-none focus:border-[#C18B58]"
                        />

                        {!composerText.trim() && !selectedFile && !editingMessageId ? (
                          <button
                            type="button"
                            onClick={startVoiceRecording}
                            title={tr("Record voice note")}
                            className="p-2.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E] hover:text-brand-ink hover:border-[#C18B58] shrink-0"
                          >
                            <Mic className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="submit"
                            disabled={sending}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-brand hover:bg-[#AA7747] disabled:opacity-50 text-white px-4 py-2 text-xs font-semibold shrink-0"
                          >
                            {sending ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : editingMessageId ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Send className="w-4 h-4" />
                            )}
                            <span className="hidden sm:inline">
                              {editingMessageId ? tr("Save") : tr("Send")}
                            </span>
                          </button>
                        )}
                      </>
                    )}
                  </form>
                </>
              )}
            </>
          )}
        </section>
      </div>

      {/* TELEGRAM-STYLE GROUP INFO, MEMBERS, SHARED MEDIA & SETTINGS DRAWER */}
      {infoOpen && activeGroup && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md h-full bg-white dark:bg-[#16161B] border-l border-[#EAE3D6] dark:border-[#242429] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-[#EAE3D6] dark:border-[#242429] flex items-center justify-between">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {activeGroup.name}
                </h3>
                <p className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                  {activeGroup.visibility === "PRIVATE"
                    ? tr("Private Group · Creator/Admin adds members")
                    : tr("Public Group · Anyone can join or add relatives")}
                </p>
              </div>
              <button aria-label={tr("Close")}
                type="button"
                onClick={() => setInfoOpen(false)}
                className="p-1.5 rounded-lg text-[#6B6B6B] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1E1E24]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Info Tabs */}
            <div className="grid grid-cols-4 border-b border-[#EAE3D6] dark:border-[#242429] text-[12px] font-semibold">
              {[
                { id: "MEMBERS", label: `${tr("Members")} (${groupMembers.length})` },
                { id: "MEDIA", label: `${tr("Media")} (${sharedMediaMessages.length})` },
                { id: "FILES", label: `${tr("Files")} (${sharedFileMessages.length})` },
                ...(canAdminActiveGroup ? [{ id: "SETTINGS", label: tr("Settings") }] : []),
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInfoTab(tab.id as any)}
                  className={`py-2.5 px-2 text-center border-b-2 transition-colors ${
                    infoTab === tab.id
                      ? "border-[#C18B58] text-brand-ink"
                      : "border-transparent text-[#736B5E] dark:text-[#A1A1AA]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {infoTab === "MEMBERS" && (
                <>
                  {/* Add Relatives (Available to ALL group members in Public groups, Admin-only in Private groups) */}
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
                                <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] truncate">{r.family_role}</p>
                              </div>
                              <button
                                type="button"
                                disabled={memberActionId === r.user_id}
                                onClick={() => handleAddMemberToGroup(r.user_id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand text-white text-[12px] font-semibold hover:bg-[#AA7747] disabled:opacity-50"
                              >
                                <UserPlus className="w-3 h-3" /> {tr("Add")}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Current Members */}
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
                            <div className="w-8 h-8 rounded-full bg-[#C18B58]/20 text-[#9C6635] dark:text-[#E5B88B] flex items-center justify-center text-xs font-bold shrink-0">
                              {getInitials(m.full_name)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate flex items-center gap-1.5">
                                {m.full_name}
                                {m.role === "ADMIN" && (
                                  <span className="inline-flex items-center gap-0.5 text-[11px] px-1.5 py-0.5 rounded bg-[#C18B58]/15 text-brand-ink">
                                    <Crown className="w-2.5 h-2.5" /> {tr("Group Admin")}
                                  </span>
                                )}
                              </p>
                              <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA] truncate">
                                {m.family_role} · {m.email}
                              </p>
                            </div>
                          </div>

                          {canAdminActiveGroup && m.user_id !== currentUserId && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={memberActionId === m.id}
                                onClick={() => handleToggleMemberRole(m)}
                                title={m.role === "ADMIN" ? tr("Demote to Member") : tr("Make Group Admin")}
                                className="p-1.5 rounded-lg border border-[#EAE3D6] dark:border-[#242429] text-[#736B5E] hover:text-brand-ink"
                              >
                                <Shield className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={memberActionId === m.id}
                                onClick={() => handleRemoveMember(m)}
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

              {infoTab === "MEDIA" && (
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
                            onClick={() => setLightboxUrl(src)}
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

              {infoTab === "FILES" && (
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
                            <Mic className="w-4 h-4 text-brand-ink shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-brand-ink shrink-0" />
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

              {infoTab === "SETTINGS" && canAdminActiveGroup && (
                <form onSubmit={handleSaveGroupDetails} className="space-y-4 text-xs">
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
                                <Globe className="w-3.5 h-3.5 text-brand-ink" />
                              ) : (
                                <Lock className="w-3.5 h-3.5 text-brand-ink" />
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
                        onClick={handleDeleteGroup}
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
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand text-white font-semibold hover:bg-[#AA7747] disabled:opacity-50"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      {savingGroup ? tr("Saving...") : tr("Save Changes")}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CREATE NEW GROUP MODAL (Public or Private for Everyone) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#18181D] border border-[#EAE3D6] dark:border-[#242429] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EAE3D6] dark:border-[#242429] flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Create Family Chat Group")}
              </h3>
              <button aria-label={tr("Close")} type="button" onClick={() => setCreateOpen(false)} className="text-[#6B6B6B] dark:text-[#A1A1AA]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">{tr("Group Name *")}</label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder={tr("e.g. Meskel Reunion Planning")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1E1E24] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1.5">{tr("Group Privacy & Member Permissions *")}</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setNewGroupVisibility("PUBLIC")}
                    className={`p-3 rounded-xl border text-left transition ${
                      newGroupVisibility === "PUBLIC"
                        ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17]"
                        : "border-[#EAE3D6] dark:border-[#242429]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      <Globe className="w-3.5 h-3.5 text-brand-ink" />
                      {tr("Public Group")}
                    </div>
                    <p className="mt-1 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Everyone in the group can add each other and join freely.")}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewGroupVisibility("PRIVATE")}
                    className={`p-3 rounded-xl border text-left transition ${
                      newGroupVisibility === "PRIVATE"
                        ? "border-[#C18B58] bg-[#FAF5EE] dark:bg-[#241E17]"
                        : "border-[#EAE3D6] dark:border-[#242429]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      <Lock className="w-3.5 h-3.5 text-brand-ink" />
                      {tr("Private Group")}
                    </div>
                    <p className="mt-1 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {tr("Only you (the group creator & admin) can add or remove members.")}
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">{tr("Description")}</label>
                <textarea
                  rows={2}
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder={tr("Optional purpose for this circle")}
                  className="w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1E1E24] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold mb-2">{tr("Add Initial Relatives (Optional)")}</label>
                <div className="max-h-40 overflow-y-auto space-y-1.5 border border-[#EAE3D6] dark:border-[#242429] rounded-xl p-2">
                  {familyRoster
                    .filter((r) => r.user_id !== currentUserId)
                    .map((r) => {
                      const checked = newGroupMemberIds.includes(r.user_id);
                      return (
                        <label
                          key={r.user_id}
                          className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#FAF8F5] dark:hover:bg-[#222229] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setNewGroupMemberIds((prev) =>
                                e.target.checked ? [...prev, r.user_id] : prev.filter((id) => id !== r.user_id)
                              )
                            }
                          />
                          <span className="truncate">{r.full_name}</span>
                          <span className="ml-auto text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">{r.family_role}</span>
                        </label>
                      );
                    })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="px-5 py-2 rounded-xl bg-brand text-white font-semibold hover:bg-[#AA7747] disabled:opacity-50"
                >
                  {creatingGroup ? tr("Creating...") : tr("Create Group")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PHOTO LIGHTBOX */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <img
            src={lightboxUrl}
            alt="Shared attachment"
            className="max-h-[90vh] max-w-[90vw] rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
