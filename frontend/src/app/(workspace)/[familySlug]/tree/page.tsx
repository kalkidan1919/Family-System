"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  GitFork,
  Plus,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Calendar,
  MapPin,
  X,
  Calculator,
  Clock,
  Sparkles,
  Loader2,
  AlertTriangle,
  Link2,
  Upload,
  UserCheck,
  Users,
} from "lucide-react";
import { apiRequest } from "@/services/api";

interface PersonNode {
  id: string;
  firstName: string;
  patronymic: string;
  familyName: string;
  fullName: string;
  amharicName?: string;
  birthYear: string;
  deathYear?: string;
  isLiving: boolean;
  gender: "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
  generation: number;
  birthPlace: string;
  bio: string;
  avatarUrl?: string;
  avatarColor: string;
  parentIds: string[];
  childIds: string[];
  partnerIds: string[];
  isCurrentUser?: boolean;
}

interface TreeEdge {
  id: string;
  source: string;
  target: string;
  relationshipType: string;
  isPartner: boolean;
}

interface SvgConnector {
  id: string;
  d: string;
  isPartner: boolean;
  isNonBio: boolean;
}

interface DuplicateCandidate {
  id: string;
  full_name: string;
  birth_year?: number | null;
  birth_place?: string;
  generation_level: number;
  confidence_score: number;
  match_reasons: string[];
}

export default function FamilyTreePage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "family";

  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGeneration, setSelectedGeneration] = useState<number | "ALL">("ALL");
  const [zoomLevel, setZoomLevel] = useState(100);
  const [focusedPersonId, setFocusedPersonId] = useState<string>("");
  const [selectedPerson, setSelectedPerson] = useState<PersonNode | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const [persons, setPersons] = useState<PersonNode[]>([]);
  const [edges, setEdges] = useState<TreeEdge[]>([]);
  const [callerPersonId, setCallerPersonId] = useState<string | null>(null);
  const [callerPendingPersonId, setCallerPendingPersonId] = useState<string | null>(null);
  const [pendingProposalsCount, setPendingProposalsCount] = useState(0);
  const [canDirectEdit, setCanDirectEdit] = useState(false);

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [skipDuplicateWarning, setSkipDuplicateWarning] = useState(false);

  // Add / Propose Person Form State
  const [newFirstName, setNewFirstName] = useState("");
  const [newPatronymic, setNewPatronymic] = useState("");
  const [newFamilyName, setNewFamilyName] = useState("");
  const [newGender, setNewGender] = useState<"MALE" | "FEMALE" | "OTHER" | "UNKNOWN">("MALE");
  const [newIsLiving, setNewIsLiving] = useState(true);
  const [newBirthYear, setNewBirthYear] = useState("");
  const [newBirthDate, setNewBirthDate] = useState("");
  const [newDeathYear, setNewDeathYear] = useState("");
  const [newDeathDate, setNewDeathDate] = useState("");
  const [newBirthPlace, setNewBirthPlace] = useState("");
  const [newBio, setNewBio] = useState("");
  const [newAvatarUrl, setNewAvatarUrl] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [newRelationKind, setNewRelationKind] = useState<"" | "CHILD_OF" | "PARENT_OF" | "PARTNER" | "SIBLING_OF">("");
  const [newRelatedPersonId, setNewRelatedPersonId] = useState("");
  const [newRelationshipType, setNewRelationshipType] = useState("BIOLOGICAL");
  const [linkToMyAccount, setLinkToMyAccount] = useState(false);

  // Quick Connect Relationship form inside Drawer
  const [showConnectForm, setShowConnectForm] = useState(false);
  const [connectKind, setConnectKind] = useState<"PARENT_OF" | "CHILD_OF" | "PARTNER">("CHILD_OF");
  const [connectTargetId, setConnectTargetId] = useState("");
  const [connectRelType, setConnectRelType] = useState("BIOLOGICAL");

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [svgLines, setSvgLines] = useState<SvgConnector[]>([]);

  const loadTree = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/tree/`);
    if (res.success && res.data) {
      const myPid: string | null = res.data.caller_person_id || null;
      setCallerPersonId(myPid);
      setCallerPendingPersonId(res.data.caller_pending_person_id || null);
      setPendingProposalsCount(res.data.pending_proposals_count || 0);
      setCanDirectEdit(Boolean(res.data.can_direct_edit));

      const rawNodes = Array.isArray(res.data.nodes) ? res.data.nodes : [];
      const liveNodes: PersonNode[] = rawNodes.map((n: any) => ({
        id: n.id,
        firstName: n.data.firstName || "Relative",
        patronymic: n.data.fatherName || "",
        familyName: n.data.grandfatherName || "",
        fullName: n.data.fullName || n.data.firstName || "Relative",
        amharicName: n.data.culturalTitles || "",
        birthYear: n.data.birthYear ? String(n.data.birthYear) : "Unknown",
        deathYear: n.data.deathYear ? String(n.data.deathYear) : undefined,
        isLiving: n.data.isLiving !== false,
        gender: n.data.gender || "UNKNOWN",
        generation: Number(n.data.generationLevel || 1),
        birthPlace: n.data.birthPlace || "",
        bio: n.data.biography || "",
        avatarUrl: n.data.avatarUrl || "",
        avatarColor: n.data.gender === "FEMALE" ? "bg-[#B5838D]" : "bg-[#8B5E3C]",
        parentIds: Array.isArray(n.data.parentIds) ? n.data.parentIds : [],
        childIds: Array.isArray(n.data.childIds) ? n.data.childIds : [],
        partnerIds: Array.isArray(n.data.partnerIds) ? n.data.partnerIds : [],
        isCurrentUser: myPid === n.id,
      }));
      const rawEdges = Array.isArray(res.data.edges) ? res.data.edges : [];
      const liveEdges: TreeEdge[] = rawEdges.map((e: any) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        relationshipType: e.data?.relationshipType || "BIOLOGICAL",
        isPartner: Boolean(e.data?.isPartner),
      }));

      setPersons(liveNodes);
      setEdges(liveEdges);
      setSelectedPerson((prev) => (prev ? liveNodes.find((n) => n.id === prev.id) || null : null));
      if (myPid) {
        setFocusedPersonId(myPid);
      } else if (liveNodes.length > 0 && !focusedPersonId) {
        setFocusedPersonId(liveNodes[0].id);
      }
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    loadTree();
  }, [loadTree]);

  const personById = useMemo(() => {
    const map: Record<string, PersonNode> = {};
    for (const p of persons) map[p.id] = p;
    return map;
  }, [persons]);

  const filteredPersons = useMemo(() => {
    return persons.filter((p) => {
      const matchesSearch = p.fullName.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesGen = selectedGeneration === "ALL" || p.generation === selectedGeneration;
      return matchesSearch && matchesGen;
    });
  }, [persons, searchQuery, selectedGeneration]);

  const generationNumbers = useMemo(() => {
    const unique = Array.from(new Set(persons.map((p) => p.generation))).sort((a, b) => a - b);
    return unique;
  }, [persons]);

  const visibleGenerationNumbers = useMemo(() => {
    const unique = Array.from(new Set(filteredPersons.map((p) => p.generation))).sort((a, b) => a - b);
    return unique;
  }, [filteredPersons]);

  // Compute SVG relationship connectors directly from approved edges & rendered DOM card centers
  useEffect(() => {
    const computeLines = () => {
      const container = canvasRef.current;
      if (!container) return;
      const scale = zoomLevel / 100;
      const cRect = container.getBoundingClientRect();
      const nextLines: SvgConnector[] = [];

      for (const edge of edges) {
        const srcEl = cardRefs.current[edge.source];
        const tgtEl = cardRefs.current[edge.target];
        if (!srcEl || !tgtEl) continue;

        const sRect = srcEl.getBoundingClientRect();
        const tRect = tgtEl.getBoundingClientRect();

        if (edge.isPartner) {
          const leftFirst = sRect.left <= tRect.left;
          const a = leftFirst ? sRect : tRect;
          const b = leftFirst ? tRect : sRect;
          const x1 = (a.right - cRect.left) / scale;
          const y1 = (a.top + a.height / 2 - cRect.top) / scale;
          const x2 = (b.left - cRect.left) / scale;
          const y2 = (b.top + b.height / 2 - cRect.top) / scale;
          const mx = (x1 + x2) / 2;
          const d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
          nextLines.push({ id: edge.id, d, isPartner: true, isNonBio: false });
        } else {
          const x1 = (sRect.left + sRect.width / 2 - cRect.left) / scale;
          const y1 = (sRect.bottom - cRect.top) / scale;
          const x2 = (tRect.left + tRect.width / 2 - cRect.left) / scale;
          const y2 = (tRect.top - cRect.top) / scale;
          const midY = (y1 + y2) / 2;
          const d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
          nextLines.push({
            id: edge.id,
            d,
            isPartner: false,
            isNonBio: edge.relationshipType !== "BIOLOGICAL",
          });
        }
      }
      setSvgLines(nextLines);
    };

    const raf = requestAnimationFrame(computeLines);
    window.addEventListener("resize", computeLines);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", computeLines);
    };
  }, [edges, filteredPersons, zoomLevel, searchQuery, selectedGeneration]);

  const resetModalForm = (presetRelId = "", presetKind: "" | "CHILD_OF" | "PARENT_OF" | "PARTNER" | "SIBLING_OF" = "") => {
    setNewFirstName("");
    setNewPatronymic("");
    setNewFamilyName("");
    setNewGender("MALE");
    setNewIsLiving(true);
    setNewBirthYear("");
    setNewBirthDate("");
    setNewDeathYear("");
    setNewDeathDate("");
    setNewBirthPlace("");
    setNewBio("");
    setNewAvatarUrl("");
    setNewRelationKind(presetKind);
    setNewRelatedPersonId(presetRelId);
    setNewRelationshipType(presetKind === "PARTNER" ? "MARRIED" : "BIOLOGICAL");
    setLinkToMyAccount(false);
    setModalError(null);
    setDuplicates([]);
    setSkipDuplicateWarning(false);
  };

  const openAddModal = (presetRelId = "", presetKind: "" | "CHILD_OF" | "PARENT_OF" | "PARTNER" | "SIBLING_OF" = "") => {
    resetModalForm(presetRelId, presetKind);
    setShowAddModal(true);
  };

  const handlePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    setModalError(null);
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/upload-photo/`, {
      method: "POST",
      body: formData,
    });
    setUploadingPhoto(false);
    if (res.success && res.data?.url) {
      setNewAvatarUrl(res.data.url);
    } else {
      setModalError(res.error?.message || "Could not upload profile photo.");
    }
  };

  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFirstName.trim()) return;
    setModalError(null);

    if (newRelationKind && !newRelatedPersonId) {
      setModalError("Please select which existing family member this relative is connected to (or choose Standalone).");
      return;
    }

    // 1. Duplicate Check before creation unless user explicitly confirmed creating a distinct person
    if (!skipDuplicateWarning) {
      const parentIdsForCheck: string[] = [];
      if (newRelationKind === "CHILD_OF" && newRelatedPersonId) {
        parentIdsForCheck.push(newRelatedPersonId);
      } else if (newRelationKind === "SIBLING_OF" && newRelatedPersonId && personById[newRelatedPersonId]) {
        parentIdsForCheck.push(...personById[newRelatedPersonId].parentIds);
      }

      const dupRes = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/duplicates/`, {
        method: "POST",
        body: JSON.stringify({
          first_name: newFirstName.trim(),
          father_name: newPatronymic.trim(),
          grandfather_name: newFamilyName.trim(),
          birth_year: newBirthYear ? parseInt(newBirthYear, 10) : undefined,
          birth_place: newBirthPlace.trim(),
          parent_ids: parentIdsForCheck,
        }),
      });
      if (dupRes.success && Array.isArray(dupRes.data) && dupRes.data.length > 0) {
        setDuplicates(dupRes.data);
        return;
      }
    }

    const relationships =
      newRelationKind && newRelatedPersonId
        ? [
            {
              relative_id: newRelatedPersonId,
              relation_kind: newRelationKind,
              relationship_type:
                newRelationKind === "PARTNER"
                  ? newRelationshipType === "PARTNER" || newRelationshipType === "DIVORCED" || newRelationshipType === "MARRIED"
                    ? newRelationshipType
                    : "MARRIED"
                  : newRelationshipType,
            },
          ]
        : [];

    const payload: Record<string, any> = {
      first_name: newFirstName.trim(),
      father_name: newPatronymic.trim(),
      grandfather_name: newFamilyName.trim(),
      gender: newGender,
      is_living: newIsLiving,
      birth_year: newBirthYear ? parseInt(newBirthYear, 10) : null,
      birth_date: newBirthDate || null,
      death_year: !newIsLiving && newDeathYear ? parseInt(newDeathYear, 10) : null,
      death_date: !newIsLiving && newDeathDate ? newDeathDate : null,
      birth_place: newBirthPlace.trim(),
      biography: newBio.trim(),
      avatar_url: newAvatarUrl.trim(),
      relationships,
      link_to_my_account: linkToMyAccount,
    };

    setSubmitting(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setSubmitting(false);

    if (!res.success) {
      setModalError(res.error?.message || "Failed to save family member.");
      return;
    }

    setShowAddModal(false);
    setBanner({
      type: "success",
      text:
        res.message ||
        (canDirectEdit
          ? "Relative saved to the shared Family Tree."
          : "Proposal submitted for Family Owner / Steward approval."),
    });
    await loadTree();
  };

  const handleUseExistingDuplicate = async (existingId: string) => {
    if (!newRelationKind || !newRelatedPersonId) {
      setShowAddModal(false);
      if (personById[existingId]) setSelectedPerson(personById[existingId]);
      return;
    }

    setSubmitting(true);
    setModalError(null);
    let res;
    if (newRelationKind === "PARTNER") {
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/partner/`, {
        method: "POST",
        body: JSON.stringify({
          person1_id: existingId,
          person2_id: newRelatedPersonId,
          relationship_type:
            newRelationshipType === "PARTNER" || newRelationshipType === "DIVORCED" ? newRelationshipType : "MARRIED",
        }),
      });
    } else if (newRelationKind === "CHILD_OF" || newRelationKind === "PARENT_OF") {
      const parentId = newRelationKind === "CHILD_OF" ? newRelatedPersonId : existingId;
      const childId = newRelationKind === "CHILD_OF" ? existingId : newRelatedPersonId;
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/parent-child/`, {
        method: "POST",
        body: JSON.stringify({
          parent_id: parentId,
          child_id: childId,
          relationship_type: newRelationshipType || "BIOLOGICAL",
        }),
      });
    } else {
      setModalError("For sibling matches, select the existing person directly or pick Parent/Child connection.");
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    if (!res.success) {
      setModalError(res.error?.message || "Failed to connect existing person.");
      return;
    }
    setShowAddModal(false);
    setBanner({
      type: "success",
      text: res.message || "Connected existing relative without creating a duplicate.",
    });
    await loadTree();
  };

  const handleRequestAccountLink = async (personId: string) => {
    setSubmitting(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/person-links/`, {
      method: "POST",
      body: JSON.stringify({ person_id: personId }),
    });
    setSubmitting(false);
    if (res.success) {
      setBanner({ type: "success", text: res.message || "Profile link updated." });
      await loadTree();
    } else {
      setBanner({ type: "error", text: res.error?.message || "Could not link profile." });
    }
  };

  const handleConnectExistingRelationship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPerson || !connectTargetId) return;
    setSubmitting(true);

    let res;
    if (connectKind === "PARTNER") {
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/partner/`, {
        method: "POST",
        body: JSON.stringify({
          person1_id: selectedPerson.id,
          person2_id: connectTargetId,
          relationship_type: connectRelType === "PARTNER" || connectRelType === "DIVORCED" ? connectRelType : "MARRIED",
        }),
      });
    } else {
      const parentId = connectKind === "PARENT_OF" ? selectedPerson.id : connectTargetId;
      const childId = connectKind === "PARENT_OF" ? connectTargetId : selectedPerson.id;
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/parent-child/`, {
        method: "POST",
        body: JSON.stringify({
          parent_id: parentId,
          child_id: childId,
          relationship_type: connectRelType || "BIOLOGICAL",
        }),
      });
    }

    setSubmitting(false);
    if (res.success) {
      setShowConnectForm(false);
      setBanner({ type: "success", text: res.message || "Relationship updated." });
      await loadTree();
    } else {
      setBanner({ type: "error", text: res.error?.message || "Failed to connect relationship." });
    }
  };

  const handleRemoveEdge = async (edgeId: string, isPartner: boolean) => {
    const rawId = edgeId.replace(/^(pc-|partner-)/, "");
    if (!confirm("Remove this relationship connection from the family tree?")) return;
    setSubmitting(true);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/relationships/${isPartner ? "partner" : "parent-child"}/${rawId}/`,
      { method: "DELETE" }
    );
    setSubmitting(false);
    if (res.success) {
      setBanner({ type: "success", text: res.message || "Relationship removed." });
      await loadTree();
    } else {
      setBanner({ type: "error", text: res.error?.message || "Could not remove relationship." });
    }
  };

  const getRelationshipBadgeForCard = (p: PersonNode) => {
    if (p.isCurrentUser) return "Your Linked Profile";
    const parts: string[] = [];
    if (p.parentIds.length > 0) parts.push(`${p.parentIds.length} parent${p.parentIds.length > 1 ? "s" : ""}`);
    if (p.partnerIds.length > 0) parts.push("Partnered");
    if (p.childIds.length > 0) parts.push(`${p.childIds.length} child${p.childIds.length > 1 ? "ren" : ""}`);
    return parts.length > 0 ? parts.join(" · ") : p.amharicName || `Generation ${p.generation}`;
  };

  return (
    <div className="space-y-6 pb-16">
      {/* 1. TOP HEADER & TOOLBAR */}
      <div className="flex flex-col md:flex-row md:items-end justify-between pb-6 border-b border-[#EAE3D6] gap-4">
        <div>
          <div className="flex items-center space-x-2 text-[10px] uppercase tracking-widest text-[#7A7A7A] font-semibold mb-1">
            <span>FAMILY CONNECTIONS</span>
            <span>·</span>
            <span className="text-[#C18B58]">
              {persons.length} {persons.length === 1 ? "relative" : "relatives"} · {generationNumbers.length || 0}{" "}
              {generationNumbers.length === 1 ? "generation" : "generations"}
            </span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B]">Our Family Tree</h1>
          <p className="text-xs text-[#5A5A5A] font-light mt-1">
            Every generation, one shared story. Click any relative to explore their biography, photos, and exact relationship.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/${slug}/tree/kinship`}
            className="inline-flex items-center px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs font-semibold text-[#2B2B2B] bg-white hover:bg-[#F6F1E9] transition-colors shadow-xs space-x-1.5"
          >
            <Calculator className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>Find My Relationship</span>
          </Link>

          <Link
            href={`/${slug}/tree/proposals`}
            className="inline-flex items-center px-3.5 py-2 rounded-md border border-[#D5C9B8] text-xs font-semibold text-[#2B2B2B] bg-white hover:bg-[#F6F1E9] transition-colors shadow-xs space-x-1.5"
          >
            <Clock className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>Pending Proposals{pendingProposalsCount > 0 ? ` (${pendingProposalsCount})` : ""}</span>
          </Link>

          <button
            onClick={() => openAddModal()}
            className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{canDirectEdit ? "Add Family Member" : "Propose Relative"}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="text-current opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!loading && persons.length > 0 && !callerPersonId && (
        <div className="p-3.5 rounded-xl bg-[#FAF5EE] border border-[#EAE3D6] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center space-x-2 text-[#5A5A5A]">
            <UserCheck className="w-4 h-4 text-[#C18B58]" />
            <span>
              {callerPendingPersonId
                ? `Your request to link your account to "${personById[callerPendingPersonId]?.fullName || "profile"}" is awaiting Owner verification.`
                : "Your KinKeep account is not yet linked to your profile in this tree. Click your node below to link your account and unlock automatic \"Find My Relationship\"."}
            </span>
          </div>
          <Link href={`/${slug}/tree/kinship`} className="font-semibold text-[#C18B58] hover:underline">
            Go to Find My Relationship &rarr;
          </Link>
        </div>
      )}

      {/* 2. CONTROLS BAR: SEARCH, FILTERS & ZOOM */}
      <div className="bg-white p-3.5 rounded-xl border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.02)] flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#7A7A7A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search family by name…"
            className="w-full pl-8 pr-4 py-1.5 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58] bg-white"
          />
        </div>

        <div className="flex items-center space-x-2 text-xs">
          <span className="text-[#7A7A7A] text-[11px]">Filter:</span>
          <select
            value={selectedGeneration}
            onChange={(e) =>
              setSelectedGeneration(e.target.value === "ALL" ? "ALL" : Number(e.target.value))
            }
            className="px-2.5 py-1.5 rounded-md border border-[#D5C9B8] text-xs text-[#2B2B2B] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
          >
            <option value="ALL">All Generations ({generationNumbers.length || 0})</option>
            {generationNumbers.map((g) => (
              <option key={g} value={g}>
                Generation {g}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center space-x-2 text-xs">
          {callerPersonId && (
            <button
              onClick={() => {
                setFocusedPersonId(callerPersonId);
                if (personById[callerPersonId]) setSelectedPerson(personById[callerPersonId]);
              }}
              className="px-3 py-1.5 rounded-md border border-[#D5C9B8] text-[#2B2B2B] hover:bg-[#F6F1E9] text-xs font-medium flex items-center space-x-1"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C18B58]" />
              <span>Focus on me</span>
            </button>
          )}

          <div className="flex items-center border border-[#D5C9B8] rounded-md overflow-hidden bg-white">
            <button
              onClick={() => setZoomLevel(Math.max(50, zoomLevel - 15))}
              className="p-1.5 hover:bg-[#F6F1E9] text-[#5A5A5A]"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono text-[#2B2B2B] border-x border-[#D5C9B8]">
              {zoomLevel}%
            </span>
            <button
              onClick={() => setZoomLevel(Math.min(150, zoomLevel + 15))}
              className="p-1.5 hover:bg-[#F6F1E9] text-[#5A5A5A]"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setZoomLevel(100)}
              className="p-1.5 hover:bg-[#F6F1E9] text-[#5A5A5A] border-l border-[#D5C9B8]"
              title="Reset Zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. VISUAL FAMILY TREE CANVAS */}
      <div className="bg-white rounded-2xl border border-[#EAE3D6] shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-6 sm:p-10 overflow-x-auto min-h-[540px]">
        {loading ? (
          <div className="min-h-[400px] flex flex-col items-center justify-center text-xs text-[#5A5A5A]">
            <Loader2 className="w-6 h-6 animate-spin text-[#C18B58] mb-2" />
            <span>Loading family tree from database...</span>
          </div>
        ) : persons.length === 0 ? (
          <div className="min-h-[400px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
            <div className="w-14 h-14 rounded-full bg-[#F6F1E9] text-[#C18B58] flex items-center justify-center">
              <GitFork className="w-7 h-7" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-[#2B2B2B]">
              Start building your family history.
            </h2>
            <p className="text-xs text-[#5A5A5A] leading-relaxed">
              No relatives have been added to this Family Space yet. Add yourself, your parents, or grandparents to begin recording generations.
            </p>
            <button
              onClick={() => openAddModal()}
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add Your First Family Member</span>
            </button>
          </div>
        ) : (
          <div
            ref={canvasRef}
            className="relative w-max min-w-full mx-auto space-y-16 transition-all"
            style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top center" }}
          >
            {/* SVG Overlay strictly drawing approved parent-child & spouse connections */}
            <svg
              className="pointer-events-none absolute inset-0 w-full h-full z-0"
              aria-hidden="true"
            >
              {svgLines.map((line) => (
                <path
                  key={line.id}
                  d={line.d}
                  fill="none"
                  stroke={line.isPartner ? "#7A7A7A" : "#C18B58"}
                  strokeWidth={2}
                  strokeDasharray={line.isPartner ? "5 4" : line.isNonBio ? "6 3" : undefined}
                  opacity={0.75}
                />
              ))}
            </svg>

            {visibleGenerationNumbers.map((gen) => {
              const tierPersons = filteredPersons.filter((p) => p.generation === gen);
              if (tierPersons.length === 0) return null;
              return (
                <div key={gen} className="relative z-10 space-y-5">
                  <div className="flex items-center space-x-3 pb-2 border-b border-[#F6F1E9]">
                    <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#C18B58]">
                      GENERATION {gen}
                    </span>
                    <div className="flex-1 h-[1px] bg-[#EAE3D6]" />
                  </div>

                  {/* Keep every person of the same generation strictly on one horizontal row */}
                  <div className="flex flex-nowrap justify-center items-center gap-6 px-2">
                    {tierPersons.map((person) => (
                      <div
                        key={person.id}
                        ref={(el) => {
                          cardRefs.current[person.id] = el;
                        }}
                      >
                        <PersonCard
                          person={person}
                          subtitle={getRelationshipBadgeForCard(person)}
                          isFocused={focusedPersonId === person.id}
                          onSelect={() => {
                            setSelectedPerson(person);
                            setShowConnectForm(false);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {filteredPersons.length === 0 && persons.length > 0 && (
              <p className="text-center text-xs text-[#7A7A7A] py-12">
                No relatives match your search or generation filter.
              </p>
            )}
          </div>
        )}

        {/* Tree Canvas Legend */}
        <div className="mt-12 pt-6 border-t border-[#EAE3D6] flex flex-wrap items-center justify-between text-xs text-[#7A7A7A] gap-4">
          <div className="flex flex-wrap items-center space-x-6 gap-y-2">
            <div className="flex items-center space-x-2">
              <div className="w-4 h-[2px] bg-[#C18B58]" />
              <span>Parent–child lineage</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-[2px] border-t-2 border-dashed border-[#7A7A7A]" />
              <span>Spouse / Union</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span>You (Linked Profile)</span>
            </div>
          </div>
          <span className="text-[11px] italic">
            Click any relative to view profile, connections, or link your account
          </span>
        </div>
      </div>

      {/* 4. SLIDE-OVER PERSON PROFILE DRAWER */}
      {selectedPerson && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end bg-black/40 backdrop-blur-xs transition-opacity">
          <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-[#EAE3D6] flex flex-col justify-between overflow-y-auto">
            <div>
              {/* Drawer Header */}
              <div className="p-6 bg-[#F6F1E9]/60 border-b border-[#EAE3D6] flex items-start justify-between">
                <div className="flex items-center space-x-3.5">
                  {selectedPerson.avatarUrl ? (
                    <img
                      src={selectedPerson.avatarUrl}
                      alt={selectedPerson.fullName}
                      className="w-14 h-14 rounded-full object-cover border border-[#EAE3D6]"
                    />
                  ) : (
                    <div
                      className={`w-14 h-14 rounded-full ${selectedPerson.avatarColor} text-white flex items-center justify-center font-serif font-bold text-xl shadow-xs`}
                    >
                      {selectedPerson.firstName.charAt(0)}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="font-serif text-xl font-bold text-[#2B2B2B]">
                        {selectedPerson.fullName}
                      </h3>
                      {selectedPerson.isCurrentUser && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#C18B58] text-white font-semibold">
                          You
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#C18B58] font-medium mt-0.5">
                      Generation {selectedPerson.generation} ·{" "}
                      {selectedPerson.isLiving ? "Living" : "Deceased"}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedPerson(null)}
                  className="p-1 rounded-md text-[#7A7A7A] hover:text-[#2B2B2B] hover:bg-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Content */}
              <div className="p-6 space-y-5 text-xs">
                <div className="space-y-2 p-3.5 bg-[#F6F1E9]/40 rounded-xl border border-[#EAE3D6]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A5A5A] flex items-center">
                      <Calendar className="w-3.5 h-3.5 mr-1.5 text-[#C18B58]" /> Lifespan
                    </span>
                    <span className="font-medium text-[#2B2B2B]">
                      {selectedPerson.birthYear} –{" "}
                      {selectedPerson.isLiving ? "Present (Living)" : selectedPerson.deathYear || "Deceased"}
                    </span>
                  </div>
                  {selectedPerson.birthPlace && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#5A5A5A] flex items-center">
                        <MapPin className="w-3.5 h-3.5 mr-1.5 text-[#C18B58]" /> Birthplace
                      </span>
                      <span className="font-medium text-[#2B2B2B]">{selectedPerson.birthPlace}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#7A7A7A]">
                    Biography
                  </h4>
                  <p className="text-xs text-[#5A5A5A] font-light leading-relaxed">
                    {selectedPerson.bio || "No biography recorded yet."}
                  </p>
                </div>

                {/* Recorded Connections */}
                <div className="space-y-2">
                  <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#7A7A7A]">
                    Recorded Connections
                  </h4>
                  <div className="p-3 bg-[#F6F1E9]/40 rounded-xl border border-[#EAE3D6] space-y-2">
                    <div>
                      <strong>Parents:</strong>{" "}
                      {selectedPerson.parentIds.length === 0 ? (
                        <span className="text-[#7A7A7A]">Not recorded</span>
                      ) : (
                        <div className="mt-1 space-y-1">
                          {selectedPerson.parentIds.map((pid) => {
                            const pcEdge = edges.find(
                              (ed) => !ed.isPartner && ed.source === pid && ed.target === selectedPerson.id
                            );
                            return (
                              <div key={pid} className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => personById[pid] && setSelectedPerson(personById[pid])}
                                  className="text-[#2B2B2B] hover:text-[#C18B58] font-medium text-left"
                                >
                                  {personById[pid]?.fullName || "Unknown"}{" "}
                                  {pcEdge ? `(${pcEdge.relationshipType.toLowerCase()})` : ""}
                                </button>
                                {canDirectEdit && pcEdge && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEdge(pcEdge.id, false)}
                                    className="text-[10px] text-red-600 hover:underline"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <strong>Partners:</strong>{" "}
                      {selectedPerson.partnerIds.length === 0 ? (
                        <span className="text-[#7A7A7A]">None recorded</span>
                      ) : (
                        <div className="mt-1 space-y-1">
                          {selectedPerson.partnerIds.map((pid) => {
                            const ptEdge = edges.find(
                              (ed) =>
                                ed.isPartner &&
                                ((ed.source === pid && ed.target === selectedPerson.id) ||
                                  (ed.source === selectedPerson.id && ed.target === pid))
                            );
                            return (
                              <div key={pid} className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => personById[pid] && setSelectedPerson(personById[pid])}
                                  className="text-[#2B2B2B] hover:text-[#C18B58] font-medium text-left"
                                >
                                  {personById[pid]?.fullName || "Unknown"}
                                </button>
                                {canDirectEdit && ptEdge && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEdge(ptEdge.id, true)}
                                    className="text-[10px] text-red-600 hover:underline"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <strong>Children:</strong>{" "}
                      {selectedPerson.childIds.length === 0 ? (
                        <span className="text-[#7A7A7A]">None recorded</span>
                      ) : (
                        <span>
                          {selectedPerson.childIds.map((id) => personById[id]?.fullName || "Unknown").join(", ")}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const targetId = selectedPerson.id;
                      setSelectedPerson(null);
                      openAddModal(targetId, "CHILD_OF");
                    }}
                    className="text-xs font-semibold text-[#C18B58] hover:underline flex items-center space-x-1 pt-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Child for {selectedPerson.firstName}</span>
                  </button>
                </div>

                {/* Connect to another existing relative */}
                {persons.length > 1 && (
                  <div className="space-y-2 pt-1 border-t border-[#F6F1E9]">
                    <button
                      type="button"
                      onClick={() => {
                        setShowConnectForm(!showConnectForm);
                        const other = persons.find((x) => x.id !== selectedPerson.id);
                        if (other) setConnectTargetId(other.id);
                      }}
                      className="text-xs font-semibold text-[#C18B58] hover:underline flex items-center space-x-1"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>
                        {canDirectEdit
                          ? "Connect to Another Relative"
                          : "Propose Connection to Existing Relative"}
                      </span>
                    </button>

                    {showConnectForm && (
                      <form onSubmit={handleConnectExistingRelationship} className="p-3 rounded-xl bg-[#F6F1E9]/50 border border-[#EAE3D6] space-y-2.5">
                        <select
                          value={connectKind}
                          onChange={(e) => setConnectKind(e.target.value as any)}
                          className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs"
                        >
                          <option value="CHILD_OF">{selectedPerson.firstName} is Child of...</option>
                          <option value="PARENT_OF">{selectedPerson.firstName} is Parent of...</option>
                          <option value="PARTNER">{selectedPerson.firstName} is Spouse/Partner of...</option>
                        </select>
                        <select
                          value={connectTargetId}
                          onChange={(e) => setConnectTargetId(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs"
                        >
                          {persons
                            .filter((p) => p.id !== selectedPerson.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.fullName}
                              </option>
                            ))}
                        </select>
                        <select
                          value={connectRelType}
                          onChange={(e) => setConnectRelType(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs"
                        >
                          {connectKind === "PARTNER" ? (
                            <>
                              <option value="MARRIED">Married</option>
                              <option value="PARTNER">Partner</option>
                              <option value="DIVORCED">Divorced</option>
                            </>
                          ) : (
                            <>
                              <option value="BIOLOGICAL">Biological</option>
                              <option value="ADOPTIVE">Adoptive</option>
                              <option value="STEP">Step</option>
                              <option value="FOSTER">Foster</option>
                            </>
                          )}
                        </select>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full py-1.5 rounded bg-[#2B2B2B] text-white text-xs font-semibold hover:bg-black"
                        >
                          {submitting
                            ? "Saving..."
                            : canDirectEdit
                            ? "Save Connection"
                            : "Submit Connection Proposal"}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Link account to this Person */}
                {!selectedPerson.isCurrentUser && !callerPersonId && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRequestAccountLink(selectedPerson.id)}
                    className="w-full py-2 px-3 rounded-md border border-[#C18B58] text-[#9C6635] hover:bg-[#FAF5EE] text-xs font-semibold flex items-center justify-center space-x-1.5"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      {canDirectEdit
                        ? "Link My Account to This Profile"
                        : "Request to Link My Account to This Profile"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Drawer Footer Actions */}
            <div className="p-6 border-t border-[#EAE3D6] bg-white space-y-2">
              <Link
                href={`/${slug}/tree/person/${selectedPerson.id}`}
                className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold text-center block transition-colors shadow-sm"
              >
                View Full Family Member Profile &rarr;
              </Link>
              <button
                onClick={() => setSelectedPerson(null)}
                className="w-full py-2 text-xs text-[#7A7A7A] hover:text-[#2B2B2B]"
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. ADD / PROPOSE PERSON MODAL DIALOG */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-7 border border-[#EAE3D6] shadow-2xl space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] font-semibold">
                  {canDirectEdit ? "GENEALOGY REGISTRATION" : "PROPOSE FAMILY MEMBER (REQUIRES OWNER APPROVAL)"}
                </span>
                <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] mt-0.5">
                  {canDirectEdit ? "Add Family Member" : "Propose Missing Relative"}
                </h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-md text-[#7A7A7A] hover:text-[#2B2B2B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {modalError}
              </div>
            )}

            {/* Duplicate Detection Warning */}
            {duplicates.length > 0 && !skipDuplicateWarning && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3 text-xs">
                <div className="flex items-start space-x-2 text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Possible Existing Relative Found</p>
                    <p className="text-[11px] text-amber-800">
                      To prevent duplicates, review these matches before creating a new person:
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {duplicates.map((dup) => (
                    <div
                      key={dup.id}
                      className="p-2.5 bg-white rounded-lg border border-amber-200 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-[#2B2B2B]">
                          {dup.full_name} {dup.birth_year ? `(${dup.birth_year})` : ""}
                        </p>
                        <p className="text-[11px] text-[#5A5A5A]">
                          {dup.match_reasons.join(" · ")} ({dup.confidence_score}% match)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUseExistingDuplicate(dup.id)}
                        className="px-2.5 py-1.5 rounded bg-[#C18B58] text-white text-[11px] font-semibold shrink-0 hover:bg-[#b07d4b]"
                      >
                        Use Existing
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSkipDuplicateWarning(true)}
                    className="text-[11px] font-semibold text-amber-900 underline"
                  >
                    These are different people — continue creating new person
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleAddPerson} className="space-y-4 text-xs">
              {/* Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={newFirstName}
                    onChange={(e) => {
                      setNewFirstName(e.target.value);
                      setDuplicates([]);
                      setSkipDuplicateWarning(false);
                    }}
                    placeholder="e.g. Kidanemariam"
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Father&apos;s Name</label>
                  <input
                    type="text"
                    value={newPatronymic}
                    onChange={(e) => {
                      setNewPatronymic(e.target.value);
                      setDuplicates([]);
                      setSkipDuplicateWarning(false);
                    }}
                    placeholder="e.g. Dawit"
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Grandfather&apos;s Name</label>
                  <input
                    type="text"
                    value={newFamilyName}
                    onChange={(e) => setNewFamilyName(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
              </div>

              {/* Gender & Living Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Gender</label>
                  <select
                    value={newGender}
                    onChange={(e) => setNewGender(e.target.value as any)}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                    <option value="UNKNOWN">Prefer not to specify / Unknown</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Status</label>
                  <select
                    value={newIsLiving ? "LIVING" : "DECEASED"}
                    onChange={(e) => setNewIsLiving(e.target.value === "LIVING")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="LIVING">Living</option>
                    <option value="DECEASED">Deceased</option>
                  </select>
                </div>
              </div>

              {/* Birth & Death Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Birth Year</label>
                  <input
                    type="number"
                    value={newBirthYear}
                    onChange={(e) => setNewBirthYear(e.target.value)}
                    placeholder="e.g. 1968"
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Birth Date</label>
                  <input
                    type="date"
                    value={newBirthDate}
                    onChange={(e) => setNewBirthDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Place of Birth</label>
                  <input
                    type="text"
                    value={newBirthPlace}
                    onChange={(e) => setNewBirthPlace(e.target.value)}
                    placeholder="e.g. North Shewa"
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
              </div>

              {!newIsLiving && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-[#F6F1E9]/50 border border-[#EAE3D6]">
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1">Death Year</label>
                    <input
                      type="number"
                      value={newDeathYear}
                      onChange={(e) => setNewDeathYear(e.target.value)}
                      placeholder="e.g. 2019"
                      className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1">Death Date</label>
                    <input
                      type="date"
                      value={newDeathDate}
                      onChange={(e) => setNewDeathDate(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                    />
                  </div>
                </div>
              )}

              {/* Relationship Builder */}
              {persons.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[#FAF5EE] border border-[#EAE3D6] space-y-3">
                  <p className="font-semibold text-[#2B2B2B]">
                    Relationship to an Existing Family Member
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={newRelationKind}
                      onChange={(e) => setNewRelationKind(e.target.value as any)}
                      className="px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs"
                    >
                      <option value="">Standalone (connect later)</option>
                      <option value="CHILD_OF">Child of</option>
                      <option value="PARENT_OF">Parent of</option>
                      <option value="PARTNER">Spouse / Partner of</option>
                      <option value="SIBLING_OF">Sibling of (via shared parent)</option>
                    </select>

                    {newRelationKind && (
                      <>
                        <select
                          value={newRelatedPersonId}
                          onChange={(e) => setNewRelatedPersonId(e.target.value)}
                          className="px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs"
                        >
                          <option value="">-- Select family member --</option>
                          {persons.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.fullName}
                            </option>
                          ))}
                        </select>

                        <select
                          value={newRelationshipType}
                          onChange={(e) => setNewRelationshipType(e.target.value)}
                          className="px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white text-xs"
                        >
                          {newRelationKind === "PARTNER" ? (
                            <>
                              <option value="MARRIED">Married</option>
                              <option value="PARTNER">Partner</option>
                              <option value="DIVORCED">Divorced</option>
                            </>
                          ) : (
                            <>
                              <option value="BIOLOGICAL">Biological</option>
                              <option value="ADOPTIVE">Adoptive</option>
                              <option value="STEP">Step</option>
                              <option value="FOSTER">Foster</option>
                            </>
                          )}
                        </select>
                      </>
                    )}
                  </div>
                  {newRelationKind && newRelatedPersonId && personById[newRelatedPersonId] && (
                    <p className="text-[11px] text-[#9C6635] font-medium">
                      Will record: <strong>{newFirstName.trim() || "New relative"}</strong> as{" "}
                      <strong>
                        {newRelationKind === "CHILD_OF"
                          ? "Child of"
                          : newRelationKind === "PARENT_OF"
                          ? "Parent of"
                          : newRelationKind === "PARTNER"
                          ? "Spouse / Partner of"
                          : "Sibling of"}
                      </strong>{" "}
                      <strong>{personById[newRelatedPersonId].fullName}</strong> (
                      {newRelationshipType.toLowerCase()}).
                    </p>
                  )}
                </div>
              )}

              {/* Profile Photo */}
              <div className="space-y-1.5">
                <label className="block font-medium text-[#2B2B2B]">Profile Photo (Optional)</label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-[#F6F1E9]/60 hover:bg-[#F6F1E9] cursor-pointer text-xs font-medium text-[#2B2B2B] space-x-1.5">
                    <Upload className="w-3.5 h-3.5 text-[#C18B58]" />
                    <span>{uploadingPhoto ? "Uploading..." : "Upload Image"}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePhotoUpload(f);
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    value={newAvatarUrl}
                    onChange={(e) => setNewAvatarUrl(e.target.value)}
                    placeholder="Or paste photo URL (https://...)"
                    className="flex-1 px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white text-xs"
                  />
                </div>
              </div>

              {/* Biography */}
              <div>
                <label className="block font-medium text-[#2B2B2B] mb-1">
                  Biography & Additional Notes
                </label>
                <textarea
                  rows={2}
                  value={newBio}
                  onChange={(e) => setNewBio(e.target.value)}
                  placeholder="Share background, hometown, stories, or titles..."
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
                />
              </div>

              {!callerPersonId && (
                <label className="flex items-center space-x-2 text-xs text-[#2B2B2B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkToMyAccount}
                    onChange={(e) => setLinkToMyAccount(e.target.checked)}
                    className="rounded border-[#D5C9B8] text-[#C18B58] focus:ring-[#C18B58]"
                  />
                  <span>This profile is me (link to my KinKeep account)</span>
                </label>
              )}

              <div className="pt-3 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-md border border-[#D5C9B8] text-[#5A5A5A] hover:bg-[#F6F1E9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-semibold disabled:opacity-60"
                >
                  {submitting
                    ? "Submitting..."
                    : canDirectEdit
                    ? "Save Person to Tree"
                    : "Submit Proposal for Review"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function PersonCard({
  person,
  subtitle,
  isFocused,
  onSelect,
}: {
  person: PersonNode;
  subtitle: string;
  isFocused: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      onClick={onSelect}
      className={`p-4 rounded-xl border bg-white cursor-pointer transition-all duration-200 min-w-[215px] max-w-[250px] shadow-[0_2px_8px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.07)] hover:-translate-y-0.5 relative group ${
        isFocused ? "border-[#C18B58] ring-2 ring-[#C18B58]/30 shadow-md" : "border-[#EAE3D6]"
      }`}
    >
      <div className="flex items-center space-x-3 mb-2.5">
        {person.avatarUrl ? (
          <img
            src={person.avatarUrl}
            alt={person.fullName}
            className="w-10 h-10 rounded-full object-cover border border-[#EAE3D6] shrink-0"
          />
        ) : (
          <div
            className={`w-10 h-10 rounded-full ${person.avatarColor} text-white flex items-center justify-center font-serif font-bold text-sm shadow-xs shrink-0`}
          >
            {person.firstName.charAt(0)}
          </div>
        )}
        <div className="overflow-hidden">
          <h4 className="font-serif font-bold text-sm text-[#2B2B2B] truncate group-hover:text-[#C18B58] transition-colors">
            {person.fullName}
          </h4>
          <span className="text-[11px] text-[#7A7A7A] block">
            {person.birthYear} – {person.isLiving ? "Present" : person.deathYear || "Deceased"}
          </span>
        </div>
      </div>

      <div className="pt-2 border-t border-[#F6F1E9] flex items-center justify-between text-[11px]">
        <span className="font-medium text-[#5A5A5A] truncate">{subtitle}</span>
        {person.isCurrentUser ? (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold shrink-0">
            You
          </span>
        ) : (
          <span className="text-[#C18B58] opacity-0 group-hover:opacity-100 transition-opacity">
            &rarr;
          </span>
        )}
      </div>
    </div>
  );
}
