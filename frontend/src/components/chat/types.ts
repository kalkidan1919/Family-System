export interface LastMessagePreview {
  id: string;
  sender_name: string;
  text: string;
  created_at: string;
}

export interface ChatOtherUser {
  user_id: string;
  full_name: string;
  email: string;
  avatar_url?: string;
  family_role: string;
}

export interface ChatGroup {
  id: string;
  name: string;
  description: string;
  visibility: "PUBLIC" | "PRIVATE";
  is_default: boolean;
  is_direct?: boolean;
  avatar_url?: string;
  created_by_id: string | null;
  created_by_name: string;
  my_role: "ADMIN" | "MEMBER";
  is_group_admin: boolean;
  is_joined: boolean;
  can_add_members: boolean;
  is_pinned?: boolean;
  is_muted?: boolean;
  is_archived?: boolean;
  other_user?: ChatOtherUser | null;
  member_count: number;
  unread_count: number;
  last_message: LastMessagePreview | null;
}

export interface ChatMember {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  avatar_url?: string;
  role: "ADMIN" | "MEMBER";
  family_role: string;
  joined_at: string;
}

export interface FamilyRosterItem {
  user_id: string;
  full_name: string;
  email: string;
  avatar_url?: string;
  family_role: string;
  family_role_code: string;
}

export interface ChatMessage {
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

export type ChatLeftTab = "ALL" | "GROUPS" | "DM" | "CONTACTS" | "DISCOVER";

export const QUICK_REACTIONS = ["❤️", "👍", "😂", "🙏", "🔥", "👏"];

export function getInitials(name: string): string {
  const parts = (name || "M").trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (name || "M").slice(0, 2).toUpperCase();
}

export function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function formatListTimestamp(iso: string, tr: (s: string) => string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startOfToday - startOfDay) / 86400000);
    if (diffDays === 0) return formatClock(iso);
    if (diffDays === 1) return tr("Yesterday");
    if (diffDays < 7) {
      return d.toLocaleDateString([], { weekday: "short" });
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function formatDateDivider(iso: string, lang: "en" | "am", tr: (s: string) => string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startOfToday - startOfDay) / 86400000);
    if (diffDays === 0) return tr("TODAY");
    if (diffDays === 1) return tr("YESTERDAY");
    return d
      .toLocaleDateString(lang === "am" ? "am-ET" : "en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
      .toUpperCase();
  } catch {
    return "";
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const rounded = Math.floor(sec);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
