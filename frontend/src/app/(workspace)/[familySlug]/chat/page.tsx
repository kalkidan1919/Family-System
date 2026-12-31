"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BellOff,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Globe,
  Info,
  Loader2,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Send,
  Settings2,
  Smile,
  Square,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useWorkspaceAccess } from "@/contexts/WorkspaceAccessContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/contexts/ConfirmContext";
import {
  ChatGroup,
  ChatLeftTab,
  ChatMember,
  ChatMessage,
  FamilyRosterItem,
  QUICK_REACTIONS,
  formatBytes,
  formatClock,
  formatDateDivider,
  formatDuration,
  formatListTimestamp,
  getInitials,
} from "@/components/chat/types";
import { VoiceMessagePlayer } from "@/components/chat/VoiceMessagePlayer";
import { CreateGroupWizardModal } from "@/components/chat/CreateGroupWizardModal";
import { GroupInfoDrawer } from "@/components/chat/GroupInfoDrawer";

const COMPOSER_EMOJIS = ["❤️", "🙏", "😊", "🎉", "👏", "✨", "☕", "📸"];

export default function FamilyGroupChatPage() {
  const params = useParams<{ familySlug: string }>();
  const familySlug = params.familySlug;
  const access = useWorkspaceAccess();
  const { tr, language } = useLanguage();
  const confirm = useConfirm();

  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [currentUserName, setCurrentUserName] = useState<string>("");
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [groups, setGroups] = useState<ChatGroup[]>([]);
  const [canCreateGroup, setCanCreateGroup] = useState(true);
  const [familyRoster, setFamilyRoster] = useState<FamilyRosterItem[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>("");
  const [leftTab, setLeftTab] = useState<ChatLeftTab>("ALL");
  const [groupFilterText, setGroupFilterText] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [chatOptionsOpen, setChatOptionsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [startingDmUserId, setStartingDmUserId] = useState<string | null>(null);

  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prevLastReadAt, setPrevLastReadAt] = useState<string | null>(null);
  const [groupMembers, setGroupMembers] = useState<ChatMember[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [composerText, setComposerText] = useState("");
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [joiningGroupId, setJoiningGroupId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openMenuForId, setOpenMenuForId] = useState<string | null>(null);
  const [pinnedCycleIdx, setPinnedCycleIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [maximizePendingOpen, setMaximizePendingOpen] = useState(false);

  // Voice Note Recorder
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Group Info Drawer State
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<"MEMBERS" | "MEDIA" | "FILES" | "SETTINGS">("MEMBERS");
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupDesc, setEditGroupDesc] = useState("");
  const [editGroupVisibility, setEditGroupVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);
  const [memberActionId, setMemberActionId] = useState<string | null>(null);
  const [memberSearchText, setMemberSearchText] = useState("");

  // Multi-Step Create Group Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const groupsRef = useRef<ChatGroup[]>(groups);
  groupsRef.current = groups;
  const infoOpenRef = useRef<boolean>(infoOpen);
  infoOpenRef.current = infoOpen;

  useEffect(() => {
    if (!selectedFile) {
      setPendingPreviewUrl(null);
      setMaximizePendingOpen(false);
      return;
    }
    if (selectedFile.type.startsWith("image/") || selectedFile.type.startsWith("video/")) {
      const url = URL.createObjectURL(selectedFile);
      setPendingPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPendingPreviewUrl(null);
  }, [selectedFile]);

  const scrollToLatest = () => {
    const list = messagesEndRef.current?.closest(".overflow-y-auto");
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("kinkeep_user");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.id) setCurrentUserId(String(parsed.id));
        if (parsed?.full_name) setCurrentUserName(String(parsed.full_name));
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
        const uid = String(res.data.current_user_id);
        setCurrentUserId(uid);
        const meInRoster = (res.data.family_roster || []).find((r) => r.user_id === uid);
        if (meInRoster?.full_name) setCurrentUserName(meInRoster.full_name);
      }

      const list = res.data.groups || [];
      setGroups(list);
      setCanCreateGroup(res.data.can_create_group !== false);
      setFamilyRoster(res.data.family_roster || []);

      setActiveGroupId((prev) => {
        if (preserveSelection && prev && list.some((g) => g.id === prev)) return prev;
        return list.find((g) => !g.is_archived)?.id || list[0]?.id || "";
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
        const metaPrev = (msgRes as unknown as { meta?: { previous_last_read_at?: string | null } }).meta?.previous_last_read_at;
        if (scrollToEnd) {
          setPrevLastReadAt(metaPrev || null);
          setTimeout(() => scrollToLatest(), 60);
        }
        setGroups((prev) =>
          prev.map((g) => (g.id === groupId && g.unread_count !== 0 ? { ...g, unread_count: 0 } : g))
        );
      }
      if (detailRes.success && detailRes.data) {
        setGroupMembers(detailRes.data.members || []);
        if (!infoOpenRef.current) {
          setEditGroupName(detailRes.data.group.name);
          setEditGroupDesc(detailRes.data.group.description || "");
          setEditGroupVisibility(detailRes.data.group.visibility || "PUBLIC");
        }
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
    setMoreMenuOpen(false);
    setOpenMenuForId(null);
    loadActiveGroupData(activeGroupId, searchText, true);
  }, [activeGroupId, searchText, loadActiveGroupData]);

  // Background poll every 4 seconds while tab is visible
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
    !activeGroup?.is_direct &&
      (activeGroup?.is_group_admin || access.isOwner || access.roleCode === "FAMILY_ADMIN")
  );

  const canAddToActiveGroup = Boolean(
    !activeGroup?.is_direct &&
      (activeGroup?.can_add_members ||
        (activeGroup?.visibility === "PUBLIC" && activeGroup?.is_joined) ||
        canAdminActiveGroup)
  );

  const archivedCount = useMemo(
    () => groups.filter((g) => Boolean(g.is_archived)).length,
    [groups]
  );

  const memberAvatarMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of familyRoster) {
      if (r.avatar_url) map[r.user_id] = r.avatar_url;
    }
    for (const m of groupMembers) {
      if (m.avatar_url) map[m.user_id] = m.avatar_url;
    }
    return map;
  }, [familyRoster, groupMembers]);

  const filteredGroups = useMemo(() => {
    const q = groupFilterText.trim().toLowerCase();
    return groups.filter((g) => {
      if (leftTab === "DISCOVER") {
        if (g.is_direct || g.visibility !== "PUBLIC") return false;
      } else {
        if (showArchived) {
          if (!g.is_archived) return false;
        } else if (g.is_archived) {
          return false;
        }
        if (leftTab === "GROUPS" && g.is_direct) return false;
        if (leftTab === "DM" && !g.is_direct) return false;
      }
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        (g.description || "").toLowerCase().includes(q) ||
        (g.last_message?.text || "").toLowerCase().includes(q)
      );
    });
  }, [groups, groupFilterText, leftTab, showArchived]);

  const contactItems = useMemo(() => {
    const q = groupFilterText.trim().toLowerCase();
    return familyRoster.filter(
      (r) =>
        r.user_id !== currentUserId &&
        (!q ||
          r.full_name.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.family_role.toLowerCase().includes(q))
    );
  }, [familyRoster, currentUserId, groupFilterText]);

  const nonMemberRelatives = useMemo(() => {
    const memberIds = new Set(groupMembers.map((m) => m.user_id));
    const q = memberSearchText.trim().toLowerCase();
    return familyRoster.filter(
      (r) =>
        !memberIds.has(r.user_id) &&
        (!q || r.full_name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q))
    );
  }, [familyRoster, groupMembers, memberSearchText]);

  const pinnedMessages = useMemo(() => messages.filter((m) => Boolean(m.is_pinned)), [messages]);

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

  const firstUnreadMessageId = useMemo(() => {
    if (!prevLastReadAt) return null;
    const prevMs = new Date(prevLastReadAt).getTime();
    if (!Number.isFinite(prevMs)) return null;
    const first = messages.find(
      (m) =>
        new Date(m.created_at).getTime() > prevMs &&
        m.sender_id &&
        m.sender_id !== currentUserId
    );
    return first?.id || null;
  }, [messages, prevLastReadAt, currentUserId]);

  const scrollToMessage = (messageId: string) => {
    const el = messageRefs.current[messageId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-[#C18B58]");
      setTimeout(() => el.classList.remove("ring-2", "ring-[#C18B58]"), 1400);
    }
  };

  const handleStartDirectMessage = async (userId: string) => {
    setStartingDmUserId(userId);
    setErrorMsg(null);
    const res = await apiRequest<ChatGroup>(`/api/v1/families/by-slug/${familySlug}/chat/direct/`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId }),
    });
    setStartingDmUserId(null);
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Could not start direct message."));
      return;
    }
    await loadGroups(false);
    setShowArchived(false);
    setLeftTab("DM");
    setActiveGroupId(res.data.id);
    setMobileShowChat(true);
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

  const handleTogglePreference = async (
    field: "is_pinned" | "is_muted" | "is_archived",
    value: boolean
  ) => {
    if (!activeGroupId) return;
    const res = await apiRequest<ChatGroup>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/preferences/`,
      {
        method: "PATCH",
        body: JSON.stringify({ [field]: value }),
      }
    );
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Could not update conversation preference."));
      return;
    }
    await loadGroups(true);
    setMoreMenuOpen(false);
  };

  const handleMarkAllRead = async () => {
    setChatOptionsOpen(false);
    const res = await apiRequest(`/api/v1/families/by-slug/${familySlug}/chat/mark-read-all/`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (res.success) {
      setGroups((prev) => prev.map((g) => ({ ...g, unread_count: 0 })));
    }
  };

  const handleSendMessage = async (e?: React.FormEvent, directFile?: File) => {
    if (e) e.preventDefault();
    const fileToSend = directFile || selectedFile;
    if (!activeGroupId || sending || !activeGroup?.is_joined) return;
    const text = composerText.trim();
    if (!text && !fileToSend) return;

    setErrorMsg(null);
    setSending(true);
    setComposerEmojiOpen(false);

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
    setPrevLastReadAt(null);
    loadGroups(true);
    setTimeout(() => scrollToLatest(), 50);
  };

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
    setOpenMenuForId(null);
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
    setOpenMenuForId(null);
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
    setOpenMenuForId(null);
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
    setOpenMenuForId(null);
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

  const handleUploadGroupAvatar = async (file: File) => {
    if (!activeGroupId) return;
    setUploadingGroupAvatar(true);
    setAvatarNotice(null);
    setErrorMsg(null);
    const fd = new FormData();
    fd.append("avatar", file);
    const res = await apiRequest<ChatGroup>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/`,
      { method: "PATCH", body: fd }
    );
    setUploadingGroupAvatar(false);
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Failed to upload group photo."));
      return;
    }
    setGroups((prev) => prev.map((g) => (g.id === res.data!.id ? { ...g, ...res.data! } : g)));
    setAvatarNotice(tr("Group photo uploaded."));
    window.setTimeout(() => setAvatarNotice(null), 4000);
    await loadGroups(true);
  };

  const handleRemoveGroupAvatar = async () => {
    if (!activeGroupId) return;
    setUploadingGroupAvatar(true);
    setAvatarNotice(null);
    setErrorMsg(null);
    const res = await apiRequest<ChatGroup>(
      `/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroupId}/`,
      { method: "PATCH", body: JSON.stringify({ remove_avatar: true }) }
    );
    setUploadingGroupAvatar(false);
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Failed to remove group photo."));
      return;
    }
    setGroups((prev) => prev.map((g) => (g.id === res.data!.id ? { ...g, ...res.data! } : g)));
    setAvatarNotice(tr("Group photo removed."));
    window.setTimeout(() => setAvatarNotice(null), 4000);
    await loadGroups(true);
  };

  const handleSaveGroupDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupId || !editGroupName.trim()) return;
    setSavingGroup(true);
    const res = await apiRequest<ChatGroup>(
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
    if (res.data) {
      setGroups((prev) => prev.map((g) => (g.id === res.data!.id ? { ...g, ...res.data! } : g)));
    }
    await loadGroups(true);
  };

  const handleDeleteGroup = async () => {
    if (!activeGroup || activeGroup.is_default || activeGroup.is_direct) return;
    if (
      !(await confirm({
        message: tr("Archive and remove this chat group?"),
        title: tr("Remove this chat group?"),
        confirmLabel: tr("Remove group"),
        danger: true,
      }))
    ) {
      return;
    }
    const res = await apiRequest(`/api/v1/families/by-slug/${familySlug}/chat/groups/${activeGroup.id}/`, {
      method: "DELETE",
    });
    if (!res.success) {
      setErrorMsg(tr(res.error?.message || "Could not archive group."));
      return;
    }
    setInfoOpen(false);
    await loadGroups(false);
  };

  const handleCreateGroupWizardSubmit = async (payload: {
    name: string;
    description: string;
    visibility: "PUBLIC" | "PRIVATE";
    memberIds: string[];
    avatarFile: File | null;
  }): Promise<boolean> => {
    setCreatingGroup(true);
    setErrorMsg(null);

    let res;
    if (payload.avatarFile) {
      const fd = new FormData();
      fd.append("name", payload.name);
      fd.append("description", payload.description);
      fd.append("visibility", payload.visibility);
      fd.append("member_ids", JSON.stringify(payload.memberIds));
      fd.append("avatar", payload.avatarFile);
      res = await apiRequest<ChatGroup>(`/api/v1/families/by-slug/${familySlug}/chat/groups/`, {
        method: "POST",
        body: fd,
      });
    } else {
      res = await apiRequest<ChatGroup>(`/api/v1/families/by-slug/${familySlug}/chat/groups/`, {
        method: "POST",
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          visibility: payload.visibility,
          member_ids: payload.memberIds,
        }),
      });
    }

    setCreatingGroup(false);
    if (!res.success || !res.data) {
      setErrorMsg(tr(res.error?.message || "Failed to create chat group."));
      return false;
    }

    setCreateOpen(false);
    setShowArchived(false);
    setLeftTab("GROUPS");
    await loadGroups(false);
    setActiveGroupId(res.data.id);
    setMobileShowChat(true);
    return true;
  };

  const listSectionLabel =
    leftTab === "GROUPS"
      ? tr("YOUR GROUPS")
      : leftTab === "DM"
      ? tr("PRIVATE CHATS")
      : leftTab === "CONTACTS"
      ? tr("FAMILY MEMBERS")
      : leftTab === "DISCOVER"
      ? tr("AVAILABLE GROUPS")
      : showArchived
      ? tr("ARCHIVED CHATS")
      : tr("RECENT CONVERSATIONS");

  const familyHeaderEyebrow = `${(access.familyName || familySlug || "FAMILY").toUpperCase()} / ${tr("MESSAGING")}`;
  const firstUserName = (currentUserName || "").split(" ")[0] || tr("You");

  const renderGroupAvatar = (g: ChatGroup, sizeClass = "w-10 h-10") => {
    const src = g.avatar_url ? resolveMediaUrl(g.avatar_url) : "";
    if (src) {
      return (
        <div
          className={`${sizeClass} rounded-xl overflow-hidden border border-[#DFD4C4] dark:border-[#2E2A25] shrink-0`}
        >
          <img src={src} alt={g.name} className="w-full h-full object-cover" />
        </div>
      );
    }
    return (
      <div
        className={`${sizeClass} rounded-xl flex items-center justify-center text-xs font-bold shrink-0 border ${
          g.is_default
            ? "bg-[#EFE4D4] dark:bg-[#2A2016] text-[#8E5B2D] dark:text-[#E5B88B] border-[#DECBB3] dark:border-[#493727]"
            : g.is_direct
            ? "bg-[#EAE3D6] dark:bg-[#222228] text-[#2B2B2B] dark:text-[#FAFAFA] border-[#DDD2C2] dark:border-[#2F2F37]"
            : "bg-[#EFE9DF] dark:bg-[#201E1B] text-[#5C4B3B] dark:text-[#E4D7C5] border-[#DFD4C4] dark:border-[#2F2B26]"
        }`}
      >
        {g.is_default ? <Users className="w-4 h-4" /> : getInitials(g.name)}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-2 text-xs text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            aria-label={tr("Close")}
            type="button"
            onClick={() => setErrorMsg(null)}
            className="hover:opacity-70"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Figma Two-Column Family Chat Workspace (Preserves Adera Sidebar, TopBar, Theme, Language & Ask AI) */}
      <div className="relative grid grid-cols-1 lg:grid-cols-12 h-[calc(100dvh-150px)] min-h-[500px] rounded-2xl border border-[#E5DDD0] dark:border-[#24211D] bg-[#FAF6F0] dark:bg-[#121110] shadow-sm overflow-hidden">
        {/* LEFT PANE: Header, Search, 5 Tabs, Conversations / Contacts / Discover */}
        <aside
          className={`lg:col-span-4 border-r border-[#E5DDD0] dark:border-[#24211D] flex flex-col bg-[#FBF9F5] dark:bg-[#141312] min-h-0 ${
            mobileShowChat ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="px-4 pt-4 pb-3 border-b border-[#EAE2D6] dark:border-[#24211D] space-y-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8E775F] dark:text-[#C59B70] truncate">
                {familyHeaderEyebrow}
              </p>
              <h1 className="font-serif text-2xl font-bold text-[#181716] dark:text-[#FAFAFA] leading-tight mt-0.5">
                {tr("Family Chat")}
              </h1>
            </div>

            {/* Search Conversations or People */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#736B5E] dark:text-[#9898A4] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={groupFilterText}
                onChange={(e) => setGroupFilterText(e.target.value)}
                placeholder={tr("Search conversations or people")}
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5DDD0] dark:border-[#2A2622] bg-[#F5EFE6]/70 dark:bg-[#1B1917] text-xs text-[#181716] dark:text-[#FAFAFA] placeholder:text-[#8B8275] dark:placeholder:text-[#7E7E8A] focus:outline-none focus:border-[#C18B58]"
              />
            </div>

            {/* 5 Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: tr("All Chats") },
                  { id: "GROUPS", label: tr("Family Groups") },
                  { id: "DM", label: tr("Direct Messages") },
                  { id: "CONTACTS", label: tr("Contacts") },
                  { id: "DISCOVER", label: tr("Discover Groups") },
                ] as { id: ChatLeftTab; label: string }[]
              ).map((tab) => {
                const active = leftTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setLeftTab(tab.id);
                      if (tab.id === "DISCOVER") setShowArchived(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors border ${
                      active
                        ? "bg-[#EFE4D4] dark:bg-[#2B2016] border-[#C18B58] text-[#181716] dark:text-[#FAFAFA]"
                        : "bg-transparent border-transparent text-[#6A635A] dark:text-[#A1A1AA] hover:bg-[#EFE9DF]/60 dark:hover:bg-[#1E1C1A]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subheader Row */}
          <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-[#EFE8DC]/70 dark:border-[#211F1B]">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#7D7469] dark:text-[#8F8F9B]">
              {listSectionLabel}
            </span>
            {canCreateGroup && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCD0BF] dark:border-[#342E27] bg-white dark:bg-[#1C1A17] text-[11px] font-semibold text-[#181716] dark:text-[#FAFAFA] hover:border-[#C18B58] transition-colors"
              >
                <Plus className="w-3 h-3 text-[#C18B58]" />
                <span>{tr("Create Group")}</span>
              </button>
            )}
          </div>

          {/* Left Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1">
            {loadingGroups ? (
              <div className="flex items-center justify-center py-14 text-xs text-[#736B5E] gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
                <span>{tr("Loading chats...")}</span>
              </div>
            ) : leftTab === "CONTACTS" ? (
              <div className="space-y-1.5">
                {contactItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#736B5E] dark:text-[#9898A4]">
                    {tr("No other family members found yet.")}
                  </div>
                ) : (
                  contactItems.map((person) => (
                    <div
                      key={person.user_id}
                      className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border border-transparent hover:border-[#E5DDD0] dark:hover:border-[#2A2622] hover:bg-white dark:hover:bg-[#1A1816] transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-full overflow-hidden bg-[#EFE4D4] dark:bg-[#2A2016] text-[#8E5B2D] dark:text-[#E5B88B] flex items-center justify-center text-xs font-bold shrink-0">
                          {person.avatar_url ? (
                            <img
                              src={resolveMediaUrl(person.avatar_url)}
                              alt={person.full_name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            getInitials(person.full_name)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#181716] dark:text-[#FAFAFA] truncate">
                            {person.full_name}
                          </p>
                          <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] truncate">
                            {tr(person.family_role)} · {tr("Presence not shared")}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={startingDmUserId === person.user_id}
                        onClick={() => handleStartDirectMessage(person.user_id)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#8E5B2D] dark:text-[#E5B88B] hover:bg-[#EFE4D4]/70 dark:hover:bg-[#2A2016] transition shrink-0"
                      >
                        {startingDmUserId === person.user_id ? "..." : tr("Message")}
                      </button>
                    </div>
                  ))
                )}

                <div className="mt-3 mx-1 p-3 rounded-xl border border-[#EAE2D6] dark:border-[#26231E] bg-[#F5EFE6]/70 dark:bg-[#191714] text-[11px] text-[#6A635A] dark:text-[#9898A4] space-y-1">
                  <p>{tr("Presence is only shown when available and shared.")}</p>
                  <p className="font-semibold text-[#8E5B2D] dark:text-[#E5B88B]">
                    {tr("Presence privacy")}
                  </p>
                </div>
              </div>
            ) : filteredGroups.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-xs text-[#736B5E] dark:text-[#9898A4]">
                  {leftTab === "DISCOVER"
                    ? tr("No matching groups")
                    : showArchived
                    ? tr("No archived chats yet.")
                    : tr("No conversations found.")}
                </p>
                {groupFilterText && (
                  <button
                    type="button"
                    onClick={() => setGroupFilterText("")}
                    className="px-3 py-1.5 rounded-lg bg-[#C18B58] text-white text-[11px] font-semibold"
                  >
                    {tr("Show all groups")}
                  </button>
                )}
              </div>
            ) : (
              filteredGroups.map((g) => {
                const isActive = g.id === activeGroupId;
                const statusPieces: string[] = [];
                if (g.is_direct) {
                  statusPieces.push(tr("Direct message"));
                } else if (g.is_default) {
                  statusPieces.push(tr("Group"));
                } else if (g.visibility === "PRIVATE") {
                  statusPieces.push(tr("Private group"));
                } else {
                  statusPieces.push(tr("Public group"));
                }
                if (g.is_pinned) statusPieces.push(tr("Pinned"));
                if (g.is_muted) statusPieces.push(tr("Muted"));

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
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-start gap-3 cursor-pointer border ${
                      isActive
                        ? "bg-[#EFE4D4] dark:bg-[#271E16] border-[#C18B58]/60"
                        : "border-transparent hover:bg-[#F3ECE1]/80 dark:hover:bg-[#1B1917]"
                    }`}
                  >
                    {renderGroupAvatar(g, "w-10 h-10")}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold text-[#181716] dark:text-[#FAFAFA] truncate">
                          {g.name}
                        </p>
                        <span className="text-[11px] text-[#736B5E] dark:text-[#9898A4] shrink-0">
                          {g.last_message ? formatListTimestamp(g.last_message.created_at, tr) : ""}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#84786A] dark:text-[#A1A1AA] truncate">
                        {statusPieces.join(" · ")}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        {!g.is_joined && g.visibility === "PUBLIC" ? (
                          <span className="text-[11px] font-semibold text-[#9C6635] dark:text-[#E5B88B]">
                            {tr("Tap to preview & join")}
                          </span>
                        ) : (
                          <p className="text-xs text-[#6B645B] dark:text-[#A1A1AA] truncate">
                            {g.last_message
                              ? `${g.last_message.sender_name}: ${g.last_message.text}`
                              : tr("Start the conversation")}
                          </p>
                        )}
                        {g.unread_count > 0 && g.is_joined && (
                          <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#C18B58] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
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

          {/* Left Bottom Footer */}
          <div className="relative px-4 py-2.5 border-t border-[#EAE2D6] dark:border-[#24211D] bg-[#FBF9F5] dark:bg-[#141312] flex items-center justify-between text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setLeftTab("ALL");
                setShowArchived((v) => !v);
              }}
              className={`hover:underline ${
                showArchived ? "text-[#C18B58]" : "text-[#4D4740] dark:text-[#D4D4DC]"
              }`}
            >
              {showArchived
                ? tr("Back to active chats")
                : `${tr("Archived chats")}${archivedCount > 0 ? ` (${archivedCount})` : ""}`}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setChatOptionsOpen((v) => !v)}
                className="text-[#4D4740] dark:text-[#D4D4DC] hover:text-[#9C6635] dark:hover:text-[#E5B88B]"
              >
                {tr("Chat options")}
              </button>
              {chatOptionsOpen && (
                <div className="absolute right-0 bottom-7 z-30 w-48 rounded-xl border border-[#E5DDD0] dark:border-[#2D2A25] bg-white dark:bg-[#1A1917] shadow-xl py-1.5 text-xs">
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="w-full text-left px-3 py-2 hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] text-[#181716] dark:text-[#FAFAFA]"
                  >
                    {tr("Mark all as read")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChatOptionsOpen(false);
                      setLeftTab("ALL");
                      setShowArchived((v) => !v);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] text-[#181716] dark:text-[#FAFAFA]"
                  >
                    {showArchived ? tr("View active chats") : tr("View archived chats")}
                  </button>
                  {canCreateGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        setChatOptionsOpen(false);
                        setCreateOpen(true);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] text-[#9C6635] dark:text-[#E5B88B] font-semibold"
                    >
                      + {tr("Create Group")}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* RIGHT PANE: Conversation Thread / Discover Preview / Find a Relative */}
        <section
          className={`lg:col-span-8 flex flex-col min-h-0 bg-[#F7F3EC] dark:bg-[#0E0D0C] ${
            mobileShowChat ? "flex" : "hidden lg:flex"
          }`}
        >
          {leftTab === "CONTACTS" && !activeGroup?.is_direct ? (
            <div className="flex-1 overflow-y-auto p-6 sm:p-10 flex flex-col justify-center items-start max-w-2xl space-y-5">
              <div>
                <h2 className="font-serif text-3xl font-bold text-[#181716] dark:text-[#FAFAFA]">
                  {tr("Find a relative")}
                </h2>
                <p className="text-sm text-[#6B645B] dark:text-[#A1A1AA] mt-1">
                  {tr("Select a family member to see their profile or start a private conversation.")}
                </p>
              </div>
              <div className="w-full max-w-md rounded-2xl overflow-hidden border border-[#E5DDD0] dark:border-[#26231E] shadow-sm">
                <img
                  src="/assets/onboarding/family-chat-scene.jpg"
                  alt={tr("Family members")}
                  className="w-full h-56 object-cover"
                />
              </div>
            </div>
          ) : !activeGroup ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#736B5E] dark:text-[#9898A4]">
              <MessageSquare className="w-10 h-10 text-[#C18B58]/60 mb-3" />
              <p className="text-sm font-medium">{tr("Select a family conversation to open messages")}</p>
            </div>
          ) : (
            <>
              {/* Active Thread Top Header */}
              <div className="px-4 sm:px-5 py-3 border-b border-[#E5DDD0] dark:border-[#24211D] bg-[#FBF9F5] dark:bg-[#141312] flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="lg:hidden p-1.5 rounded-lg border border-[#E5DDD0] dark:border-[#2A2622] text-[#736B5E]"
                    aria-label={tr("Back to chats")}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  {renderGroupAvatar(activeGroup, "w-10 h-10")}
                  <button
                    type="button"
                    onClick={() => activeGroup.is_joined && setInfoOpen(true)}
                    className="min-w-0 text-left group"
                  >
                    <h2 className="font-serif text-lg sm:text-xl font-bold text-[#181716] dark:text-[#FAFAFA] truncate group-hover:text-[#9C6635] dark:group-hover:text-[#E5B88B] transition-colors">
                      {activeGroup.name}
                    </h2>
                    <p className="text-xs text-[#736B5E] dark:text-[#9898A4] truncate">
                      {activeGroup.is_direct
                        ? `${tr(activeGroup.other_user?.family_role || "Family Member")} · ${tr("Direct message")}`
                        : activeGroup.description
                        ? `${activeGroup.description} · ${activeGroup.member_count} ${tr("members")}`
                        : `${activeGroup.member_count} ${tr("members")}`}
                    </p>
                  </button>
                </div>

                {activeGroup.is_joined && (
                  <div className="flex items-center gap-1.5 shrink-0 relative">
                    {!activeGroup.is_direct && (
                      <span className="hidden md:inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold bg-[#EFE4D4] dark:bg-[#2A2016] text-[#8E5B2D] dark:text-[#E5B88B] border border-[#DECBB3] dark:border-[#493727]">
                        {activeGroup.is_default
                          ? tr("Default group")
                          : activeGroup.visibility === "PRIVATE"
                          ? tr("Private group")
                          : tr("Public group")}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen((v) => !v);
                        if (searchOpen) setSearchText("");
                      }}
                      title={tr("Search messages")}
                      className="p-2 rounded-lg border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1B1917] text-[#4D4740] dark:text-[#D4D4DC] hover:border-[#C18B58]"
                    >
                      <Search className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInfoTab(activeGroup.is_direct ? "MEDIA" : "MEMBERS");
                        setInfoOpen(true);
                      }}
                      title={tr("Group Info")}
                      className="p-2 rounded-lg border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1B1917] text-[#4D4740] dark:text-[#D4D4DC] hover:border-[#C18B58]"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>

                    {pinnedMessages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = pinnedMessages[pinnedCycleIdx % pinnedMessages.length];
                          if (target) scrollToMessage(target.id);
                          setPinnedCycleIdx((i) => (i + 1) % pinnedMessages.length);
                        }}
                        className="hidden sm:inline-flex items-center px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#4D4740] dark:text-[#D4D4DC] hover:text-[#9C6635] dark:hover:text-[#E5B88B]"
                      >
                        {tr("Pinned")}
                      </button>
                    )}

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setMoreMenuOpen((v) => !v)}
                        className="inline-flex items-center px-3 py-1.5 rounded-lg border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1B1917] text-xs font-semibold text-[#181716] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                      >
                        {tr("More")}
                      </button>
                      {moreMenuOpen && (
                        <div className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-[#E5DDD0] dark:border-[#2D2A25] bg-white dark:bg-[#1A1917] shadow-xl py-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              setInfoTab("MEDIA");
                              setInfoOpen(true);
                            }}
                            className="w-full text-left px-3.5 py-2 hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] text-[#181716] dark:text-[#FAFAFA]"
                          >
                            {tr("Shared Media & Files")}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePreference("is_pinned", !activeGroup.is_pinned)}
                            className="w-full text-left px-3.5 py-2 hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2 text-[#181716] dark:text-[#FAFAFA]"
                          >
                            <Pin className="w-3.5 h-3.5 text-[#C18B58]" />
                            <span>{activeGroup.is_pinned ? tr("Unpin conversation") : tr("Pin conversation")}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePreference("is_muted", !activeGroup.is_muted)}
                            className="w-full text-left px-3.5 py-2 hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2 text-[#181716] dark:text-[#FAFAFA]"
                          >
                            <BellOff className="w-3.5 h-3.5 text-[#C18B58]" />
                            <span>{activeGroup.is_muted ? tr("Unmute notifications") : tr("Mute notifications")}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePreference("is_archived", !activeGroup.is_archived)}
                            className="w-full text-left px-3.5 py-2 hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2 text-[#181716] dark:text-[#FAFAFA]"
                          >
                            <Archive className="w-3.5 h-3.5 text-[#C18B58]" />
                            <span>{activeGroup.is_archived ? tr("Unarchive chat") : tr("Archive chat")}</span>
                          </button>
                          {canAdminActiveGroup && (
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setInfoTab("SETTINGS");
                                setInfoOpen(true);
                              }}
                              className="w-full text-left px-3.5 py-2 border-t border-[#EFE8DC] dark:border-[#26231E] hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2 text-[#9C6635] dark:text-[#E5B88B] font-semibold"
                            >
                              <Settings2 className="w-3.5 h-3.5" />
                              <span>{tr("Group Settings")}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Pinned Message Banner (PINNED 1/2) */}
              {activeGroup.is_joined && pinnedMessages.length > 0 && (
                <div className="px-4 sm:px-5 py-2.5 border-b border-[#E5D9C8] dark:border-[#362A1F] bg-[#F2E9DD] dark:bg-[#231B13] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const target = pinnedMessages[pinnedCycleIdx % pinnedMessages.length];
                      if (target) scrollToMessage(target.id);
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    <Pin className="w-3.5 h-3.5 text-[#9C6635] dark:text-[#E5B88B] shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8E5B2D] dark:text-[#E5B88B] block">
                        {tr("PINNED")} {(pinnedCycleIdx % pinnedMessages.length) + 1}/{pinnedMessages.length}
                      </span>
                      <p className="text-xs font-medium text-[#181716] dark:text-[#FAFAFA] truncate">
                        {pinnedMessages[pinnedCycleIdx % pinnedMessages.length]?.sender_name}:{" "}
                        {pinnedMessages[pinnedCycleIdx % pinnedMessages.length]?.text ||
                          pinnedMessages[pinnedCycleIdx % pinnedMessages.length]?.attachment_name ||
                          tr("Media attachment")}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={tr("Next pinned message")}
                    onClick={() => {
                      const nextIdx = (pinnedCycleIdx + 1) % pinnedMessages.length;
                      setPinnedCycleIdx(nextIdx);
                      const target = pinnedMessages[nextIdx];
                      if (target) scrollToMessage(target.id);
                    }}
                    className="w-7 h-7 rounded-lg border border-[#DDD0BE] dark:border-[#493727] bg-white/80 dark:bg-[#181410] flex items-center justify-center text-[#5A422B] dark:text-[#E5B88B] hover:border-[#C18B58] shrink-0"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Search Bar */}
              {searchOpen && activeGroup.is_joined && (
                <div className="px-5 py-2 border-b border-[#E5DDD0] dark:border-[#24211D] bg-white dark:bg-[#161513] flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#736B5E]" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={tr("Search in this group...")}
                    className="flex-1 bg-transparent text-xs text-[#181716] dark:text-[#FAFAFA] focus:outline-none"
                  />
                  {searchText && (
                    <button
                      type="button"
                      onClick={() => setSearchText("")}
                      className="text-xs font-semibold text-[#C18B58]"
                    >
                      {tr("Clear")}
                    </button>
                  )}
                </div>
              )}

              {/* Unjoined Public Group Preview / Join Card */}
              {!activeGroup.is_joined ? (
                <div className="flex-1 overflow-y-auto p-6 sm:p-10 flex items-center justify-center">
                  <div className="w-full max-w-md rounded-2xl border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#161514] overflow-hidden shadow-sm">
                    <div className="h-44 w-full overflow-hidden border-b border-[#E5DDD0] dark:border-[#26231E]">
                      <img
                        src={
                          activeGroup.avatar_url
                            ? resolveMediaUrl(activeGroup.avatar_url)
                            : "/assets/onboarding/moment-sunday-buna.jpg"
                        }
                        alt={activeGroup.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-6 space-y-3">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8E5B2D] dark:text-[#E5B88B]">
                        {tr("PUBLIC GROUP")} · {activeGroup.member_count} {tr("MEMBERS")}
                      </p>
                      <h3 className="font-serif text-2xl font-bold text-[#181716] dark:text-[#FAFAFA]">
                        {activeGroup.name}
                      </h3>
                      <p className="text-xs text-[#6B645B] dark:text-[#A1A1AA] leading-relaxed">
                        {activeGroup.description ||
                          tr("This is a public family group. Any member of your family workspace can join and invite relatives.")}
                      </p>
                      <div className="pt-2 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={joiningGroupId === activeGroup.id}
                          onClick={() => handleJoinPublicGroup(activeGroup.id)}
                          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7747] text-white px-5 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          {joiningGroupId === activeGroup.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <UserPlus className="w-4 h-4" />
                          )}
                          <span>{tr("Join Public Group")}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Messages Stream */}
                  <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
                    {loadingMessages && messages.length === 0 ? (
                      <div className="flex items-center justify-center py-16 text-xs text-[#736B5E] gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
                        <span>{tr("Loading conversation...")}</span>
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-20 text-center text-xs text-[#736B5E] dark:text-[#9898A4]">
                        <MessageSquare className="w-8 h-8 text-[#C18B58]/60 mb-2" />
                        <p>{tr("No messages yet. Say Selam to your family!")}</p>
                      </div>
                    ) : (
                      messages.map((msg, idx) => {
                        const isMine = Boolean(currentUserId && msg.sender_id === currentUserId);
                        const canDelete = isMine || canAdminActiveGroup;
                        const canPin = activeGroup.visibility === "PUBLIC" || canAdminActiveGroup;
                        const mediaSrc = msg.attachment_url ? resolveMediaUrl(msg.attachment_url) : "";
                        const reactionEntries = Object.entries(msg.reactions || {}).filter(
                          ([, users]) => Array.isArray(users) && users.length > 0
                        );
                        const prevMsg = idx > 0 ? messages[idx - 1] : null;
                        const showDateDivider =
                          !prevMsg ||
                          new Date(prevMsg.created_at).toDateString() !==
                            new Date(msg.created_at).toDateString();
                        const showNewMessageDivider = firstUnreadMessageId === msg.id;
                        const senderAvatar = msg.sender_id ? memberAvatarMap[msg.sender_id] : "";

                        return (
                          <div key={msg.id} className="space-y-3">
                            {showDateDivider && (
                              <div className="flex items-center gap-3 py-1">
                                <div className="h-px flex-1 bg-[#E5DDD0] dark:bg-[#24211D]" />
                                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8B8275] dark:text-[#8E8E9B]">
                                  {formatDateDivider(msg.created_at, language, tr)}
                                </span>
                                <div className="h-px flex-1 bg-[#E5DDD0] dark:bg-[#24211D]" />
                              </div>
                            )}

                            {showNewMessageDivider && (
                              <div className="rounded-lg bg-[#EFE4D4]/70 dark:bg-[#271E16] border border-[#DECBB3] dark:border-[#493727] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8E5B2D] dark:text-[#E5B88B]">
                                {tr("NEW MESSAGE")}
                              </div>
                            )}

                            <div
                              ref={(el) => {
                                messageRefs.current[msg.id] = el;
                              }}
                              className={`flex gap-2.5 rounded-2xl transition-all ${
                                isMine ? "justify-end" : "justify-start"
                              }`}
                            >
                              {/* Incoming Sender Avatar */}
                              {!isMine && (
                                <div className="w-8 h-8 rounded-full overflow-hidden bg-[#EFE4D4] dark:bg-[#271E16] text-[#8E5B2D] dark:text-[#E5B88B] flex items-center justify-center text-[11px] font-bold shrink-0 mt-5 border border-[#DFD4C4] dark:border-[#362D24]">
                                  {senderAvatar ? (
                                    <img
                                      src={resolveMediaUrl(senderAvatar)}
                                      alt={msg.sender_name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    getInitials(msg.sender_name)
                                  )}
                                </div>
                              )}

                              <div
                                className={`flex flex-col max-w-[82%] sm:max-w-[70%] ${
                                  isMine ? "items-end" : "items-start"
                                }`}
                              >
                                {/* Sender Header Above Bubble */}
                                <div className="flex items-center gap-2 mb-1 px-0.5 text-[11px]">
                                  <span className="font-semibold text-[#181716] dark:text-[#FAFAFA]">
                                    {isMine ? `${tr("You")} · ${firstUserName}` : msg.sender_name}
                                  </span>
                                  <span className="text-[#8B8275] dark:text-[#8E8E9B]">
                                    {formatClock(msg.created_at)}
                                    {msg.edited_at ? ` · ${tr("Edited")}` : ""}
                                  </span>
                                  {msg.is_pinned && (
                                    <span className="inline-flex items-center gap-0.5 text-[#9C6635] dark:text-[#E5B88B] font-semibold">
                                      <Pin className="w-2.5 h-2.5" />
                                    </span>
                                  )}
                                </div>

                                {/* Bubble + Floating Three-Dot Menu Button */}
                                <div
                                  className={`group flex items-start gap-2 ${
                                    isMine ? "flex-row-reverse" : "flex-row"
                                  }`}
                                >
                                  <div
                                    className={`rounded-2xl px-4 py-3 border shadow-xs ${
                                      isMine
                                        ? "bg-[#EFE4D4] dark:bg-[#2C2117] border-[#DECBB3] dark:border-[#493727] text-[#1D1915] dark:text-[#F5EFE6] rounded-tr-sm"
                                        : "bg-white dark:bg-[#19191E] border-[#E6DDD0] dark:border-[#2B2B33] text-[#181716] dark:text-[#FAFAFA] rounded-tl-sm"
                                    }`}
                                  >
                                    {/* Reply Quote */}
                                    {msg.reply_preview && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          msg.reply_preview && scrollToMessage(msg.reply_preview.id)
                                        }
                                        className={`w-full text-left mb-2 pl-2.5 py-1.5 pr-3 rounded-lg border-l-2 text-xs transition-opacity hover:opacity-90 ${
                                          isMine
                                            ? "bg-white/70 dark:bg-[#1E1711] border-[#C18B58] text-[#4D4740] dark:text-[#D4D4DC]"
                                            : "bg-[#FAF6F0] dark:bg-[#131317] border-[#C18B58] text-[#4D4740] dark:text-[#BDBDC5]"
                                        }`}
                                      >
                                        <p className="font-semibold text-[11px] truncate text-[#8E5B2D] dark:text-[#E5B88B]">
                                          {msg.reply_preview.sender_name}
                                        </p>
                                        <p className="truncate opacity-85 text-[11px]">
                                          {msg.reply_preview.text}
                                        </p>
                                      </button>
                                    )}

                                    {/* Message Body Text Above Media When Both Present */}
                                    {msg.text && (
                                      <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                                        {msg.text}
                                      </p>
                                    )}

                                    {/* Image Attachment */}
                                    {mediaSrc && msg.attachment_type === "IMAGE" && (
                                      <button
                                        type="button"
                                        onClick={() => setLightboxUrl(mediaSrc)}
                                        className={`block rounded-xl overflow-hidden max-w-xs border border-black/10 ${
                                          msg.text ? "mt-2.5" : ""
                                        }`}
                                      >
                                        <img
                                          src={mediaSrc}
                                          alt={msg.attachment_name || "Photo"}
                                          className="max-h-60 w-auto object-cover"
                                        />
                                      </button>
                                    )}

                                    {/* Video Attachment */}
                                    {mediaSrc && msg.attachment_type === "VIDEO" && (
                                      <video
                                        controls
                                        src={mediaSrc}
                                        className={`rounded-xl max-h-64 max-w-xs border border-black/10 ${
                                          msg.text ? "mt-2.5" : ""
                                        }`}
                                      />
                                    )}

                                    {/* Custom Voice Note Player */}
                                    {mediaSrc && msg.attachment_type === "AUDIO" && (
                                      <div className={msg.text ? "mt-2.5" : ""}>
                                        <VoiceMessagePlayer
                                          src={mediaSrc}
                                          isMine={isMine}
                                          label={tr("Voice note")}
                                        />
                                      </div>
                                    )}

                                    {/* Document Card */}
                                    {mediaSrc && msg.attachment_type === "DOCUMENT" && (
                                      <a
                                        href={mediaSrc}
                                        target="_blank"
                                        rel="noreferrer"
                                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border ${
                                          msg.text ? "mt-2.5" : ""
                                        } ${
                                          isMine
                                            ? "bg-white/65 dark:bg-[#1E1711] border-[#DFCDB6] dark:border-[#493727] text-[#181716] dark:text-[#FAFAFA]"
                                            : "bg-[#FAF6F0] dark:bg-[#141418] border-[#EAE2D6] dark:border-[#2C2C34] text-[#181716] dark:text-[#FAFAFA]"
                                        }`}
                                      >
                                        <div className="w-8 h-8 rounded-lg bg-[#EFE4D4] dark:bg-[#2B2016] flex items-center justify-center shrink-0">
                                          <FileText className="w-4 h-4 text-[#8E5B2D] dark:text-[#E5B88B]" />
                                        </div>
                                        <div className="min-w-0">
                                          <p className="text-xs font-semibold truncate max-w-[190px]">
                                            {msg.attachment_name}
                                          </p>
                                          <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4]">
                                            PDF{msg.attachment_size > 0 ? ` · ${formatBytes(msg.attachment_size)}` : ""}
                                          </p>
                                        </div>
                                      </a>
                                    )}
                                  </div>

                                  {/* Three-Dot Context Trigger + Popover */}
                                  <div className="relative pt-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenMenuForId((prev) => (prev === msg.id ? null : msg.id))
                                      }
                                      aria-label={tr("Message actions")}
                                      className={`w-7 h-7 rounded-lg border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1A1917] flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA] transition-opacity ${
                                        openMenuForId === msg.id
                                          ? "opacity-100"
                                          : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                                      }`}
                                    >
                                      <MoreHorizontal className="w-3.5 h-3.5" />
                                    </button>

                                    {openMenuForId === msg.id && (
                                      <div
                                        className={`absolute top-8 ${
                                          isMine ? "left-0" : "right-0"
                                        } z-30 w-48 rounded-xl border border-[#E5DDD0] dark:border-[#2D2A25] bg-white dark:bg-[#1A1917] shadow-xl p-1.5 text-xs space-y-0.5`}
                                      >
                                        <div className="flex items-center justify-between px-1.5 py-1 border-b border-[#EFE8DC] dark:border-[#26231E]">
                                          {QUICK_REACTIONS.map((emoji) => (
                                            <button
                                              key={emoji}
                                              type="button"
                                              onClick={() => handleToggleReaction(msg.id, emoji)}
                                              className="hover:scale-125 transition-transform text-sm px-0.5"
                                            >
                                              {emoji}
                                            </button>
                                          ))}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReplyTarget(msg);
                                            setEditingMessageId(null);
                                            setOpenMenuForId(null);
                                          }}
                                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2"
                                        >
                                          <Reply className="w-3.5 h-3.5 text-[#C18B58]" />
                                          <span>{tr("Reply")}</span>
                                        </button>
                                        {msg.text && (
                                          <button
                                            type="button"
                                            onClick={() => handleCopyMessage(msg)}
                                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2"
                                          >
                                            {copiedId === msg.id ? (
                                              <Check className="w-3.5 h-3.5 text-green-600" />
                                            ) : (
                                              <Copy className="w-3.5 h-3.5 text-[#C18B58]" />
                                            )}
                                            <span>{copiedId === msg.id ? tr("Copied") : tr("Copy")}</span>
                                          </button>
                                        )}
                                        {canPin && (
                                          <button
                                            type="button"
                                            onClick={() => handleTogglePin(msg.id)}
                                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2"
                                          >
                                            {msg.is_pinned ? (
                                              <PinOff className="w-3.5 h-3.5 text-[#C18B58]" />
                                            ) : (
                                              <Pin className="w-3.5 h-3.5 text-[#C18B58]" />
                                            )}
                                            <span>{msg.is_pinned ? tr("Unpin") : tr("Pin")}</span>
                                          </button>
                                        )}
                                        {isMine && msg.text && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingMessageId(msg.id);
                                              setComposerText(msg.text);
                                              setReplyTarget(null);
                                              setOpenMenuForId(null);
                                            }}
                                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF6F0] dark:hover:bg-[#24211D] flex items-center gap-2"
                                          >
                                            <Pencil className="w-3.5 h-3.5 text-[#C18B58]" />
                                            <span>{tr("Edit")}</span>
                                          </button>
                                        )}
                                        {canDelete && (
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteMessage(msg.id)}
                                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2 text-red-600 dark:text-red-400"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>{tr("Delete")}</span>
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Reactions Below Bubble */}
                                {reactionEntries.length > 0 && (
                                  <div className="mt-1.5 flex flex-wrap gap-1.5 px-0.5">
                                    {reactionEntries.map(([emoji, users]) => {
                                      const reacted = Boolean(
                                        currentUserId && users.includes(currentUserId)
                                      );
                                      return (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => handleToggleReaction(msg.id, emoji)}
                                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition ${
                                            reacted
                                              ? "bg-[#EFE4D4] dark:bg-[#2C2117] text-[#8E5B2D] dark:text-[#E5B88B] border-[#C18B58]"
                                              : "bg-white dark:bg-[#19191E] text-[#4D4740] dark:text-[#D4D4DC] border-[#E5DDD0] dark:border-[#2C2C34]"
                                          }`}
                                        >
                                          <span>{emoji}</span>
                                          <span>{users.length}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Reply / Edit / Pending File Preview Banner */}
                  {(replyTarget || editingMessageId || selectedFile) && (
                    <div className="px-4 py-2.5 border-t border-[#E5DDD0] dark:border-[#24211D] bg-[#FBF9F5] dark:bg-[#161513] flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0 flex items-center gap-3 flex-1">
                        {editingMessageId ? (
                          <span className="font-semibold text-[#9C6635] dark:text-[#E5B88B]">
                            {tr("Editing message")}
                          </span>
                        ) : replyTarget ? (
                          <span className="truncate block text-[#736B5E] dark:text-[#A1A1AA]">
                            <strong className="text-[#9C6635] dark:text-[#E5B88B]">
                              {tr("Replying to")} {replyTarget.sender_name}:
                            </strong>{" "}
                            {replyTarget.text || replyTarget.attachment_name}
                          </span>
                        ) : selectedFile ? (
                          <>
                            {pendingPreviewUrl && selectedFile.type.startsWith("image/") && (
                              <button
                                type="button"
                                onClick={() => setMaximizePendingOpen(true)}
                                title={tr("Maximize image preview")}
                                className="relative w-14 h-14 rounded-xl overflow-hidden border border-[#C18B58]/60 shrink-0 group"
                              >
                                <img
                                  src={pendingPreviewUrl}
                                  alt={selectedFile.name}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                  <Maximize2 className="w-4 h-4" />
                                </span>
                              </button>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#181716] dark:text-[#FAFAFA] truncate">
                                {selectedFile.name}
                              </p>
                              <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4]">
                                {formatBytes(selectedFile.size)}
                              </p>
                            </div>
                            {pendingPreviewUrl && selectedFile.type.startsWith("image/") && (
                              <button
                                type="button"
                                onClick={() => setMaximizePendingOpen(true)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8CBB8] dark:border-[#34343C] bg-white dark:bg-[#1E1E24] text-[11px] font-semibold text-[#8E5B2D] dark:text-[#E5B88B] hover:border-[#C18B58] shrink-0"
                              >
                                <Maximize2 className="w-3 h-3" />
                                <span>{tr("Maximize")}</span>
                              </button>
                            )}
                          </>
                        ) : null}
                      </div>
                      <button
                        aria-label={tr("Close")}
                        type="button"
                        onClick={() => {
                          setReplyTarget(null);
                          setEditingMessageId(null);
                          setSelectedFile(null);
                          setMaximizePendingOpen(false);
                          if (editingMessageId) setComposerText("");
                        }}
                        className="p-1.5 rounded-lg text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#181716] dark:hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Bottom Composer + Lock Privacy Notice */}
                  <div className="border-t border-[#E5DDD0] dark:border-[#24211D] bg-[#FBF9F5] dark:bg-[#141312] px-4 pt-3 pb-2.5 space-y-1.5 relative">
                    {composerEmojiOpen && (
                      <div className="absolute right-14 bottom-16 z-30 flex items-center gap-1.5 rounded-full border border-[#E5DDD0] dark:border-[#2D2A25] bg-white dark:bg-[#1A1917] px-3 py-1.5 shadow-lg">
                        {COMPOSER_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setComposerText((prev) => `${prev}${emoji}`);
                              setComposerEmojiOpen(false);
                            }}
                            className="hover:scale-125 transition-transform text-base px-0.5"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <form onSubmit={(e) => handleSendMessage(e)} className="flex items-center gap-2">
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
                            <span>
                              {tr("Recording voice note...")} {formatDuration(recordSeconds)}
                            </span>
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
                              className="inline-flex items-center gap-1 rounded-lg bg-[#C18B58] px-3 py-1 text-white font-semibold hover:bg-[#AA7747]"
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
                            title={tr("Attach photo, video, audio, or PDF")}
                            className="w-9 h-9 rounded-xl border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1B1917] flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#9C6635] hover:border-[#C18B58] shrink-0"
                          >
                            <Paperclip className="w-4 h-4" />
                          </button>

                          <input
                            type="text"
                            value={composerText}
                            onChange={(e) => setComposerText(e.target.value)}
                            onPaste={(e) => {
                              const items = e.clipboardData?.items;
                              if (!items) return;
                              for (let i = 0; i < items.length; i += 1) {
                                const item = items[i];
                                if (item.kind === "file" && item.type.startsWith("image/")) {
                                  const img = item.getAsFile();
                                  if (img) {
                                    e.preventDefault();
                                    setSelectedFile(img);
                                    setMaximizePendingOpen(true);
                                    break;
                                  }
                                }
                              }
                            }}
                            placeholder={tr("Write a message...")}
                            className="flex-1 rounded-xl border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1B1917] px-4 py-2 text-sm text-[#181716] dark:text-[#FAFAFA] placeholder:text-[#8B8275] dark:placeholder:text-[#7E7E8A] focus:outline-none focus:border-[#C18B58]"
                          />

                          <button
                            type="button"
                            onClick={() => setComposerEmojiOpen((v) => !v)}
                            title={tr("Insert emoji")}
                            className="w-9 h-9 rounded-xl border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1B1917] flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#9C6635] hover:border-[#C18B58] shrink-0"
                          >
                            <Smile className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={startVoiceRecording}
                            title={tr("Record voice note")}
                            className="w-9 h-9 rounded-xl border border-[#E5DDD0] dark:border-[#2A2622] bg-white dark:bg-[#1B1917] flex items-center justify-center text-[#736B5E] dark:text-[#A1A1AA] hover:text-[#9C6635] hover:border-[#C18B58] shrink-0"
                          >
                            <Mic className="w-4 h-4" />
                          </button>

                          <button
                            type="submit"
                            disabled={sending || (!composerText.trim() && !selectedFile)}
                            title={editingMessageId ? tr("Save") : tr("Send")}
                            className="w-9 h-9 rounded-xl bg-[#C18B58] hover:bg-[#AA7747] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors"
                          >
                            {sending ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : editingMessageId ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Send className="w-4 h-4" />
                            )}
                          </button>
                        </>
                      )}
                    </form>

                    <div className="flex items-center gap-1.5 text-[11px] text-[#8B8275] dark:text-[#8E8E9B] px-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
                        {activeGroup.is_direct
                          ? `${tr("Only you and")} ${activeGroup.name} ${tr("can see this conversation.")}`
                          : tr("Only members of this group can see these messages.")}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>

      {/* Group Info / Direct Message Drawer */}
      {activeGroup && (
        <GroupInfoDrawer
          open={infoOpen}
          onClose={() => setInfoOpen(false)}
          activeGroup={activeGroup}
          infoTab={infoTab}
          setInfoTab={setInfoTab}
          groupMembers={groupMembers}
          nonMemberRelatives={nonMemberRelatives}
          memberSearchText={memberSearchText}
          setMemberSearchText={setMemberSearchText}
          memberActionId={memberActionId}
          currentUserId={currentUserId}
          canAddToActiveGroup={canAddToActiveGroup}
          canAdminActiveGroup={canAdminActiveGroup}
          sharedMediaMessages={sharedMediaMessages}
          sharedFileMessages={sharedFileMessages}
          editGroupName={editGroupName}
          setEditGroupName={setEditGroupName}
          editGroupDesc={editGroupDesc}
          setEditGroupDesc={setEditGroupDesc}
          editGroupVisibility={editGroupVisibility}
          setEditGroupVisibility={setEditGroupVisibility}
          uploadingAvatar={uploadingGroupAvatar}
          avatarNotice={avatarNotice}
          savingGroup={savingGroup}
          onUploadAvatar={handleUploadGroupAvatar}
          onRemoveAvatar={handleRemoveGroupAvatar}
          onAddMember={handleAddMemberToGroup}
          onToggleMemberRole={handleToggleMemberRole}
          onRemoveMember={handleRemoveMember}
          onSaveGroupDetails={handleSaveGroupDetails}
          onDeleteGroup={handleDeleteGroup}
          onTogglePreference={handleTogglePreference}
          onOpenLightbox={setLightboxUrl}
          tr={tr}
        />
      )}

      {/* 3-Step Create Group Modal */}
      <CreateGroupWizardModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        familyRoster={familyRoster}
        currentUserId={currentUserId}
        creating={creatingGroup}
        onSubmitGroup={handleCreateGroupWizardSubmit}
        tr={tr}
      />

      {/* Pre-Send Maximized Image Preview Modal */}
      {maximizePendingOpen && selectedFile && pendingPreviewUrl && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-[#E5DDD0] dark:border-[#2C2823] bg-[#FAF7F2] dark:bg-[#141417] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="px-5 py-3.5 border-b border-[#E5DDD0] dark:border-[#26231E] bg-white dark:bg-[#18181D] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-bold text-[#181716] dark:text-[#FAFAFA] truncate">
                  {tr("Preview Photo Before Sending")}
                </h3>
                <p className="text-[11px] text-[#736B5E] dark:text-[#9898A4] truncate">
                  {selectedFile.name} · {formatBytes(selectedFile.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMaximizePendingOpen(false)}
                aria-label={tr("Close")}
                className="p-1.5 rounded-lg border border-[#E5DDD0] dark:border-[#2D2D34] text-[#736B5E] dark:text-[#A1A1AA]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#181512] flex items-center justify-center p-4">
              <img
                src={pendingPreviewUrl}
                alt={selectedFile.name}
                className="max-h-[60dvh] w-auto object-contain rounded-xl shadow-lg"
              />
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMaximizePendingOpen(false);
                await handleSendMessage(undefined);
              }}
              className="p-4 border-t border-[#E5DDD0] dark:border-[#26231E] bg-white dark:bg-[#18181D] space-y-3"
            >
              <input
                type="text"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder={tr("Add a caption (optional)...")}
                className="w-full rounded-xl border border-[#E5DDD0] dark:border-[#2A2622] bg-[#FAF8F5] dark:bg-[#1E1E24] px-3.5 py-2 text-sm text-[#181716] dark:text-[#FAFAFA] focus:outline-none focus:border-[#C18B58]"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setMaximizePendingOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/50 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  {tr("Remove")}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMaximizePendingOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#DED4C5] dark:border-[#34343C] text-xs font-semibold text-[#34343C] dark:text-[#D4D4DC]"
                  >
                    {tr("Back")}
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#C18B58] hover:bg-[#AA7747] disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{tr("Send Photo")}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Photo Lightbox */}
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
