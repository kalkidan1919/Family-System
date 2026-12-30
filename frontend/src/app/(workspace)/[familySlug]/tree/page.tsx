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
  ChevronDown,
  ChevronUp,
  Target,
  CheckCircle2,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { AddRelativeModal, type RelativeOptionKey } from "@/components/genealogy/AddRelativeModal";
import {
  EMPTY_MEMBER_DOC_DRAFT,
  OptionalMemberDocDraft,
  OptionalMemberVerificationField,
  submitOptionalMemberVerification,
} from "@/components/verification/OptionalMemberVerificationField";

interface ParentEdgeMeta {
  id: string;
  person_id: string;
  full_name?: string;
  relationship_type: string;
}

interface PartnerEdgeMeta {
  id: string;
  person_id: string;
  relationship_type: string;
  is_current?: boolean;
}

interface SiblingClaimMeta {
  id: string;
  person_id: string;
  full_name: string;
  relationship_label: string;
  claim_kind?: string;
}

interface PersonNode {
  id: string;
  firstName: string;
  patronymic: string;
  familyName: string;
  fullName: string;
  amharicName: string;
  aliases: string;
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
  parentNames: string[];
  parents: ParentEdgeMeta[];
  childIds: string[];
  partnerIds: string[];
  partners: PartnerEdgeMeta[];
  siblingClaimIds: string[];
  siblingClaims: SiblingClaimMeta[];
  relativeSide?: string | null;
  hasDuplicateName?: boolean;
  motherName?: string;
  parentsSummary?: string;
  spouseSummary?: string;
  disambiguationLabel?: string;
  isCurrentUser?: boolean;
}

interface TreeEdge {
  id: string;
  source: string;
  target: string;
  relationshipType: string;
  isPartner: boolean;
  isClaim?: boolean;
  relativeSide?: string | null;
}

interface SvgConnector {
  id: string;
  d: string;
  isPartner: boolean;
  isNonBio: boolean;
  isClaim?: boolean;
  relativeSide?: string | null;
}

interface DuplicateCandidate {
  id: string;
  full_name: string;
  amharic_name?: string;
  aliases?: string;
  gender?: string;
  is_living?: boolean;
  birth_year?: number | null;
  birth_place?: string;
  generation_level: number;
  confidence_score: number;
  match_reasons: string[];
  known_parents?: { id: string; full_name: string; relationship_type: string }[];
  known_partners?: { id: string; full_name: string; relationship_type: string }[];
  known_children?: { id: string; full_name: string }[];
}

export default function FamilyTreePage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "family";
  const { t, tr } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"SUBTREE" | "DUAL_SIDE" | "NETWORK">("SUBTREE");
  const hasInitializedViewRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGeneration, setSelectedGeneration] = useState<number | "ALL">("ALL");
  const [collapsedGenerations, setCollapsedGenerations] = useState<Record<number, boolean>>({});
  const [ancestorDepth, setAncestorDepth] = useState(2);
  const [descendantDepth, setDescendantDepth] = useState(2);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [focusedPersonId, setFocusedPersonId] = useState<string>("");
  const focusedPersonIdRef = useRef<string>("");
  useEffect(() => {
    focusedPersonIdRef.current = focusedPersonId;
  }, [focusedPersonId]);
  const [selectedPerson, setSelectedPerson] = useState<PersonNode | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [expandedRelModal, setExpandedRelModal] = useState<{
    person: PersonNode;
    option: RelativeOptionKey;
  } | null>(null);

  const [persons, setPersons] = useState<PersonNode[]>([]);
  const [edges, setEdges] = useState<TreeEdge[]>([]);
  const [callerPersonId, setCallerPersonId] = useState<string | null>(null);
  const [callerPendingPersonId, setCallerPendingPersonId] = useState<string | null>(null);
  const [pendingProposalsCount, setPendingProposalsCount] = useState(0);
  const [mergeSuggestions, setMergeSuggestions] = useState<any[]>([]);
  const [mergeBusyId, setMergeBusyId] = useState<string | null>(null);
  const [canDirectEdit, setCanDirectEdit] = useState(false);
  const [maxGeneration, setMaxGeneration] = useState(0);
  const [memberVerificationDoc, setMemberVerificationDoc] = useState<OptionalMemberDocDraft>(
    EMPTY_MEMBER_DOC_DRAFT
  );

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [skipDuplicateWarning, setSkipDuplicateWarning] = useState(false);

  // Add / Propose Person Form State
  const [newFirstName, setNewFirstName] = useState("");
  const [newPatronymic, setNewPatronymic] = useState("");
  const [newFamilyName, setNewFamilyName] = useState("");
  const [newAmharicName, setNewAmharicName] = useState("");
  const [newAliases, setNewAliases] = useState("");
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
  const [linkToMyAccount, setLinkToMyAccount] = useState(false);
  const [startingPersonId, setStartingPersonId] = useState("");
  const [startingRelDirection, setStartingRelDirection] = useState<"" | "CHILD" | "PARENT" | "SIBLING" | "PARTNER">("");
  const [relExplanation, setRelExplanation] = useState("");

  // Multi-Parent & Relationship Builder (never pre-picks persons[0])
  const [fatherId, setFatherId] = useState("");
  const [fatherRelType, setFatherRelType] = useState("BIOLOGICAL");
  const [motherId, setMotherId] = useState("");
  const [motherRelType, setMotherRelType] = useState("BIOLOGICAL");
  const [extraParentId, setExtraParentId] = useState("");
  const [extraParentRelType, setExtraParentRelType] = useState("ADOPTIVE");
  const [showExtraParent, setShowExtraParent] = useState(false);

  const [extraRelKind, setExtraRelKind] = useState<"" | "PARTNER" | "PARENT_OF" | "SIBLING_OF">("");
  const [extraRelTargetId, setExtraRelTargetId] = useState("");
  const [extraRelType, setExtraRelType] = useState("MARRIED");
  const [confirmParentLinks, setConfirmParentLinks] = useState(false);

  // Inline Quick-Create Missing Parent inside Add Modal (for direct editors)
  const [quickParentSlot, setQuickParentSlot] = useState<null | "FATHER" | "MOTHER">(null);
  const [qpFirstName, setQpFirstName] = useState("");
  const [qpFatherName, setQpFatherName] = useState("");
  const [qpBirthYear, setQpBirthYear] = useState("");
  const [qpIsLiving, setQpIsLiving] = useState(true);
  const [qpBusy, setQpBusy] = useState(false);
  const [qpError, setQpError] = useState<string | null>(null);

  // Quick Connect Relationship form inside Drawer
  const [showConnectForm, setShowConnectForm] = useState(false);
  const [connectKind, setConnectKind] = useState<"PARENT_OF" | "CHILD_OF" | "PARTNER" | "SIBLING_CLAIM">("CHILD_OF");
  const [connectTargetId, setConnectTargetId] = useState("");
  const [connectRelType, setConnectRelType] = useState("BIOLOGICAL");
  const [connectConfirmed, setConnectConfirmed] = useState(false);
  const [connectConflictInfo, setConnectConflictInfo] = useState<string | null>(null);

  const panViewportRef = useRef<HTMLDivElement | null>(null);
  const panStateRef = useRef<{
    active: boolean;
    didDrag: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({
    active: false,
    didDrag: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [svgLines, setSvgLines] = useState<SvgConnector[]>([]);

  const handlePanStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest("button, a, input, select, textarea, label")) return;
    const vp = panViewportRef.current;
    if (!vp) return;
    panStateRef.current = {
      active: true,
      didDrag: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    };
  };

  const handlePanMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active || !panViewportRef.current) return;
    const dx = e.clientX - panStateRef.current.startX;
    const dy = e.clientY - panStateRef.current.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      panStateRef.current.didDrag = true;
    }
    panViewportRef.current.scrollLeft = panStateRef.current.scrollLeft - dx;
    panViewportRef.current.scrollTop = panStateRef.current.scrollTop - dy;
  };

  const handlePanEnd = () => {
    panStateRef.current.active = false;
    setTimeout(() => {
      panStateRef.current.didDrag = false;
    }, 0);
  };

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      setZoomLevel((z) => Math.max(50, Math.min(150, z + delta)));
    }
  };

  const selectPersonIfNotDragged = (p: PersonNode) => {
    if (panStateRef.current.didDrag) return;
    setSelectedPerson(p);
    setShowConnectForm(false);
  };

  const focusAndCenterPerson = (pid: string) => {
    setFocusedPersonId(pid);
    requestAnimationFrame(() => {
      const card = cardRefs.current[pid];
      card?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    });
  };

  const loadTree = useCallback(
    async (explicitFocalId?: string) => {
      setLoading(true);
      const focalParam = explicitFocalId ?? focusedPersonIdRef.current;
      const qs = focalParam ? `?focal_person_id=${encodeURIComponent(focalParam)}` : "";
      const [res, propRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/tree/${qs}`),
        apiRequest(`/api/v1/families/by-slug/${slug}/tree/proposals/`),
      ]);
      if (propRes.success && Array.isArray(propRes.data)) {
        setMergeSuggestions(
          propRes.data.filter(
            (p: any) => p.status === "PENDING" && p.change_type === "MERGE_SUGGESTION"
          )
        );
      }
      if (res.success && res.data) {
        const myPid: string | null = res.data.caller_person_id || null;
        setCallerPersonId(myPid);
        setCallerPendingPersonId(res.data.caller_pending_person_id || null);
        setPendingProposalsCount(res.data.pending_proposals_count || 0);
        setCanDirectEdit(Boolean(res.data.can_direct_edit));
        setMaxGeneration(Number(res.data.max_generation || res.data.total_generations || 0));

        const rawNodes = Array.isArray(res.data.nodes) ? res.data.nodes : [];
        const liveNodes: PersonNode[] = rawNodes.map((n: any) => ({
          id: n.id,
          firstName: n.data.firstName || "Relative",
          patronymic: n.data.fatherName || "",
          familyName: n.data.grandfatherName || "",
          fullName: n.data.fullName || n.data.firstName || "Relative",
          amharicName: n.data.amharicName || "",
          aliases: n.data.aliases || "",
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
          parentNames: Array.isArray(n.data.parentNames) ? n.data.parentNames : [],
          parents: Array.isArray(n.data.parents) ? n.data.parents : [],
          childIds: Array.isArray(n.data.childIds) ? n.data.childIds : [],
          partnerIds: Array.isArray(n.data.partnerIds) ? n.data.partnerIds : [],
          partners: Array.isArray(n.data.partners) ? n.data.partners : [],
          siblingClaimIds: Array.isArray(n.data.siblingClaimIds) ? n.data.siblingClaimIds : [],
          siblingClaims: Array.isArray(n.data.siblingClaims) ? n.data.siblingClaims : [],
          relativeSide: n.data.relativeSide || null,
          hasDuplicateName: Boolean(n.data.hasDuplicateName),
          motherName: n.data.motherName || "",
          parentsSummary: n.data.parentsSummary || "",
          spouseSummary: n.data.spouseSummary || "",
          disambiguationLabel: n.data.disambiguationLabel || "",
          isCurrentUser: myPid === n.id,
        }));
        const rawEdges = Array.isArray(res.data.edges) ? res.data.edges : [];
        const liveEdges: TreeEdge[] = rawEdges.map((e: any) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          relationshipType: e.data?.relationshipType || "BIOLOGICAL",
          isPartner: Boolean(e.data?.isPartner),
          isClaim: Boolean(e.data?.isClaim),
          relativeSide: e.data?.relativeSide || null,
        }));

        setPersons(liveNodes);
        setEdges(liveEdges);
        setSelectedPerson((prev) => (prev ? liveNodes.find((n) => n.id === prev.id) || null : null));

        if (!hasInitializedViewRef.current) {
          hasInitializedViewRef.current = true;
          setViewMode("SUBTREE");
        }

        if (!focalParam) {
          if (myPid) {
            setFocusedPersonId(myPid);
          } else if (liveNodes.length > 0) {
            const bestNode = [...liveNodes].sort((a, b) => {
              const scoreA =
                a.parentIds.length + a.childIds.length + a.partnerIds.length + a.siblingClaimIds.length;
              const scoreB =
                b.parentIds.length + b.childIds.length + b.partnerIds.length + b.siblingClaimIds.length;
              if (scoreB !== scoreA) return scoreB - scoreA;
              return a.generation - b.generation;
            })[0];
            setFocusedPersonId(bestNode.id);
          }
        }
      }
      setLoading(false);
    },
    [slug]
  );

  useEffect(() => {
    loadTree();
  }, [loadTree]);

  const personById = useMemo(() => {
    const map: Record<string, PersonNode> = {};
    for (const p of persons) map[p.id] = p;
    return map;
  }, [persons]);

  const focusedPerson = useMemo(() => {
    if (focusedPersonId && personById[focusedPersonId]) return personById[focusedPersonId];
    if (callerPersonId && personById[callerPersonId]) return personById[callerPersonId];
    return persons[0] || null;
  }, [focusedPersonId, callerPersonId, personById, persons]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return persons.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.amharicName.toLowerCase().includes(q) ||
        p.aliases.toLowerCase().includes(q) ||
        p.patronymic.toLowerCase().includes(q) ||
        p.familyName.toLowerCase().includes(q)
    );
  }, [persons, searchQuery]);

  const filteredPersons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return persons.filter((p) => {
      const matchesSearch =
        !q ||
        [
          p.fullName,
          p.amharicName,
          p.aliases,
          p.patronymic,
          p.familyName,
          p.birthPlace,
          p.motherName,
          p.spouseSummary,
          p.disambiguationLabel,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      const matchesGen = selectedGeneration === "ALL" || p.generation === selectedGeneration;
      return matchesSearch && matchesGen;
    });
  }, [persons, searchQuery, selectedGeneration]);

  const generationNumbers = useMemo(() => {
    return Array.from(new Set(persons.map((p) => p.generation))).sort((a, b) => a - b);
  }, [persons]);

  const visibleGenerationNumbers = useMemo(() => {
    return Array.from(new Set(filteredPersons.map((p) => p.generation))).sort((a, b) => a - b);
  }, [filteredPersons]);

  // Compute SVG relationship connectors directly from approved edges & rendered DOM card centers
  useEffect(() => {
    if (viewMode !== "NETWORK") {
      setSvgLines([]);
      return;
    }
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
          nextLines.push({ id: edge.id, d, isPartner: true, isNonBio: false, relativeSide: edge.relativeSide });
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
            isClaim: Boolean(edge.isClaim),
            relativeSide: edge.relativeSide,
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
  }, [viewMode, edges, filteredPersons, collapsedGenerations, zoomLevel, searchQuery, selectedGeneration]);

  const resetModalForm = (
    presetRelId = "",
    presetKind: "" | "CHILD_OF" | "PARENT_OF" | "PARTNER" | "SIBLING_OF" = "",
    presetGender: "MALE" | "FEMALE" | "OTHER" | "UNKNOWN" = "MALE"
  ) => {
    setNewFirstName("");
    setNewPatronymic("");
    setNewFamilyName("");
    setNewAmharicName("");
    setNewAliases("");
    setNewGender(presetGender);
    setNewIsLiving(true);
    setNewBirthYear("");
    setNewBirthDate("");
    setNewDeathYear("");
    setNewDeathDate("");
    setNewBirthPlace("");
    setNewBio("");
    setNewAvatarUrl("");
    setLinkToMyAccount(false);
    setRelExplanation("");
    setStartingPersonId(presetRelId || "");
    setStartingRelDirection(
      presetKind === "CHILD_OF"
        ? "CHILD"
        : presetKind === "PARENT_OF"
        ? "PARENT"
        : presetKind === "PARTNER"
        ? "PARTNER"
        : presetKind === "SIBLING_OF"
        ? "SIBLING"
        : ""
    );

    setFatherId("");
    setFatherRelType("BIOLOGICAL");
    setMotherId("");
    setMotherRelType("BIOLOGICAL");
    setExtraParentId("");
    setExtraParentRelType("ADOPTIVE");
    setShowExtraParent(false);
    setExtraRelKind("");
    setExtraRelTargetId("");
    setExtraRelType("MARRIED");

    if (presetKind === "CHILD_OF" && presetRelId && personById[presetRelId]) {
      const targetParent = personById[presetRelId];
      if (targetParent.gender === "FEMALE") {
        setMotherId(presetRelId);
      } else {
        setFatherId(presetRelId);
      }
    } else if (presetKind === "PARENT_OF" || presetKind === "PARTNER" || presetKind === "SIBLING_OF") {
      setExtraRelKind(presetKind);
      setExtraRelTargetId(presetRelId);
      setExtraRelType(presetKind === "PARTNER" ? "MARRIED" : "BIOLOGICAL");
    }

    setConfirmParentLinks(false);
    setQuickParentSlot(null);
    setQpFirstName("");
    setQpFatherName("");
    setQpBirthYear("");
    setQpIsLiving(true);
    setQpError(null);
    setModalError(null);
    setDuplicates([]);
    setSkipDuplicateWarning(false);
    setMemberVerificationDoc(EMPTY_MEMBER_DOC_DRAFT);
  };

  const applyStartingPersonDirection = (
    pid: string,
    dir: "" | "CHILD" | "PARENT" | "SIBLING" | "PARTNER"
  ) => {
    setStartingPersonId(pid);
    setStartingRelDirection(dir);
    setConfirmParentLinks(false);
    setFatherId("");
    setMotherId("");
    setExtraRelKind("");
    setExtraRelTargetId("");
    if (!pid || !dir || !personById[pid]) return;
    if (dir === "CHILD") {
      if (personById[pid].gender === "FEMALE") setMotherId(pid);
      else setFatherId(pid);
    } else if (dir === "PARENT") {
      setExtraRelKind("PARENT_OF");
      setExtraRelTargetId(pid);
      setExtraRelType("BIOLOGICAL");
    } else if (dir === "SIBLING") {
      setExtraRelKind("SIBLING_OF");
      setExtraRelTargetId(pid);
      setExtraRelType("BIOLOGICAL");
    } else if (dir === "PARTNER") {
      setExtraRelKind("PARTNER");
      setExtraRelTargetId(pid);
      setExtraRelType("MARRIED");
    }
  };

  const openAddModal = (
    presetRelId = "",
    presetKind: "" | "CHILD_OF" | "PARENT_OF" | "PARTNER" | "SIBLING_OF" = "",
    presetGender: "MALE" | "FEMALE" | "OTHER" | "UNKNOWN" = "MALE"
  ) => {
    resetModalForm(presetRelId, presetKind, presetGender);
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

  const handleQuickCreateParent = async () => {
    if (!quickParentSlot || !qpFirstName.trim()) {
      setQpError("First name is required.");
      return;
    }
    setQpError(null);
    setQpBusy(true);

    const dupRes = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/duplicates/`, {
      method: "POST",
      body: JSON.stringify({
        first_name: qpFirstName.trim(),
        father_name: qpFatherName.trim(),
        birth_year: qpBirthYear ? parseInt(qpBirthYear, 10) : undefined,
      }),
    });
    if (dupRes.success && Array.isArray(dupRes.data) && dupRes.data.length > 0) {
      const top = dupRes.data[0];
      setQpBusy(false);
      setQpError(
        `Possible existing relative found: "${top.full_name}" (${top.confidence_score}% match). Select them from the dropdown instead of creating a duplicate.`
      );
      return;
    }

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/`, {
      method: "POST",
      body: JSON.stringify({
        first_name: qpFirstName.trim(),
        father_name: qpFatherName.trim(),
        gender: quickParentSlot === "FATHER" ? "MALE" : "FEMALE",
        is_living: qpIsLiving,
        birth_year: qpBirthYear ? parseInt(qpBirthYear, 10) : null,
      }),
    });
    setQpBusy(false);

    if (!res.success || !res.data?.id) {
      setQpError(res.error?.message || "Could not create parent profile.");
      return;
    }

    const createdId = res.data.id as string;
    await loadTree();
    if (quickParentSlot === "FATHER") {
      setFatherId(createdId);
    } else {
      setMotherId(createdId);
    }
    setQuickParentSlot(null);
    setQpFirstName("");
    setQpFatherName("");
    setQpBirthYear("");
  };

  const selectedParentIds = useMemo(() => {
    const ids: string[] = [];
    if (fatherId) ids.push(fatherId);
    if (motherId && !ids.includes(motherId)) ids.push(motherId);
    if (showExtraParent && extraParentId && !ids.includes(extraParentId)) ids.push(extraParentId);
    return ids;
  }, [fatherId, motherId, showExtraParent, extraParentId]);

  const hasAnyRelationshipSelected = useMemo(() => {
    return Boolean(fatherId || motherId || (showExtraParent && extraParentId) || (extraRelKind && extraRelTargetId));
  }, [fatherId, motherId, showExtraParent, extraParentId, extraRelKind, extraRelTargetId]);

  const buildBundledRelationships = () => {
    const rels: any[] = [];
    const exp = relExplanation.trim();
    if (fatherId) {
      rels.push({
        relative_id: fatherId,
        relation_kind: "CHILD_OF",
        relationship_type: fatherRelType || "BIOLOGICAL",
        explanation: exp,
      });
    }
    if (motherId) {
      rels.push({
        relative_id: motherId,
        relation_kind: "CHILD_OF",
        relationship_type: motherRelType || "BIOLOGICAL",
        explanation: exp,
      });
    }
    if (showExtraParent && extraParentId) {
      rels.push({
        relative_id: extraParentId,
        relation_kind: "CHILD_OF",
        relationship_type: extraParentRelType || "ADOPTIVE",
        explanation: exp,
      });
    }
    if (extraRelKind && extraRelTargetId) {
      rels.push({
        relative_id: extraRelTargetId,
        relation_kind: extraRelKind,
        explanation: exp,
        relationship_type:
          extraRelKind === "PARTNER"
            ? extraRelType === "PARTNER" || extraRelType === "DIVORCED" || extraRelType === "WIDOWED"
              ? extraRelType
              : "MARRIED"
            : extraRelType || "BIOLOGICAL",
      });
    }
    return rels;
  };

  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFirstName.trim()) return;
    setModalError(null);

    if (fatherId && motherId && fatherId === motherId) {
      setModalError("Father and Mother cannot be the same person.");
      return;
    }
    if (extraRelKind && !extraRelTargetId) {
      setModalError("Please select the family member for the additional relationship (or clear it).");
      return;
    }
    if (hasAnyRelationshipSelected && !confirmParentLinks) {
      setModalError("Please review and check the confirmation box confirming the selected family relationships.");
      return;
    }

    // 1. Duplicate Check before creation unless user explicitly confirmed creating a distinct person
    if (!skipDuplicateWarning) {
      const parentIdsForCheck = [...selectedParentIds];
      if (extraRelKind === "SIBLING_OF" && extraRelTargetId && personById[extraRelTargetId]) {
        parentIdsForCheck.push(...personById[extraRelTargetId].parentIds);
      }

      const dupRes = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/duplicates/`, {
        method: "POST",
        body: JSON.stringify({
          first_name: newFirstName.trim(),
          father_name: newPatronymic.trim(),
          grandfather_name: newFamilyName.trim(),
          amharic_name: newAmharicName.trim(),
          aliases: newAliases.trim(),
          birth_year: newBirthYear ? parseInt(newBirthYear, 10) : undefined,
          birth_place: newBirthPlace.trim(),
          parent_ids: parentIdsForCheck,
        }),
      });
      if (!dupRes.success && dupRes.error?.code === "SESSION_EXPIRED") {
        setModalError(dupRes.error.message);
        return;
      }
      if (dupRes.success && Array.isArray(dupRes.data) && dupRes.data.length > 0) {
        setDuplicates(dupRes.data);
        return;
      }
    }

    const relationships = buildBundledRelationships();
    const payload: Record<string, any> = {
      first_name: newFirstName.trim(),
      father_name: newPatronymic.trim(),
      grandfather_name: newFamilyName.trim(),
      amharic_name: newAmharicName.trim(),
      aliases: newAliases.trim(),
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

    let docNote = "";
    if (memberVerificationDoc.file) {
      const createdId = res.data?.id && res.data?.first_name ? res.data.id : undefined;
      const docRes = await submitOptionalMemberVerification({
        familySlug: slug,
        targetPersonId: createdId || null,
        subjectType: "GENEALOGY_RECORD",
        doc: memberVerificationDoc,
        extraNote: `Added family member: ${[newFirstName, newPatronymic, newFamilyName].filter(Boolean).join(" ")}`,
      });
      if (!docRes.ok) {
        docNote = ` (${tr(docRes.error || "Optional supporting document failed to upload.")})`;
      }
    }

    setShowAddModal(false);
    setBanner({
      type: "success",
      text:
        (res.message ||
          (canDirectEdit
            ? "Relative saved to the shared Family Tree."
            : "Proposal submitted for Family Owner / Steward approval.")) + docNote,
    });
    await loadTree();
  };

  const handleUseExistingDuplicate = async (existingId: string) => {
    const rels = buildBundledRelationships();
    if (rels.length === 0) {
      setShowAddModal(false);
      if (personById[existingId]) setSelectedPerson(personById[existingId]);
      return;
    }

    setSubmitting(true);
    setModalError(null);
    let lastRes: any = { success: true };

    for (const rel of rels) {
      if (rel.relation_kind === "PARTNER") {
        lastRes = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/partner/`, {
          method: "POST",
          body: JSON.stringify({
            person1_id: existingId,
            person2_id: rel.relative_id,
            relationship_type: rel.relationship_type || "MARRIED",
          }),
        });
      } else if (rel.relation_kind === "CHILD_OF" || rel.relation_kind === "PARENT_OF") {
        const parentId = rel.relation_kind === "CHILD_OF" ? rel.relative_id : existingId;
        const childId = rel.relation_kind === "CHILD_OF" ? existingId : rel.relative_id;
        lastRes = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/parent-child/`, {
          method: "POST",
          body: JSON.stringify({
            parent_id: parentId,
            child_id: childId,
            relationship_type: rel.relationship_type || "BIOLOGICAL",
          }),
        });
      } else if (rel.relation_kind === "SIBLING_OF") {
        lastRes = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/${existingId}/relatives/`, {
          method: "POST",
          body: JSON.stringify({
            relation_kind: "SIBLING_OF",
            relative_id: rel.relative_id,
          }),
        });
      }
      if (!lastRes.success) break;
    }

    setSubmitting(false);
    if (!lastRes.success) {
      setModalError(lastRes.error?.message || "Failed to connect existing person.");
      return;
    }
    setShowAddModal(false);
    setBanner({
      type: "success",
      text: lastRes.message || "Connected existing relative without creating a duplicate.",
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

  const handleConnectExistingRelationship = async (
    e: React.FormEvent,
    conflictAction?: "QUEUE_CONFLICT"
  ) => {
    e.preventDefault();
    if (!selectedPerson || !connectTargetId || !connectConfirmed) return;
    setSubmitting(true);
    setConnectConflictInfo(null);

    let res;
    if (connectKind === "SIBLING_CLAIM") {
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationship-claims/`, {
        method: "POST",
        body: JSON.stringify({
          person_a_id: selectedPerson.id,
          person_b_id: connectTargetId,
          claim_kind: "SIBLING_CLAIM",
          relationship_label: "SIBLING",
          explanation: "Recorded as siblings while shared parents are not yet known.",
        }),
      });
    } else if (connectKind === "PARTNER") {
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/partner/`, {
        method: "POST",
        body: JSON.stringify({
          person1_id: selectedPerson.id,
          person2_id: connectTargetId,
          relationship_type:
            connectRelType === "PARTNER" || connectRelType === "DIVORCED" || connectRelType === "WIDOWED"
              ? connectRelType
              : "MARRIED",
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
          ...(conflictAction ? { conflict_action: conflictAction } : {}),
        }),
      });
    }

    setSubmitting(false);
    if (res.success) {
      setShowConnectForm(false);
      setConnectTargetId("");
      setConnectConfirmed(false);
      setConnectConflictInfo(null);
      setBanner({ type: "success", text: tr(res.message || "Relationship updated.") });
      await loadTree();
    } else if (res.error?.code === "BIOLOGICAL_PARENT_CONFLICT") {
      setConnectConflictInfo(tr(res.error?.message || "Conflicting biological parent recorded."));
    } else {
      setBanner({ type: "error", text: tr(res.error?.message || "Failed to connect relationship.") });
    }
  };

  const handleRemoveEdge = async (edgeId: string, isPartner: boolean) => {
    const rawId = edgeId.replace(/^(pc-|partner-)/, "");
    if (!confirm(tr("Remove this relationship connection from the family tree?"))) return;
    setSubmitting(true);
    const res = await apiRequest(
      `/api/v1/families/by-slug/${slug}/relationships/${isPartner ? "partner" : "parent-child"}/${rawId}/`,
      { method: "DELETE" }
    );
    setSubmitting(false);
    if (res.success) {
      setBanner({ type: "success", text: tr(res.message || "Relationship removed.") });
      await loadTree();
    } else {
      setBanner({ type: "error", text: tr(res.error?.message || "Could not remove relationship.") });
    }
  };

  const getRelationshipBadgeForCard = (p: PersonNode) => {
    if (focusedPerson && p.id === focusedPerson.id) {
      return p.isCurrentUser ? "Your Linked Profile · Focus" : "Tree Focus";
    }
    if (p.parentNames.length > 0) {
      return `Parents: ${p.parentNames.join(" & ")}`;
    }
    const parts: string[] = [];
    if (p.partnerIds.length > 0) parts.push("Partnered");
    if (p.childIds.length > 0) parts.push(`${p.childIds.length} child${p.childIds.length > 1 ? "ren" : ""}`);
    return parts.length > 0 ? parts.join(" · ") : "Parents not recorded";
  };

  const getEdgeStroke = (line: SvgConnector) => {
    if (line.isPartner) return "#7A7A7A";
    if (line.relativeSide === "MATERNAL") return "#2E6F64";
    if (line.relativeSide === "BOTH") return "#6D4C7D";
    if (line.relativeSide === "PATERNAL") return "#C18B58";
    if (line.relativeSide === "DESCENDANT") return "#8B5E3C";
    return "#C18B58";
  };

  // Suggested partner when clicking "Add Child for <Name>"
  const presetPrimaryParent = useMemo(() => {
    if (!fatherId && !motherId) return null;
    if (fatherId && !motherId) return personById[fatherId] || null;
    if (motherId && !fatherId) return personById[motherId] || null;
    return null;
  }, [fatherId, motherId, personById]);

  return (
    <div className="space-y-6 pb-16">
      {/* 1. TOP HEADER & TOOLBAR */}
      <div className="flex flex-col md:flex-row md:items-end justify-between pb-6 border-b border-[#EAE3D6] dark:border-[#242429] gap-4">
        <div>
          <div className="flex items-center space-x-2 text-[10px] uppercase tracking-widest text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold mb-1">
            <span>{tr("FAMILY CONNECTIONS")}</span>
            <span>·</span>
            <span className="text-[#C18B58]">
              {persons.length} {persons.length === 1 ? tr("relative") : tr("relatives")} ·{" "}
              {maxGeneration || generationNumbers.length || 0}{" "}
              {tr("Generations")}
            </span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{t("tree.title")}</h1>
          <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light mt-1">
            {tr("Explore paternal and maternal ancestry together across generations. Click any relative to inspect relationships or re-center the tree.")}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/${slug}/tree/kinship`}
            className="inline-flex items-center px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] transition-colors shadow-xs space-x-1.5"
          >
            <Calculator className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>{t("tree.findRelationship")}</span>
          </Link>

          <Link
            href={`/${slug}/tree/proposals`}
            className="inline-flex items-center px-3.5 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] transition-colors shadow-xs space-x-1.5"
          >
            <Clock className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>{t("tree.pendingProposals")}{pendingProposalsCount > 0 ? ` (${pendingProposalsCount})` : ""}</span>
          </Link>

          <button
            onClick={() => openAddModal()}
            className="inline-flex items-center px-4 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{canDirectEdit ? t("tree.addMember") : tr("Propose Relative")}</span>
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
        <div className="p-3.5 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center space-x-2 text-[#5A5A5A] dark:text-[#A1A1AA]">
            <UserCheck className="w-4 h-4 text-[#C18B58]" />
            <span>
              {callerPendingPersonId
                ? `${tr("Your request to link your account to")} "${personById[callerPendingPersonId]?.fullName || tr("profile")}" ${tr("is awaiting Owner verification.")}`
                : tr('Your KinKeep account is not yet linked to your profile in this tree. Click your node below to link your account and unlock automatic "Find My Relationship".')}
            </span>
          </div>
          <Link href={`/${slug}/tree/kinship`} className="font-semibold text-[#C18B58] hover:underline">
            {tr("Go to Find My Relationship")} &rarr;
          </Link>
        </div>
      )}

      {!loading && mergeSuggestions.length > 0 && (
        <div className="rounded-2xl border border-[#C18B58]/50 bg-[#FBF7F0] dark:bg-[#1E1913] p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#9A6839] dark:text-[#E5B88B]">
              <Sparkles className="w-4 h-4 text-[#C18B58]" />
              <span>
                {tr("Suggested Profile Merges from Invitations")} ({mergeSuggestions.length})
              </span>
            </div>
            <span className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("New member profiles closely match relatives already in your Family Tree.")}
            </span>
          </div>

          <div className="space-y-2.5">
            {mergeSuggestions.map((ms) => {
              const payload = ms.payload || {};
              const sub = payload.submitted_person || {};
              const submittedName =
                [sub.first_name, sub.father_name, sub.grandfather_name].filter(Boolean).join(" ") ||
                payload.submitted_user_name ||
                tr("Invited Relative");
              const matchedName = payload.matched_person_name || ms.target_person_name || tr("Existing Profile");
              const reasons: string[] = Array.isArray(payload.match_reasons) ? payload.match_reasons : [];
              const busy = mergeBusyId === ms.id;

              const decideMerge = async (action: "approve" | "reject", mode?: "MERGE" | "CREATE_SEPARATE") => {
                setMergeBusyId(ms.id);
                const actionRes = await apiRequest(
                  `/api/v1/families/by-slug/${slug}/tree/proposals/${ms.id}/${action}/`,
                  {
                    method: "POST",
                    body: JSON.stringify(mode ? { mode } : {}),
                  }
                );
                setMergeBusyId(null);
                if (actionRes.success) {
                  setBanner({
                    type: "success",
                    text:
                      action === "reject"
                        ? tr("Merge suggestion dismissed.")
                        : mode === "CREATE_SEPARATE"
                        ? tr("Added as a separate relative on the Family Tree.")
                        : tr("Profiles merged cleanly and user account linked!"),
                  });
                  await loadTree();
                } else {
                  setBanner({
                    type: "error",
                    text: actionRes.error?.message || tr("Could not process merge suggestion."),
                  });
                }
              };

              return (
                <div
                  key={ms.id}
                  className="rounded-xl border border-[#EAE3D6] dark:border-[#2C2823] bg-white dark:bg-[#141417] p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {submittedName} <span className="text-[#C18B58]">↔</span> {matchedName}{" "}
                      {payload.confidence_score ? (
                        <span className="ml-1 inline-flex rounded-full bg-[#C18B58]/15 px-2 py-0.5 text-[10px] font-bold text-[#C18B58]">
                          {payload.confidence_score}% {tr("match")}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-[#736B5E] dark:text-[#A1A1AA]">
                      {payload.submitted_user_email ? `${payload.submitted_user_email} · ` : ""}
                      {reasons.length > 0 ? reasons.join(", ") : tr("Matched by name and lineage attributes")}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => decideMerge("approve", "MERGE")}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#C18B58] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#A97544] disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                      {tr("Merge Profiles")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => decideMerge("approve", "CREATE_SEPARATE")}
                      className="rounded-lg border border-[#EAE3D6] dark:border-[#242429] px-3 py-1.5 text-[11px] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] hover:bg-[#FAF8F5] dark:hover:bg-[#1D1D22] disabled:opacity-50"
                    >
                      {tr("Keep Separate")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => decideMerge("reject")}
                      className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[#736B5E] dark:text-[#A1A1AA] hover:text-red-600 disabled:opacity-50"
                    >
                      {tr("Dismiss")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. STREAMLINED CONTROLS BAR: 3 VIEWS, PERSPECTIVE PERSON SELECTOR, UNIFIED SEARCH & ZOOM */}
      <div className="bg-white dark:bg-[#141417] p-3.5 rounded-xl border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.02)] flex flex-wrap items-center justify-between gap-3">
        {/* Clean 3-Mode Perspective Switcher */}
        <div className="flex flex-wrap items-center rounded-lg border border-[#D5C9B8] dark:border-[#34343C] p-0.5 bg-[#F6F1E9]/60 dark:bg-[#14110E] text-xs gap-0.5">
          {[
            { id: "SUBTREE", label: tr("Focused Tree"), icon: Users },
            { id: "DUAL_SIDE", label: tr("Ancestors"), icon: ChevronUp },
            { id: "NETWORK", label: tr("Complete Tree"), icon: GitFork },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setViewMode(tab.id as "SUBTREE" | "DUAL_SIDE" | "NETWORK");
                  if (tab.id === "DUAL_SIDE" && ancestorDepth === 0) setAncestorDepth(2);
                }}
                className={`cursor-pointer px-3 py-1.5 rounded-md font-semibold flex items-center space-x-1.5 transition-colors ${
                  active
                    ? "bg-[#C18B58] text-white shadow-xs"
                    : "text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Selected Top-Perspective Person Selector */}
        {persons.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Target className="w-3.5 h-3.5 text-[#C18B58]" />
            <select
              value={focusedPerson?.id || ""}
              onChange={(e) => focusAndCenterPerson(e.target.value)}
              className="max-w-[260px] px-2.5 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              aria-label={tr("Center tree on relative")}
            >
              {persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {tr("Top Person:")} {p.fullName}
                  {p.isCurrentUser ? ` (${tr("You")})` : ""}
                  {p.hasDuplicateName && p.disambiguationLabel ? ` — ${p.disambiguationLabel}` : ""}
                </option>
              ))}
            </select>
            {callerPersonId && focusedPerson?.id !== callerPersonId && (
              <button
                type="button"
                onClick={() => focusAndCenterPerson(callerPersonId)}
                className="cursor-pointer px-2.5 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-[#2B2B2B] dark:text-[#F4EDE2] hover:bg-[#F6F1E9] dark:hover:bg-[#231D17] text-xs font-medium flex items-center space-x-1"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#C18B58]" />
                <span>{tr("Me")}</span>
              </button>
            )}
          </div>
        )}

        {/* Unified Global Search & Single Zoom Control */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#7A7A7A] dark:text-[#A1A1AA]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr("Search relatives (EN/አማርኛ)...")}
              className="w-full pl-8 pr-4 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] placeholder:text-[#9A9A9A] focus:outline-none focus:ring-1 focus:ring-[#C18B58] bg-white dark:bg-[#14110E]"
            />
            {searchQuery.trim() && searchMatches.length > 0 && viewMode !== "NETWORK" && (
              <div className="absolute left-0 right-0 top-9 z-40 rounded-xl border border-[#EAE3D6] dark:border-[#342B22] bg-white dark:bg-[#1D1814] shadow-xl max-h-56 overflow-y-auto divide-y divide-[#F6F1E9] dark:divide-[#2B241D]">
                {searchMatches.slice(0, 8).map((match) => (
                  <button
                    key={match.id}
                    type="button"
                    onClick={() => {
                      focusAndCenterPerson(match.id);
                      setViewMode("SUBTREE");
                      setSearchQuery("");
                    }}
                    className="cursor-pointer w-full text-left px-3 py-2 text-xs hover:bg-[#FAF5EE] dark:hover:bg-[#231D17] flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-[#2B2B2B] dark:text-[#F4EDE2] truncate">{match.fullName}</span>
                    <span className="text-[10px] text-[#C18B58] shrink-0">G{match.generation}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {viewMode === "NETWORK" && (
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-[#7A7A7A] dark:text-[#A1A1AA] text-[11px]">{tr("Filter:")}</span>
              <select
                value={selectedGeneration}
                onChange={(e) =>
                  setSelectedGeneration(e.target.value === "ALL" ? "ALL" : Number(e.target.value))
                }
                className="px-2.5 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3D3328] text-xs text-[#2B2B2B] dark:text-[#F4EDE2] bg-white dark:bg-[#14110E] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
              >
                <option value="ALL">{tr("All Generations")} ({generationNumbers.length || 0})</option>
                {generationNumbers.map((g) => (
                  <option key={g} value={g}>
                    {tr("Generation")} {g}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center border border-[#D5C9B8] dark:border-[#3D3328] rounded-md overflow-hidden bg-white dark:bg-[#14110E]">
            <button
              type="button"
              onClick={() => setZoomLevel(Math.max(55, zoomLevel - 15))}
              className="cursor-pointer p-1.5 hover:bg-[#F6F1E9] dark:hover:bg-[#231D17] text-[#5A5A5A] dark:text-[#B9AA95]"
              title={tr("Zoom out")}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono text-[#2B2B2B] dark:text-[#F4EDE2] border-x border-[#D5C9B8] dark:border-[#3D3328]">
              {zoomLevel}%
            </span>
            <button
              type="button"
              onClick={() => setZoomLevel(Math.min(145, zoomLevel + 15))}
              className="cursor-pointer p-1.5 hover:bg-[#F6F1E9] dark:hover:bg-[#231D17] text-[#5A5A5A] dark:text-[#B9AA95]"
              title={tr("Zoom in")}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomLevel(100);
                if (focusedPerson?.id) focusAndCenterPerson(focusedPerson.id);
              }}
              className="cursor-pointer p-1.5 hover:bg-[#F6F1E9] dark:hover:bg-[#231D17] text-[#5A5A5A] dark:text-[#B9AA95] border-l border-[#D5C9B8] dark:border-[#3D3328]"
              title={tr("Reset Zoom & Center")}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. VISUAL FAMILY TREE CANVAS (Click & Drag Pan + Ctrl-Wheel Zoom Supported) */}
      <div
        ref={panViewportRef}
        onMouseDown={handlePanStart}
        onMouseMove={handlePanMove}
        onMouseUp={handlePanEnd}
        onMouseLeave={handlePanEnd}
        onWheel={handleViewportWheel}
        className="bg-white dark:bg-[#1D1814] rounded-2xl border border-[#EAE3D6] dark:border-[#342B22] shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-6 sm:p-8 overflow-auto min-h-[540px] max-h-[80vh] cursor-grab active:cursor-grabbing select-none"
      >
        {loading ? (
          <div className="min-h-[400px] flex flex-col items-center justify-center text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
            <Loader2 className="w-6 h-6 animate-spin text-[#C18B58] mb-2" />
            <span>{tr("Loading family tree from database...")}</span>
          </div>
        ) : persons.length === 0 ? (
          <div className="min-h-[400px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
            <div className="w-14 h-14 rounded-full bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#C18B58] flex items-center justify-center">
              <GitFork className="w-7 h-7" />
            </div>
            <h2 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#F4EDE2]">
              {tr("Start building your family history.")}
            </h2>
            <p className="text-xs text-[#5A5A5A] dark:text-[#B9AA95] leading-relaxed">
              {tr("No relatives have been added to this Family Space yet. Add yourself, your parents, or grandparents to begin recording generations.")}
            </p>
            <button
              onClick={() => openAddModal()}
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold shadow-sm transition-colors space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>+ {tr("Add Your First Family Member")}</span>
            </button>
          </div>
        ) : viewMode === "DUAL_SIDE" && focusedPerson ? (
          <div
            className="min-w-full transition-transform"
            style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top left" }}
          >
            <DualSideFamilyTreeView
              perspective="DUAL_SIDE"
              focusedPerson={focusedPerson}
              persons={persons}
              personById={personById}
              ancestorDepth={ancestorDepth}
              descendantDepth={descendantDepth}
              onChangeAncestorDepth={setAncestorDepth}
              onChangeDescendantDepth={setDescendantDepth}
              onSelectPerson={selectPersonIfNotDragged}
              onFocusPerson={(pid) => {
                focusAndCenterPerson(pid);
                setViewMode("SUBTREE");
              }}
              onQuickAddParent={(childId, gender) => openAddModal(childId, "PARENT_OF", gender)}
            />
          </div>
        ) : viewMode === "SUBTREE" && focusedPerson ? (
          <SubtreeHierarchyView
            rootPerson={focusedPerson}
            persons={persons}
            personById={personById}
            zoomLevel={zoomLevel}
            onSelectPerson={selectPersonIfNotDragged}
            onFocusPerson={(pid) => focusAndCenterPerson(pid)}
          />
        ) : (
          <div
            ref={canvasRef}
            className="relative w-max min-w-full space-y-12 transition-all"
            style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top left" }}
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
                  stroke={line.isClaim ? "#9C6635" : getEdgeStroke(line)}
                  strokeWidth={line.isClaim ? 1.5 : 2}
                  strokeDasharray={
                    line.isPartner ? "5 4" : line.isClaim ? "3 3" : line.isNonBio ? "6 3" : undefined
                  }
                  opacity={0.78}
                />
              ))}
            </svg>

            {visibleGenerationNumbers.map((gen) => {
              const tierPersons = filteredPersons.filter((p) => p.generation === gen);
              if (tierPersons.length === 0) return null;
              const isCollapsed = Boolean(collapsedGenerations[gen]);
              return (
                <div key={gen} className="relative z-10 space-y-5">
                  <div className="flex items-center space-x-3 pb-2 border-b border-[#F6F1E9] dark:border-[#242429]">
                    <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#C18B58]">
                      GENERATION {gen} ({tierPersons.length})
                    </span>
                    <div className="flex-1 h-[1px] bg-[#EAE3D6]" />
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedGenerations((prev) => ({ ...prev, [gen]: !prev[gen] }))
                      }
                      className="text-[11px] font-medium text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] inline-flex items-center space-x-1"
                    >
                      {isCollapsed ? (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>{tr("Expand")}</span>
                        </>
                      ) : (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>{tr("Collapse")}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {!isCollapsed && (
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
                            isFocused={focusedPerson?.id === person.id}
                            onSelect={() => {
                              setSelectedPerson(person);
                              setShowConnectForm(false);
                            }}
                            onFocus={() => {
                              focusAndCenterPerson(person.id);
                              setViewMode("SUBTREE");
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {filteredPersons.length === 0 && persons.length > 0 && (
              <p className="text-center text-xs text-[#7A7A7A] dark:text-[#A1A1AA] py-12">
                {tr("No relatives match your search or generation filter.")}
              </p>
            )}
          </div>
        )}

        {/* Tree Canvas Legend */}
        <div className="mt-10 pt-5 border-t border-[#EAE3D6] dark:border-[#242429] flex flex-wrap items-center justify-between text-xs text-[#7A7A7A] dark:text-[#A1A1AA] gap-4">
          <div className="flex flex-wrap items-center space-x-5 gap-y-2">
            <div className="flex items-center space-x-2">
              <div className="w-4 h-[2px] bg-[#C18B58]" />
              <span>{tr("Paternal lineage")}</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-[2px] bg-[#2E6F64]" />
              <span>{tr("Maternal lineage")}</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-[2px] border-t-2 border-dashed border-[#7A7A7A]" />
              <span>{tr("Spouse / Union or Non-biological edge")}</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span>{tr("You (Linked Profile)")}</span>
            </div>
          </div>
          <span className="text-[11px] italic">
            {tr("All sides and links strictly reflect confirmed database relationships relative to the focused person")}
          </span>
        </div>
      </div>

      {/* 4. SLIDE-OVER PERSON PROFILE DRAWER */}
      {selectedPerson && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end bg-black/40 backdrop-blur-xs transition-opacity">
          <div className="w-full max-w-md bg-white dark:bg-[#141417] h-full shadow-2xl border-l border-[#EAE3D6] dark:border-[#242429] flex flex-col justify-between overflow-y-auto">
            <div>
              {/* Drawer Header */}
              <div className="p-6 bg-[#F6F1E9]/60 dark:bg-[#1A1612] border-b border-[#EAE3D6] dark:border-[#242429] flex items-start justify-between">
                <div className="flex items-center space-x-3.5">
                  {selectedPerson.avatarUrl ? (
                    <img
                      src={resolveMediaUrl(selectedPerson.avatarUrl)}
                      alt={selectedPerson.fullName}
                      className="w-14 h-14 rounded-full object-cover border border-[#EAE3D6] dark:border-[#242429]"
                    />
                  ) : (
                    <div
                      className={`w-14 h-14 rounded-full ${selectedPerson.avatarColor} text-white flex items-center justify-center font-serif font-bold text-xl shadow-xs`}
                    >
                      {selectedPerson.firstName.charAt(0)}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center flex-wrap gap-2">
                      <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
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
                  className="p-1 rounded-md text-[#7A7A7A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] hover:bg-white dark:hover:bg-[#1C1C22]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Content */}
              <div className="p-6 space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const pid = selectedPerson.id;
                      focusAndCenterPerson(pid);
                      setViewMode("SUBTREE");
                      setSelectedPerson(null);
                    }}
                    className="cursor-pointer py-2 px-3 rounded-md bg-[#C18B58] text-white hover:bg-[#b07d4b] font-semibold flex items-center justify-center space-x-1.5"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{tr("Put at Top of Tree")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const pid = selectedPerson.id;
                      focusAndCenterPerson(pid);
                      setViewMode("DUAL_SIDE");
                      setSelectedPerson(null);
                    }}
                    className="cursor-pointer py-2 px-3 rounded-md bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58]/50 text-[#9C6635] dark:text-[#E4BD88] hover:bg-[#F3E9DB] font-semibold flex items-center justify-center space-x-1.5"
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span>{tr("View Ancestors")}</span>
                  </button>
                </div>

                <div className="space-y-2 p-3.5 bg-[#F6F1E9]/40 dark:bg-[#1A1612] rounded-xl border border-[#EAE3D6] dark:border-[#242429]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#5A5A5A] dark:text-[#A1A1AA] flex items-center">
                      <Calendar className="w-3.5 h-3.5 mr-1.5 text-[#C18B58]" /> Lifespan
                    </span>
                    <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {selectedPerson.birthYear} –{" "}
                      {selectedPerson.isLiving ? "Present (Living)" : selectedPerson.deathYear || "Deceased"}
                    </span>
                  </div>
                  {selectedPerson.birthPlace && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#5A5A5A] dark:text-[#A1A1AA] flex items-center">
                        <MapPin className="w-3.5 h-3.5 mr-1.5 text-[#C18B58]" /> Birthplace
                      </span>
                      <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{selectedPerson.birthPlace}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA]">
                    Biography
                  </h4>
                  <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light leading-relaxed">
                    {selectedPerson.bio || "No biography recorded yet."}
                  </p>
                </div>

                {/* Recorded Connections */}
                <div className="space-y-2">
                  <h4 className="text-[11px] uppercase font-bold tracking-wider text-[#7A7A7A] dark:text-[#A1A1AA]">
                    {tr("Recorded Connections")}
                  </h4>
                  <div className="p-3 bg-[#F6F1E9]/40 dark:bg-[#1A1612] rounded-xl border border-[#EAE3D6] dark:border-[#242429] space-y-2">
                    <div>
                      <strong>{tr("Parents:")}</strong>{" "}
                      {selectedPerson.parentIds.length === 0 ? (
                        <span className="text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Not recorded")}</span>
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
                                  className="text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-[#C18B58] font-medium text-left"
                                >
                                  {personById[pid]?.fullName || tr("Unknown")}{" "}
                                  {pcEdge ? `(${tr(pcEdge.relationshipType.toLowerCase())})` : ""}
                                </button>
                                {canDirectEdit && pcEdge && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEdge(pcEdge.id, false)}
                                    className="text-[10px] text-red-600 hover:underline"
                                  >
                                    {tr("Remove")}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <strong>{tr("Partners:")}</strong>{" "}
                      {selectedPerson.partnerIds.length === 0 ? (
                        <span className="text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("None recorded")}</span>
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
                                  className="text-[#2B2B2B] dark:text-[#FAFAFA] hover:text-[#C18B58] font-medium text-left"
                                >
                                  {personById[pid]?.fullName || tr("Unknown")}
                                </button>
                                {canDirectEdit && ptEdge && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEdge(ptEdge.id, true)}
                                    className="text-[10px] text-red-600 hover:underline"
                                  >
                                    {tr("Remove")}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <strong className="block mb-1">{tr("Children:")}</strong>
                      {selectedPerson.childIds.length === 0 ? (
                        <span className="text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("None recorded")}</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedPerson.childIds.map((cid) => {
                            const childObj = personById[cid];
                            if (!childObj) return null;
                            return (
                              <button
                                key={cid}
                                type="button"
                                onClick={() => {
                                  setSelectedPerson(childObj);
                                  focusAndCenterPerson(childObj.id);
                                }}
                                className="px-2.5 py-1 rounded-full bg-[#FAF5EE] dark:bg-[#231D17] border border-[#EAE3D6] dark:border-[#342B22] text-[11px] font-medium text-[#2B2B2B] dark:text-[#F4EDE2] hover:border-[#C18B58]"
                              >
                                {childObj.fullName}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = selectedPerson.id;
                        setSelectedPerson(null);
                        openAddModal(targetId, "CHILD_OF");
                      }}
                      className="text-xs font-semibold text-[#C18B58] hover:underline flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Child for {selectedPerson.firstName}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = selectedPerson.id;
                        setSelectedPerson(null);
                        openAddModal(targetId, "PARENT_OF");
                      }}
                      className="text-xs font-semibold text-[#2E6F64] hover:underline flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Parent for {selectedPerson.firstName}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = selectedPerson.id;
                        setSelectedPerson(null);
                        openAddModal(targetId, "SIBLING_OF");
                      }}
                      className="text-xs font-semibold text-[#6D4C7D] hover:underline flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{tr("Add Sibling for")} {selectedPerson.firstName}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedRelModal({
                          person: selectedPerson,
                          option: selectedPerson.gender === "MALE" ? "WIFE" : selectedPerson.gender === "FEMALE" ? "HUSBAND" : "PARTNER",
                        });
                      }}
                      className="text-xs font-semibold text-[#9C6635] hover:underline flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{tr("Add Spouse (Wife / Husband)")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedRelModal({
                          person: selectedPerson,
                          option: "UNCLE",
                        });
                      }}
                      className="text-xs font-semibold text-[#2E6F64] hover:underline flex items-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{tr("Add Extended Relative (Uncle, Aunt, Grandparent...)")}</span>
                    </button>
                  </div>
                </div>

                {/* Connect to another existing relative (never silently selects persons[0]) */}
                {persons.length > 1 && (
                  <div className="space-y-2 pt-1 border-t border-[#F6F1E9] dark:border-[#242429]">
                    <button
                      type="button"
                      onClick={() => {
                        setShowConnectForm(!showConnectForm);
                        setConnectTargetId("");
                        setConnectConfirmed(false);
                        setConnectConflictInfo(null);
                      }}
                      className="text-xs font-semibold text-[#C18B58] hover:underline flex items-center space-x-1"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>
                        {canDirectEdit
                          ? "Connect to Another Existing Relative"
                          : "Propose Connection to Existing Relative"}
                      </span>
                    </button>

                    {showConnectForm && (
                      <form onSubmit={(e) => handleConnectExistingRelationship(e)} className="p-3 rounded-xl bg-[#F6F1E9]/50 border border-[#EAE3D6] dark:border-[#242429] space-y-2.5">
                        {connectConflictInfo && (
                          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-2">
                            <p className="font-semibold">{tr("Biological Parent Conflict Detected")}</p>
                            <p>{connectConflictInfo}</p>
                            <button
                              type="button"
                              onClick={(e) => handleConnectExistingRelationship(e as any, "QUEUE_CONFLICT")}
                              className="px-2.5 py-1 rounded bg-amber-700 text-white font-semibold hover:bg-amber-800"
                            >
                              {tr("Queue Conflict for Manager Review (Preserve Existing)")}
                            </button>
                          </div>
                        )}
                        <select
                          value={connectKind}
                          onChange={(e) => {
                            setConnectKind(e.target.value as any);
                            setConnectConfirmed(false);
                            setConnectConflictInfo(null);
                          }}
                          className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                        >
                          <option value="CHILD_OF">{selectedPerson.firstName} {tr("is Child of...")}</option>
                          <option value="PARENT_OF">{selectedPerson.firstName} {tr("is Parent of...")}</option>
                          <option value="PARTNER">{selectedPerson.firstName} {tr("is Spouse/Partner of...")}</option>
                          <option value="SIBLING_CLAIM">{selectedPerson.firstName} {tr("is Sibling of (when parents unknown)...")}</option>
                        </select>
                        <select
                          value={connectTargetId}
                          onChange={(e) => {
                            setConnectTargetId(e.target.value);
                            setConnectConfirmed(false);
                            setConnectConflictInfo(null);
                          }}
                          className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                        >
                          <option value="">-- {tr("Select relative explicitly")} --</option>
                          {persons
                            .filter((p) => p.id !== selectedPerson.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.fullName}
                              </option>
                            ))}
                        </select>
                        {connectKind !== "SIBLING_CLAIM" && (
                        <select
                          value={connectRelType}
                          onChange={(e) => {
                            setConnectRelType(e.target.value);
                            setConnectConflictInfo(null);
                          }}
                          className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                        >
                          {connectKind === "PARTNER" ? (
                            <>
                              <option value="MARRIED">{tr("Married")}</option>
                              <option value="PARTNER">{tr("Partner")}</option>
                              <option value="DIVORCED">{tr("Divorced")}</option>
                              <option value="WIDOWED">{tr("Widowed")}</option>
                            </>
                          ) : (
                            <>
                              <option value="BIOLOGICAL">{tr("Biological")}</option>
                              <option value="ADOPTIVE">{tr("Adoptive")}</option>
                              <option value="STEP">{tr("Step")}</option>
                              <option value="FOSTER">{tr("Foster")}</option>
                            </>
                          )}
                        </select>
                        )}
                        {connectTargetId && personById[connectTargetId] && (
                          <div className="p-2.5 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] space-y-2">
                            <p className="text-[11px] text-[#2B2B2B] dark:text-[#FAFAFA]">
                              {tr("Confirm:")}{" "}
                              <strong>
                                {connectKind === "CHILD_OF"
                                  ? `${personById[connectTargetId].fullName} ${tr("is parent of")} ${selectedPerson.fullName}`
                                  : connectKind === "PARENT_OF"
                                  ? `${selectedPerson.fullName} ${tr("is parent of")} ${personById[connectTargetId].fullName}`
                                  : connectKind === "SIBLING_CLAIM"
                                  ? `${selectedPerson.fullName} & ${personById[connectTargetId].fullName} ${tr("are siblings (parentage unconfirmed)")}`
                                  : `${selectedPerson.fullName} & ${personById[connectTargetId].fullName} ${tr("are partners")}`}
                              </strong>
                              {connectKind !== "SIBLING_CLAIM" ? ` (${tr(connectRelType.toLowerCase())})` : ""}.
                            </p>
                            <label className="flex items-center space-x-2 text-[11px] text-[#2B2B2B] dark:text-[#FAFAFA] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={connectConfirmed}
                                onChange={(e) => setConnectConfirmed(e.target.checked)}
                                className="rounded border-[#D5C9B8] dark:border-[#34343C] text-[#C18B58]"
                              />
                              <span>{tr("I confirm this relationship connection")}</span>
                            </label>
                          </div>
                        )}
                        <button
                          type="submit"
                          disabled={submitting || !connectTargetId || !connectConfirmed}
                          className="w-full py-1.5 rounded bg-[#2B2B2B] text-white text-xs font-semibold hover:bg-black disabled:opacity-50"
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
                    className="w-full py-2 px-3 rounded-md border border-[#C18B58] text-[#9C6635] hover:bg-[#FAF5EE] dark:hover:bg-[#241E17] text-xs font-semibold flex items-center justify-center space-x-1.5"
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
            <div className="p-6 border-t border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] space-y-2">
              <Link
                href={`/${slug}/tree/person/${selectedPerson.id}`}
                className="w-full py-2.5 px-4 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white text-xs font-semibold text-center block transition-colors shadow-sm"
              >
                View &amp; Edit Full Family Member Profile &rarr;
              </Link>
              <button
                onClick={() => setSelectedPerson(null)}
                className="w-full py-2 text-xs text-[#7A7A7A] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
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
          <div className="bg-white dark:bg-[#141417] rounded-2xl max-w-2xl w-full p-7 border border-[#EAE3D6] dark:border-[#242429] shadow-2xl space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold">
                  {canDirectEdit ? "GENEALOGY REGISTRATION" : "PROPOSE FAMILY MEMBER (REQUIRES OWNER APPROVAL)"}
                </span>
                <h3 className="font-serif text-2xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA] mt-0.5">
                  {canDirectEdit ? "Add Family Member" : "Propose Missing Relative"}
                </h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-md text-[#7A7A7A] dark:text-[#A1A1AA] hover:text-[#2B2B2B]"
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
                    <p className="font-bold">{tr("Possible Existing Relative Found")}</p>
                    <p className="text-[11px] text-amber-800">
                      {tr("To prevent duplicates, review these matches before creating a new person:")}
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {duplicates.map((dup) => (
                    <div
                      key={dup.id}
                      className="p-3 bg-white dark:bg-[#141417] rounded-lg border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                          {dup.full_name}
                          {dup.amharic_name ? ` (${dup.amharic_name})` : ""}
                          {dup.birth_year ? ` · ${tr("Born")} ${dup.birth_year}` : ""}
                          {dup.birth_place ? ` · ${dup.birth_place}` : ""}
                        </p>
                        {dup.aliases && (
                          <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">{tr("Aliases:")} {dup.aliases}</p>
                        )}
                        <p className="text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA]">
                          {dup.match_reasons.join(" · ")} ({dup.confidence_score}% {tr("match")})
                        </p>
                        <div className="text-[11px] text-[#5A5A5A] dark:text-[#A1A1AA] flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>
                            <strong>{tr("Parents:")}</strong>{" "}
                            {dup.known_parents && dup.known_parents.length > 0
                              ? dup.known_parents.map((p) => p.full_name).join(", ")
                              : tr("None recorded")}
                          </span>
                          {dup.known_partners && dup.known_partners.length > 0 && (
                            <span>
                              <strong>{tr("Partners:")}</strong>{" "}
                              {dup.known_partners.map((p) => p.full_name).join(", ")}
                            </span>
                          )}
                          {dup.known_children && dup.known_children.length > 0 && (
                            <span>
                              <strong>{tr("Children:")}</strong>{" "}
                              {dup.known_children.map((c) => c.full_name).join(", ")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={`/${slug}/tree/person/${dup.id}`}
                          className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] text-[#2B2B2B] dark:text-[#FAFAFA] text-[11px] font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22]"
                        >
                          {tr("Inspect")}
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleUseExistingDuplicate(dup.id)}
                          className="px-2.5 py-1.5 rounded bg-[#C18B58] text-white text-[11px] font-semibold hover:bg-[#b07d4b]"
                        >
                          Use Existing
                        </button>
                      </div>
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
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("First Name *")}</label>
                  <input
                    type="text"
                    required
                    value={newFirstName}
                    onChange={(e) => {
                      setNewFirstName(e.target.value);
                      setDuplicates([]);
                      setSkipDuplicateWarning(false);
                    }}
                    placeholder={tr("e.g. Kidanemariam")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Father's Name")}</label>
                  <input
                    type="text"
                    value={newPatronymic}
                    onChange={(e) => {
                      setNewPatronymic(e.target.value);
                      setDuplicates([]);
                      setSkipDuplicateWarning(false);
                    }}
                    placeholder={tr("e.g. Mikre")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Grandfather's Name")}</label>
                  <input
                    type="text"
                    value={newFamilyName}
                    onChange={(e) => setNewFamilyName(e.target.value)}
                    placeholder={tr("Optional")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
              </div>

              {/* Ethiopian / Amharic Script & Alternate Names */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {t("tree.amharicName")}
                  </label>
                  <input
                    type="text"
                    data-keyboard-mode="amharic"
                    lang="am"
                    dir="ltr"
                    value={newAmharicName}
                    onChange={(e) => setNewAmharicName(e.target.value)}
                    placeholder={tr("e.g. ኪዳነማርያም ሚክሬ")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">
                    {t("tree.aliases")}
                  </label>
                  <input
                    type="text"
                    value={newAliases}
                    onChange={(e) => setNewAliases(e.target.value)}
                    placeholder={tr("Comma-separated e.g. Kal, Kalkidan M.")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
              </div>

              {/* Gender & Living Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Gender")}</label>
                  <select
                    value={newGender}
                    onChange={(e) => setNewGender(e.target.value as any)}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="MALE">{tr("Male")}</option>
                    <option value="FEMALE">{tr("Female")}</option>
                    <option value="OTHER">{tr("Other")}</option>
                    <option value="UNKNOWN">{tr("Unknown")}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Status")}</label>
                  <select
                    value={newIsLiving ? "LIVING" : "DECEASED"}
                    onChange={(e) => setNewIsLiving(e.target.value === "LIVING")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  >
                    <option value="LIVING">{tr("Living")}</option>
                    <option value="DECEASED">{tr("Deceased")}</option>
                  </select>
                </div>
              </div>

              {/* Birth & Death Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Birth Year")}</label>
                  <input
                    type="number"
                    value={newBirthYear}
                    onChange={(e) => setNewBirthYear(e.target.value)}
                    placeholder={tr("e.g. 1968")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Birth Date")}</label>
                  <input
                    type="date"
                    value={newBirthDate}
                    onChange={(e) => setNewBirthDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Place of Birth")}</label>
                  <input
                    type="text"
                    value={newBirthPlace}
                    onChange={(e) => setNewBirthPlace(e.target.value)}
                    placeholder={tr("e.g. North Shewa")}
                    className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                  />
                </div>
              </div>

              {!newIsLiving && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-[#F6F1E9]/50 dark:bg-[#221C17] border border-[#EAE3D6] dark:border-[#342B22]">
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">{tr("Death Year")}</label>
                    <input
                      type="number"
                      value={newDeathYear}
                      onChange={(e) => setNewDeathYear(e.target.value)}
                      placeholder={tr("e.g. 2019")}
                      className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#1D1814] text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">{tr("Death Date")}</label>
                    <input
                      type="date"
                      value={newDeathDate}
                      onChange={(e) => setNewDeathDate(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#1D1814] text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58]"
                    />
                  </div>
                </div>
              )}

              {/* Parents & Multi-Relationship Builder */}
              <div className="p-4 rounded-xl bg-[#FAF5EE] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#242429] space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      Parents &amp; Family Connections
                    </p>
                    <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">
                      Start from any recorded relative in any direction, pick Father &amp; Mother separately, or leave unknown for incomplete ancestry.
                    </p>
                  </div>
                </div>

                {/* Member-Centered Starting Person Selector */}
                {persons.length > 0 && (
                  <div className="p-3 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] space-y-2">
                    <p className="text-[11px] font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                      Quick Connect From Any Starting Person (Optional)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={startingPersonId}
                        onChange={(e) => applyStartingPersonDirection(e.target.value, startingRelDirection)}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                      >
                        <option value="">-- Choose starting person (or configure below) --</option>
                        {persons.map((p) => (
                          <option key={p.id} value={p.id}>
                            Starting from: {p.fullName}{p.isCurrentUser ? " (You)" : ""}
                          </option>
                        ))}
                      </select>
                      <select
                        value={startingRelDirection}
                        disabled={!startingPersonId}
                        onChange={(e) => applyStartingPersonDirection(startingPersonId, e.target.value as any)}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs disabled:opacity-50"
                      >
                        <option value="">-- {tr("Select relationship to starting person")} --</option>
                        <option value="CHILD">{tr("Son / Daughter (child of starting person)")}</option>
                        <option value="PARENT">{tr("Father / Mother (parent of starting person)")}</option>
                        <option value="SIBLING">{tr("Brother / Sister (works even without parents)")}</option>
                        <option value="PARTNER">{tr("Spouse / Partner")}</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Partner Suggestion when preset with one parent */}
                {presetPrimaryParent && presetPrimaryParent.partnerIds.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#242429] flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-[#5A5A5A] dark:text-[#A1A1AA]">
                      {tr("Recorded partner(s) of")} <strong>{presetPrimaryParent.firstName}</strong>:
                    </span>
                    {presetPrimaryParent.partnerIds.map((pid) => {
                      const pt = personById[pid];
                      if (!pt) return null;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => {
                            if (fatherId === presetPrimaryParent.id) setMotherId(pid);
                            else setFatherId(pid);
                            setConfirmParentLinks(false);
                          }}
                          className="px-2 py-0.5 rounded bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58] text-[#9C6635] font-semibold hover:bg-[#F3E9DB]"
                        >
                          + {tr("Also select")} {pt.fullName} {tr("as")} {fatherId === presetPrimaryParent.id ? tr("Mother") : tr("Father")}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Father / Parent 1 */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-7">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Father (Paternal Parent)")}</label>
                      {canDirectEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickParentSlot(quickParentSlot === "FATHER" ? null : "FATHER");
                            setQpError(null);
                          }}
                          className="text-[11px] font-semibold text-[#C18B58] hover:underline"
                        >
                          {quickParentSlot === "FATHER" ? tr("Close quick add") : `+ ${tr("New Father")}`}
                        </button>
                      )}
                    </div>
                    <select
                      value={fatherId}
                      onChange={(e) => {
                        setFatherId(e.target.value);
                        setConfirmParentLinks(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      <option value="">-- {tr("Not selected / Unknown")} --</option>
                      {[...persons]
                        .sort((a, b) => {
                          const rank = (g: string) => (g === "MALE" ? 0 : g === "UNKNOWN" ? 1 : 2);
                          const diff = rank(a.gender) - rank(b.gender);
                          return diff !== 0 ? diff : a.fullName.localeCompare(b.fullName);
                        })
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} {p.gender !== "MALE" ? `(${p.gender.toLowerCase()})` : ""}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">{tr("Parent Type")}</label>
                    <select
                      value={fatherRelType}
                      onChange={(e) => setFatherRelType(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      <option value="BIOLOGICAL">{tr("Biological")}</option>
                      <option value="ADOPTIVE">{tr("Adoptive")}</option>
                      <option value="STEP">{tr("Step")}</option>
                      <option value="FOSTER">{tr("Foster")}</option>
                    </select>
                  </div>
                </div>

                {/* Mother / Parent 2 */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-7">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Mother (Maternal Parent)")}</label>
                      {canDirectEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickParentSlot(quickParentSlot === "MOTHER" ? null : "MOTHER");
                            setQpError(null);
                          }}
                          className="text-[11px] font-semibold text-[#2E6F64] hover:underline"
                        >
                          {quickParentSlot === "MOTHER" ? tr("Close quick add") : `+ ${tr("New Mother")}`}
                        </button>
                      )}
                    </div>
                    <select
                      value={motherId}
                      onChange={(e) => {
                        setMotherId(e.target.value);
                        setConfirmParentLinks(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      <option value="">-- {tr("Not selected / Unknown")} --</option>
                      {[...persons]
                        .sort((a, b) => {
                          const rank = (g: string) => (g === "FEMALE" ? 0 : g === "UNKNOWN" ? 1 : 2);
                          const diff = rank(a.gender) - rank(b.gender);
                          return diff !== 0 ? diff : a.fullName.localeCompare(b.fullName);
                        })
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} {p.gender !== "FEMALE" ? `(${p.gender.toLowerCase()})` : ""}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">{tr("Parent Type")}</label>
                    <select
                      value={motherRelType}
                      onChange={(e) => setMotherRelType(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                    >
                      <option value="BIOLOGICAL">{tr("Biological")}</option>
                      <option value="ADOPTIVE">{tr("Adoptive")}</option>
                      <option value="STEP">{tr("Step")}</option>
                      <option value="FOSTER">{tr("Foster")}</option>
                    </select>
                  </div>
                </div>

                {/* Inline Quick Parent Creator */}
                {quickParentSlot && canDirectEdit && (
                  <div className="p-3 rounded-lg bg-white dark:bg-[#1D1814] border border-[#C18B58]/50 space-y-2.5">
                    <p className="font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
                      {quickParentSlot === "FATHER" ? tr("Quick Create Missing Father") : tr("Quick Create Missing Mother")}
                    </p>
                    {qpError && <p className="text-[11px] text-red-700 dark:text-red-300">{qpError}</p>}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        placeholder={tr("First name *")}
                        value={qpFirstName}
                        onChange={(e) => setQpFirstName(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#221C17] text-[#2B2B2B] dark:text-[#F4EDE2]"
                      />
                      <input
                        type="text"
                        placeholder={tr("Father's name")}
                        value={qpFatherName}
                        onChange={(e) => setQpFatherName(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#221C17] text-[#2B2B2B] dark:text-[#F4EDE2]"
                      />
                      <input
                        type="number"
                        placeholder={tr("Birth year")}
                        value={qpBirthYear}
                        onChange={(e) => setQpBirthYear(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#221C17] text-[#2B2B2B] dark:text-[#F4EDE2]"
                      />
                      <select
                        value={qpIsLiving ? "LIVING" : "DECEASED"}
                        onChange={(e) => setQpIsLiving(e.target.value === "LIVING")}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#221C17] text-[#2B2B2B] dark:text-[#F4EDE2]"
                      >
                        <option value="LIVING">{tr("Living")}</option>
                        <option value="DECEASED">{tr("Deceased")}</option>
                      </select>
                    </div>
                    <div className="flex justify-end space-x-2">
                      <button
                        type="button"
                        onClick={() => setQuickParentSlot(null)}
                        className="px-2.5 py-1 rounded border border-[#D5C9B8] dark:border-[#34343C] text-[#5A5A5A] dark:text-[#A1A1AA]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={qpBusy}
                        onClick={handleQuickCreateParent}
                        className="px-3 py-1 rounded bg-[#2B2B2B] text-white font-semibold"
                      >
                        {qpBusy ? "Creating..." : "Create & Select Parent"}
                      </button>
                    </div>
                  </div>
                )}

                {/* Optional 3rd Adoptive/Step/Foster Parent */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowExtraParent(!showExtraParent)}
                    className="text-[11px] font-semibold text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] underline"
                  >
                    {showExtraParent ? "Hide additional adoptive/step parent" : "+ Add Adoptive / Step / Foster Parent"}
                  </button>
                  {showExtraParent && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 mt-2">
                      <select
                        value={extraParentId}
                        onChange={(e) => {
                          setExtraParentId(e.target.value);
                          setConfirmParentLinks(false);
                        }}
                        className="sm:col-span-7 px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                      >
                        <option value="">-- Select additional parent --</option>
                        {persons.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                          </option>
                        ))}
                      </select>
                      <select
                        value={extraParentRelType}
                        onChange={(e) => setExtraParentRelType(e.target.value)}
                        className="sm:col-span-5 px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                      >
                        <option value="ADOPTIVE">{tr("Adoptive")}</option>
                        <option value="STEP">{tr("Step")}</option>
                        <option value="FOSTER">{tr("Foster")}</option>
                        <option value="BIOLOGICAL">{tr("Biological")}</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Additional Partner / Child / Sibling Relationship */}
                {persons.length > 0 && (
                  <div className="pt-2 border-t border-[#EAE3D6] dark:border-[#242429] space-y-2">
                    <p className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Optional Partner / Child / Sibling Link")}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={extraRelKind}
                        onChange={(e) => {
                          const val = e.target.value as any;
                          setExtraRelKind(val);
                          setExtraRelType(val === "PARTNER" ? "MARRIED" : "BIOLOGICAL");
                          setConfirmParentLinks(false);
                        }}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                      >
                        <option value="">{tr("None (only parents above)")}</option>
                        <option value="PARTNER">{tr("Spouse / Partner of")}</option>
                        <option value="PARENT_OF">{tr("Parent of (existing relative)")}</option>
                        <option value="SIBLING_OF">{tr("Sibling of (via shared parent)")}</option>
                      </select>

                      {extraRelKind && (
                        <>
                          <select
                            value={extraRelTargetId}
                            onChange={(e) => {
                              setExtraRelTargetId(e.target.value);
                              setConfirmParentLinks(false);
                            }}
                            className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                          >
                            <option value="">-- {tr("Select relative")} --</option>
                            {persons.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.fullName}
                              </option>
                            ))}
                          </select>
                          <select
                            value={extraRelType}
                            onChange={(e) => setExtraRelType(e.target.value)}
                            className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs"
                          >
                            {extraRelKind === "PARTNER" ? (
                              <>
                                <option value="MARRIED">{tr("Married")}</option>
                                <option value="PARTNER">{tr("Partner")}</option>
                                <option value="DIVORCED">{tr("Divorced")}</option>
                                <option value="WIDOWED">{tr("Widowed")}</option>
                              </>
                            ) : (
                              <>
                                <option value="BIOLOGICAL">{tr("Biological")}</option>
                                <option value="ADOPTIVE">{tr("Adoptive")}</option>
                                <option value="STEP">{tr("Step")}</option>
                                <option value="FOSTER">{tr("Foster")}</option>
                              </>
                            )}
                          </select>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Explicit Confirmation Summary when relationships selected */}
                {hasAnyRelationshipSelected && (
                  <div className="p-3 rounded-lg bg-white dark:bg-[#141417] border border-[#C18B58]/60 space-y-2">
                    <div className="flex items-center space-x-1.5 font-semibold text-[#9C6635]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirm Relationships for {newFirstName.trim() || "New Relative"}</span>
                    </div>
                    <ul className="list-disc list-inside text-[11px] text-[#2B2B2B] dark:text-[#FAFAFA] space-y-0.5">
                      {fatherId && personById[fatherId] && (
                        <li>
                          Father: <strong>{personById[fatherId].fullName}</strong> ({fatherRelType.toLowerCase()})
                        </li>
                      )}
                      {motherId && personById[motherId] && (
                        <li>
                          Mother: <strong>{personById[motherId].fullName}</strong> ({motherRelType.toLowerCase()})
                        </li>
                      )}
                      {showExtraParent && extraParentId && personById[extraParentId] && (
                        <li>
                          Additional Parent: <strong>{personById[extraParentId].fullName}</strong> ({extraParentRelType.toLowerCase()})
                        </li>
                      )}
                      {extraRelKind && extraRelTargetId && personById[extraRelTargetId] && (
                        <li>
                          {extraRelKind === "PARTNER"
                            ? "Spouse / Partner of"
                            : extraRelKind === "PARENT_OF"
                            ? "Parent of"
                            : "Sibling of"}
                          : <strong>{personById[extraRelTargetId].fullName}</strong> ({extraRelType.toLowerCase()}
                          {extraRelKind === "SIBLING_OF" && personById[extraRelTargetId].parentIds.length === 0
                            ? " — recorded as sibling claim without known parents"
                            : ""}
                          )
                        </li>
                      )}
                    </ul>
                    <input
                      type="text"
                      value={relExplanation}
                      onChange={(e) => setRelExplanation(e.target.value)}
                      placeholder={tr("Source / family note for these connections (optional, e.g. Oral history from aunt)")}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-[11px]"
                    />
                    <label className="flex items-center space-x-2 pt-1 text-[11px] font-medium text-[#2B2B2B] dark:text-[#FAFAFA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmParentLinks}
                        onChange={(e) => setConfirmParentLinks(e.target.checked)}
                        className="rounded border-[#D5C9B8] dark:border-[#34343C] text-[#C18B58] focus:ring-[#C18B58]"
                      />
                      <span>{tr("I confirm the selected parent and relationship connections above are accurate.")}</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Profile Photo */}
              <div className="space-y-1.5">
                <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Profile Photo (Optional)")}</label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-[#F6F1E9]/60 hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] cursor-pointer text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA] space-x-1.5">
                    <Upload className="w-3.5 h-3.5 text-[#C18B58]" />
                    <span>{uploadingPhoto ? tr("Uploading...") : tr("Upload Image")}</span>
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
                    placeholder={tr("Or paste photo URL (https://...)")}
                    className="flex-1 px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#1D1814] text-[#2B2B2B] dark:text-[#F4EDE2] text-xs"
                  />
                </div>
              </div>

              {/* Biography */}
              <div>
                <label className="block font-medium text-[#2B2B2B] dark:text-[#F4EDE2] mb-1">
                  {tr("Biography & Additional Notes")}
                </label>
                <textarea
                  rows={2}
                  value={newBio}
                  onChange={(e) => setNewBio(e.target.value)}
                  placeholder={tr("Share background, hometown, stories, or titles...")}
                  className="w-full px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#3B3025] bg-white dark:bg-[#1D1814] text-[#2B2B2B] dark:text-[#F4EDE2] focus:outline-none focus:ring-1 focus:ring-[#C18B58] resize-none"
                />
              </div>

              {!callerPersonId && (
                <label className="flex items-center space-x-2 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkToMyAccount}
                    onChange={(e) => setLinkToMyAccount(e.target.checked)}
                    className="rounded border-[#D5C9B8] dark:border-[#34343C] text-[#C18B58] focus:ring-[#C18B58]"
                  />
                  <span>{tr("This profile is me (link to my KinKeep account)")}</span>
                </label>
              )}

              <OptionalMemberVerificationField
                value={memberVerificationDoc}
                onChange={setMemberVerificationDoc}
              />

              <div className="pt-3 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-md border border-[#D5C9B8] dark:border-[#34343C] text-[#5A5A5A] dark:text-[#A1A1AA] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22]"
                >
                  {tr("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={submitting || (hasAnyRelationshipSelected && !confirmParentLinks)}
                  className="px-5 py-2 rounded-md bg-[#C18B58] hover:bg-[#b07d4b] text-white font-semibold disabled:opacity-50"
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
      {expandedRelModal && (
        <AddRelativeModal
          familySlug={slug}
          anchorPerson={{
            id: expandedRelModal.person.id,
            first_name: expandedRelModal.person.firstName,
            full_name: expandedRelModal.person.fullName,
            parents: expandedRelModal.person.parentIds
              .map((pid) => personById[pid])
              .filter(Boolean)
              .map((p) => ({ id: p.id, first_name: p.firstName, full_name: p.fullName, gender: p.gender })),
            children: expandedRelModal.person.childIds
              .map((cid) => personById[cid])
              .filter(Boolean)
              .map((p) => ({ id: p.id, first_name: p.firstName, full_name: p.fullName, gender: p.gender })),
            siblings: persons
              .filter(
                (other) =>
                  other.id !== expandedRelModal.person.id &&
                  (other.parentIds.some((pid) => expandedRelModal.person.parentIds.includes(pid)) ||
                    expandedRelModal.person.siblingClaimIds.includes(other.id))
              )
              .map((p) => ({ id: p.id, first_name: p.firstName, full_name: p.fullName, gender: p.gender })),
          }}
          allPersons={persons.map((p) => ({
            id: p.id,
            first_name: p.firstName,
            full_name: p.fullName,
            gender: p.gender,
          }))}
          initialOption={expandedRelModal.option}
          onClose={() => setExpandedRelModal(null)}
          onSuccess={async (msg) => {
            setExpandedRelModal(null);
            setSelectedPerson(null);
            setBanner({ type: "success", text: msg });
            await loadTree(focusedPersonId);
          }}
        />
      )}
    </div>
  );
}

interface AncestorLevelEntry {
  person: PersonNode;
  side: "PATERNAL" | "MATERNAL" | "BOTH" | "UNDETERMINED";
  viaChildName: string;
  relationshipType: string;
}

function DualSideFamilyTreeView({
  perspective = "DUAL_SIDE",
  focusedPerson,
  persons,
  personById,
  ancestorDepth,
  descendantDepth,
  onChangeAncestorDepth,
  onChangeDescendantDepth,
  onSelectPerson,
  onFocusPerson,
  onQuickAddParent,
}: {
  perspective?: "DUAL_SIDE" | "ANCESTORS" | "DESCENDANTS";
  focusedPerson: PersonNode;
  persons: PersonNode[];
  personById: Record<string, PersonNode>;
  ancestorDepth: number;
  descendantDepth: number;
  onChangeAncestorDepth: (d: number) => void;
  onChangeDescendantDepth: (d: number) => void;
  onSelectPerson: (p: PersonNode) => void;
  onFocusPerson: (pid: string) => void;
  onQuickAddParent: (childId: string, gender: "MALE" | "FEMALE") => void;
}) {
  const showAncestors = perspective !== "DESCENDANTS";
  const showDescendants = perspective !== "ANCESTORS";
  const { tr } = useLanguage();
  // Compute multi-generation ancestor levels strictly from ParentChild edges
  const { ancestorLevels, maxRecordedAncestorDepth } = useMemo(() => {
    const levels: Record<number, AncestorLevelEntry[]> = {};
    let currentLayer: { person: PersonNode; side: "PATERNAL" | "MATERNAL" | "BOTH" | "UNDETERMINED" }[] = [
      { person: focusedPerson, side: "UNDETERMINED" },
    ];
    let maxDepth = 0;

    for (let depth = 1; depth <= 30; depth++) {
      const nextByPersonId: Record<string, AncestorLevelEntry> = {};
      const nextQueue: { person: PersonNode; side: "PATERNAL" | "MATERNAL" | "BOTH" | "UNDETERMINED" }[] = [];

      for (const item of currentLayer) {
        const parentEdges = item.person.parents;
        for (const pe of parentEdges) {
          const pNode = personById[pe.person_id];
          if (!pNode) continue;

          let branchSide: "PATERNAL" | "MATERNAL" | "BOTH" | "UNDETERMINED";
          if (depth === 1) {
            branchSide =
              pNode.gender === "MALE"
                ? "PATERNAL"
                : pNode.gender === "FEMALE"
                ? "MATERNAL"
                : "UNDETERMINED";
          } else {
            branchSide = item.side;
          }

          if (!nextByPersonId[pNode.id]) {
            nextByPersonId[pNode.id] = {
              person: pNode,
              side: branchSide,
              viaChildName: item.person.firstName,
              relationshipType: pe.relationship_type,
            };
            nextQueue.push({ person: pNode, side: branchSide });
          } else if (nextByPersonId[pNode.id].side !== branchSide) {
            nextByPersonId[pNode.id].side = "BOTH";
          }
        }
      }

      const entries = Object.values(nextByPersonId);
      if (entries.length === 0) break;
      levels[depth] = entries;
      maxDepth = depth;
      currentLayer = nextQueue;
    }

    return { ancestorLevels: levels, maxRecordedAncestorDepth: maxDepth };
  }, [focusedPerson, personById]);

  // Compute multi-generation descendant levels strictly from childIds
  const { descendantLevels, maxRecordedDescendantDepth } = useMemo(() => {
    const levels: Record<number, PersonNode[]> = {};
    const seen = new Set<string>([focusedPerson.id]);
    let current = [focusedPerson];
    let maxDepth = 0;

    for (let depth = 1; depth <= 30; depth++) {
      const next: PersonNode[] = [];
      for (const node of current) {
        for (const cid of node.childIds) {
          if (!seen.has(cid) && personById[cid]) {
            seen.add(cid);
            next.push(personById[cid]);
          }
        }
      }
      if (next.length === 0) break;
      levels[depth] = next;
      maxDepth = depth;
      current = next;
    }
    return { descendantLevels: levels, maxRecordedDescendantDepth: maxDepth };
  }, [focusedPerson, personById]);

  // Siblings & Half-Siblings relative to focusedPerson (from shared recorded parentIds + accepted unparented sibling claims)
  const siblingsAndExtended = useMemo(() => {
    const { siblingsList, extendedList } = (() => {
      const sList: { person: PersonNode; label: string }[] = [];
      const eList: { person: PersonNode; label: string }[] = [];
      const seenIds = new Set<string>();

      if (focusedPerson.parentIds.length > 0) {
        const myParents = new Set(focusedPerson.parentIds);
        for (const p of persons) {
          if (p.id === focusedPerson.id) continue;
          const shared = p.parentIds.filter((pid) => myParents.has(pid));
          if (shared.length === 0) continue;
          const pDistinct = p.parentIds.filter((pid) => !myParents.has(pid));
          const myDistinct = focusedPerson.parentIds.filter((pid) => !p.parentIds.includes(pid));
          const isHalf = shared.length === 1 && pDistinct.length > 0 && myDistinct.length > 0;
          const genderWord =
            p.gender === "MALE" ? "Brother" : p.gender === "FEMALE" ? "Sister" : "Sibling";
          seenIds.add(p.id);
          sList.push({
            person: p,
            label: isHalf ? `Half-${genderWord}` : shared.length >= 2 ? `Full ${genderWord}` : genderWord,
          });
        }
      }

      for (const sc of focusedPerson.siblingClaims || []) {
        const p = personById[sc.person_id];
        if (!p || seenIds.has(p.id)) continue;
        seenIds.add(p.id);
        if ((sc as any).claim_kind === "EXTENDED_CLAIM") {
          eList.push({
            person: p,
            label: sc.relationship_label || tr("Extended Relative"),
          });
        } else {
          const genderWord =
            p.gender === "MALE" ? "Brother" : p.gender === "FEMALE" ? "Sister" : "Sibling";
          sList.push({
            person: p,
            label: `${genderWord} (Parents not recorded)`,
          });
        }
      }
      return { siblingsList: sList, extendedList: eList };
    })();
    return { siblingsList, extendedList };
  }, [focusedPerson, persons, personById]);
  const { siblingsList: siblingsWithKind, extendedList: extendedWithKind } = siblingsAndExtended;

  const partners = useMemo(() => {
    return focusedPerson.partnerIds.map((pid) => personById[pid]).filter(Boolean);
  }, [focusedPerson, personById]);

  const otherUnconnectedPersons = useMemo(() => {
    const visible = new Set<string>([focusedPerson.id]);
    for (const p of partners) visible.add(p.id);
    for (const s of siblingsWithKind) visible.add(s.person.id);
    for (const e of extendedWithKind) visible.add(e.person.id);
    for (const depth of Object.keys(ancestorLevels)) {
      for (const entry of ancestorLevels[Number(depth)] || []) {
        visible.add(entry.person.id);
      }
    }
    for (const depth of Object.keys(descendantLevels)) {
      for (const node of descendantLevels[Number(depth)] || []) {
        visible.add(node.id);
      }
    }
    return persons.filter((p) => !visible.has(p.id));
  }, [focusedPerson.id, partners, siblingsWithKind, extendedWithKind, ancestorLevels, descendantLevels, persons]);

  const ancestorTierOrder = useMemo(() => {
    if (!showAncestors || ancestorDepth <= 0) return [];
    const shown = Math.min(ancestorDepth, Math.max(maxRecordedAncestorDepth, 1));
    const arr: number[] = [];
    for (let d = shown; d >= 1; d--) arr.push(d);
    return arr;
  }, [showAncestors, ancestorDepth, maxRecordedAncestorDepth]);

  const ancestorLabel = (depth: number) => {
    if (depth === 1) return tr("PARENTS (FATHER & MOTHER)");
    if (depth === 2) return tr("GRANDPARENTS (PATERNAL & MATERNAL)");
    if (depth === 3) return tr("GREAT-GRANDPARENTS");
    return `${tr("ANCESTORS")} (+${depth} ${tr("GENERATIONS")})`;
  };

  const descendantLabel = (depth: number) => {
    if (depth === 1) return tr("CHILDREN");
    if (depth === 2) return tr("GRANDCHILDREN");
    if (depth === 3) return tr("GREAT-GRANDCHILDREN");
    return `${tr("DESCENDANTS")} (+${depth} ${tr("GENERATIONS")})`;
  };

  const hasFatherRecorded = (ancestorLevels[1] || []).some(
    (e) => e.person.gender === "MALE" || e.side === "PATERNAL"
  );
  const hasMotherRecorded = (ancestorLevels[1] || []).some(
    (e) => e.person.gender === "FEMALE" || e.side === "MATERNAL"
  );

  return (
    <div className="space-y-8">
      {/* Ancestor Expand/Collapse Toolbar */}
      {showAncestors && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF5EE] dark:bg-[#231D17] border border-[#EAE3D6] dark:border-[#342B22] text-xs">
            <div className="flex items-center space-x-2">
              <span className="font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">{tr("Ancestor Generations Shown:")}</span>
              <span className="px-2 py-0.5 rounded bg-white dark:bg-[#14110E] border border-[#D5C9B8] dark:border-[#3D3328] font-bold text-[#9C6635] dark:text-[#E4BD88]">
                {ancestorDepth} {maxRecordedAncestorDepth > 0 ? `/ ${maxRecordedAncestorDepth} ${tr("recorded")}` : ""}
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={ancestorDepth <= 0}
                onClick={() => onChangeAncestorDepth(Math.max(0, ancestorDepth - 1))}
                className="px-2.5 py-1 rounded border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] disabled:opacity-40"
              >
                {tr("Collapse (-1)")}
              </button>
              <button
                type="button"
                disabled={ancestorDepth >= Math.max(maxRecordedAncestorDepth, 1)}
                onClick={() => onChangeAncestorDepth(ancestorDepth + 1)}
                className="px-2.5 py-1 rounded border border-[#C18B58] bg-white dark:bg-[#14110E] text-[#9C6635] dark:text-[#E4BD88] font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] disabled:opacity-40"
              >
                {tr("Expand Ancestors (+1)")}
              </button>
            </div>
          </div>

          {/* UPPER ANCESTOR TIERS (Paternal on Left, Maternal on Right) */}
          <div className="space-y-6">
        {ancestorTierOrder.map((depth) => {
          const entries = ancestorLevels[depth] || [];
          const paternal = entries.filter((e) => e.side === "PATERNAL");
          const centerEntries = entries.filter((e) => e.side === "BOTH" || e.side === "UNDETERMINED");
          const maternal = entries.filter((e) => e.side === "MATERNAL");

          return (
            <div key={`anc-${depth}`} className="space-y-3">
              <div className="flex items-center space-x-3">
                <span className="text-[10px] uppercase font-bold tracking-[0.18em] text-[#7A7A7A] dark:text-[#A1A1AA]">
                  {ancestorLabel(depth)}
                </span>
                <div className="flex-1 h-[1px] bg-[#EAE3D6]" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* PATERNAL LANE */}
                <div className="p-4 rounded-xl bg-[#FAF5EE]/70 border border-[#C18B58]/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#C18B58] text-white">
                      {tr("Paternal Side (Father's Line)")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {paternal.map((entry) => (
                      <PersonCard
                        key={entry.person.id}
                        person={entry.person}
                        subtitle={`${tr("Parent of")} ${entry.viaChildName}${
                          entry.relationshipType !== "BIOLOGICAL"
                            ? ` (${tr(entry.relationshipType.toLowerCase())})`
                            : ""
                        }`}
                        isFocused={false}
                        accentSide="PATERNAL"
                        onSelect={() => onSelectPerson(entry.person)}
                        onFocus={() => onFocusPerson(entry.person.id)}
                      />
                    ))}
                    {depth === 1 && !hasFatherRecorded && (
                      <button
                        type="button"
                        onClick={() => onQuickAddParent(focusedPerson.id, "MALE")}
                        className="p-4 rounded-xl border border-dashed border-[#C18B58]/60 bg-white/70 hover:bg-white dark:hover:bg-[#1C1C22] text-left min-w-[205px] space-y-1"
                      >
                        <p className="text-xs font-semibold text-[#9C6635]">{tr("Father not recorded")}</p>
                        <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">+ {tr("Add or connect Father")}</p>
                      </button>
                    )}
                    {depth > 1 && paternal.length === 0 && (
                      <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] italic">
                        {tr("No paternal ancestors recorded at this generation yet.")}
                      </p>
                    )}
                  </div>
                </div>

                {/* MATERNAL LANE */}
                <div className="p-4 rounded-xl bg-[#EBF5F2]/60 border border-[#2E6F64]/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#2E6F64] text-white">
                      {tr("Maternal Side (Mother's Line)")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {maternal.map((entry) => (
                      <PersonCard
                        key={entry.person.id}
                        person={entry.person}
                        subtitle={`${tr("Parent of")} ${entry.viaChildName}${
                          entry.relationshipType !== "BIOLOGICAL"
                            ? ` (${tr(entry.relationshipType.toLowerCase())})`
                            : ""
                        }`}
                        isFocused={false}
                        accentSide="MATERNAL"
                        onSelect={() => onSelectPerson(entry.person)}
                        onFocus={() => onFocusPerson(entry.person.id)}
                      />
                    ))}
                    {depth === 1 && !hasMotherRecorded && (
                      <button
                        type="button"
                        onClick={() => onQuickAddParent(focusedPerson.id, "FEMALE")}
                        className="p-4 rounded-xl border border-dashed border-[#2E6F64]/60 bg-white/70 hover:bg-white dark:hover:bg-[#1C1C22] text-left min-w-[205px] space-y-1"
                      >
                        <p className="text-xs font-semibold text-[#2E6F64]">{tr("Mother not recorded")}</p>
                        <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">+ {tr("Add or connect Mother")}</p>
                      </button>
                    )}
                    {depth > 1 && maternal.length === 0 && (
                      <p className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] italic">
                        {tr("No maternal ancestors recorded at this generation yet.")}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {centerEntries.length > 0 && (
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#1A1612] border border-[#EAE3D6] dark:border-[#342B22] flex flex-wrap gap-3">
                  {centerEntries.map((entry) => (
                    <PersonCard
                      key={entry.person.id}
                      person={entry.person}
                      subtitle={`${
                        entry.side === "BOTH" ? `${tr("Both Sides")} · ` : ""
                      }${tr("Parent of")} ${entry.viaChildName}`}
                      isFocused={false}
                      onSelect={() => onSelectPerson(entry.person)}
                      onFocus={() => onFocusPerson(entry.person.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
          </div>
        </>
      )}

      {/* CENTER FOCAL PERSON, PARTNERS & SIBLINGS */}
      <div className="p-5 rounded-2xl bg-[#FAF5EE]/50 border-2 border-[#C18B58]/50 space-y-4">
        <div className="flex items-center space-x-2 text-[10px] uppercase font-bold tracking-[0.18em] text-[#C18B58]">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{tr("FOCUSED GENERATION")} · {focusedPerson.fullName.toUpperCase()}</span>
        </div>

        <div className="flex flex-wrap items-start gap-5">
          <div>
            <p className="text-[10px] uppercase font-bold text-[#9C6635] mb-1">{tr("Focused Person")}</p>
            <PersonCard
              person={focusedPerson}
              subtitle={
                focusedPerson.parentNames.length > 0
                  ? `${tr("Parents:")} ${focusedPerson.parentNames.join(" & ")}`
                  : tr("Parents not recorded")
              }
              isFocused={true}
              onSelect={() => onSelectPerson(focusedPerson)}
            />
          </div>

          {partners.length > 0 && (
            <div>
              <p className="text-[10px] uppercase font-bold text-[#7A7A7A] dark:text-[#A1A1AA] mb-1">
                {partners.length > 1 ? tr("Spouses / Partners") : tr("Spouse / Partner")}
              </p>
              <div className="flex flex-wrap gap-3">
                {partners.map((pt) => {
                  const ptMeta = focusedPerson.partners.find((x) => x.person_id === pt.id);
                  return (
                    <PersonCard
                      key={pt.id}
                      person={pt}
                      subtitle={
                        ptMeta
                          ? `${tr("Partner")} (${tr(ptMeta.relationship_type.toLowerCase())})`
                          : tr("Partner / Spouse")
                      }
                      isFocused={false}
                      onSelect={() => onSelectPerson(pt)}
                      onFocus={() => onFocusPerson(pt.id)}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {siblingsWithKind.length > 0 && (
            <div>
              <p className="text-[10px] uppercase font-bold text-[#7A7A7A] dark:text-[#A1A1AA] mb-1">
                {tr("Siblings")}
              </p>
              <div className="flex flex-wrap gap-3">
                {siblingsWithKind.map(({ person: sib, label }) => (
                  <PersonCard
                    key={sib.id}
                    person={sib}
                    subtitle={label}
                    isFocused={false}
                    onSelect={() => onSelectPerson(sib)}
                    onFocus={() => onFocusPerson(sib.id)}
                  />
                ))}
              </div>
            </div>
          )}
          {extendedWithKind.length > 0 && (
            <div>
              <p className="text-[10px] uppercase font-bold text-[#7A7A7A] dark:text-[#A1A1AA] mb-1">
                {tr("Extended Relatives (Uncles, Aunts & Cousins)")}
              </p>
              <div className="flex flex-wrap gap-3">
                {extendedWithKind.map(({ person: extP, label }) => (
                  <PersonCard
                    key={extP.id}
                    person={extP}
                    subtitle={label}
                    isFocused={false}
                    onSelect={() => onSelectPerson(extP)}
                    onFocus={() => onFocusPerson(extP.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* LOWER DESCENDANT TIERS */}
      {showDescendants && maxRecordedDescendantDepth > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#F6F1E9]/60 dark:bg-[#231D17] border border-[#EAE3D6] dark:border-[#342B22] text-xs">
            <span className="font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
              {tr("Descendant Generations Shown:")} {Math.min(descendantDepth, maxRecordedDescendantDepth)} /{" "}
              {maxRecordedDescendantDepth} {tr("recorded")}
            </span>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={descendantDepth <= 0}
                onClick={() => onChangeDescendantDepth(Math.max(0, descendantDepth - 1))}
                className="px-2.5 py-1 rounded border border-[#D5C9B8] dark:border-[#3D3328] bg-white dark:bg-[#14110E] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] disabled:opacity-40"
              >
                {tr("Collapse (-1)")}
              </button>
              <button
                type="button"
                disabled={descendantDepth >= maxRecordedDescendantDepth}
                onClick={() => onChangeDescendantDepth(descendantDepth + 1)}
                className="px-2.5 py-1 rounded border border-[#C18B58] bg-white dark:bg-[#14110E] text-[#9C6635] dark:text-[#E4BD88] font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] disabled:opacity-40"
              >
                {tr("Expand Descendants (+1)")}
              </button>
            </div>
          </div>

          {descendantDepth > 0 && Array.from(
            { length: Math.min(descendantDepth, maxRecordedDescendantDepth) },
            (_, idx) => idx + 1
          ).map((depth) => {
            const list = descendantLevels[depth] || [];
            if (list.length === 0) return null;
            return (
              <div key={`desc-${depth}`} className="space-y-3">
                <div className="flex items-center space-x-3">
                  <span className="text-[10px] uppercase font-bold tracking-[0.18em] text-[#7A7A7A] dark:text-[#A1A1AA]">
                    {descendantLabel(depth)}
                  </span>
                  <div className="flex-1 h-[1px] bg-[#EAE3D6]" />
                </div>
                <div className="flex flex-wrap gap-4">
                  {list.map((child) => (
                    <PersonCard
                      key={child.id}
                      person={child}
                      subtitle={
                        child.parentNames.length > 0
                          ? `${tr("Parents:")} ${child.parentNames.join(" & ")}`
                          : tr("Descendant")
                      }
                      isFocused={false}
                      onSelect={() => onSelectPerson(child)}
                      onFocus={() => onFocusPerson(child.id)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* OTHER RECORDED FAMILY MEMBERS NOT YET LINKED TO FOCUSED PERSON */}
      {otherUnconnectedPersons.length > 0 && (
        <div className="space-y-4 pt-2">
          <div className="flex items-center space-x-3">
            <span className="text-[10px] uppercase font-bold tracking-[0.18em] text-[#7A7A7A] dark:text-[#A1A1AA]">
              {tr("Other Recorded Family Members Not Yet Linked to")} {focusedPerson.firstName} (
              {otherUnconnectedPersons.length})
            </span>
            <div className="flex-1 h-[1px] bg-[#EAE3D6]" />
          </div>
          <p className="text-xs text-[#6B6560]">
            {tr("These relatives are saved in this Family Space but do not yet have a recorded connection path to")}{" "}
            <span className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">{focusedPerson.fullName}</span>.{" "}
            {tr("Click a card to link parents/partners/children or re-center the tree on them.")}
          </p>
          <div className="flex flex-wrap gap-4">
            {otherUnconnectedPersons.map((p) => (
              <PersonCard
                key={p.id}
                person={p}
                subtitle={
                  p.parentNames.length > 0
                    ? `${tr("Parents:")} ${p.parentNames.join(" & ")}`
                    : p.childIds.length > 0
                    ? `${p.childIds.length} ${p.childIds.length > 1 ? tr("recorded children") : tr("recorded child")}`
                    : tr("Parents & branch links not recorded yet")
                }
                isFocused={false}
                onSelect={() => onSelectPerson(p)}
                onFocus={() => onFocusPerson(p.id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SubtreeHierarchyView({
  rootPerson,
  persons,
  personById,
  zoomLevel,
  onSelectPerson,
  onFocusPerson,
}: {
  rootPerson: PersonNode;
  persons: PersonNode[];
  personById: Record<string, PersonNode>;
  zoomLevel: number;
  onSelectPerson: (p: PersonNode) => void;
  onFocusPerson: (pid: string) => void;
}) {
  const { tr } = useLanguage();
  const [maxDepth, setMaxDepth] = useState<number>(999);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  // Immediate perspective relatives connected above or sideways to the top focal person
  const topPerspectiveContext = useMemo(() => {
    const parents = rootPerson.parentIds
      .map((pid) => personById[pid])
      .filter((p): p is PersonNode => Boolean(p))
      .map((p) => ({
        person: p,
        relation:
          p.gender === "MALE" ? tr("Father") : p.gender === "FEMALE" ? tr("Mother") : tr("Parent"),
      }));

    const siblings: { person: PersonNode; relation: string }[] = [];
    const seenSibIds = new Set<string>([rootPerson.id]);
    if (rootPerson.parentIds.length > 0) {
      const parentSet = new Set(rootPerson.parentIds);
      for (const p of persons) {
        if (seenSibIds.has(p.id)) continue;
        if (p.parentIds.some((pid) => parentSet.has(pid))) {
          seenSibIds.add(p.id);
          siblings.push({
            person: p,
            relation:
              p.gender === "MALE"
                ? tr("Brother")
                : p.gender === "FEMALE"
                ? tr("Sister")
                : tr("Sibling"),
          });
        }
      }
    }

    const unclesAunts: { person: PersonNode; relation: string }[] = [];
    const parentIdSet = new Set(rootPerson.parentIds);
    const seenUaIds = new Set<string>([rootPerson.id, ...rootPerson.parentIds]);
    for (const parent of parents.map((x) => x.person)) {
      for (const gpId of parent.parentIds) {
        const gp = personById[gpId];
        if (!gp) continue;
        for (const uaId of gp.childIds) {
          if (parentIdSet.has(uaId) || seenUaIds.has(uaId)) continue;
          const ua = personById[uaId];
          if (!ua) continue;
          seenUaIds.add(uaId);
          unclesAunts.push({
            person: ua,
            relation:
              ua.gender === "MALE"
                ? tr("Uncle")
                : ua.gender === "FEMALE"
                ? tr("Aunt")
                : tr("Relative"),
          });
        }
      }
    }

    return { parents, siblings, unclesAunts };
  }, [rootPerson, persons, personById, tr]);

  const toggleCollapse = (pid: string) => {
    setCollapsedIds((prev) => ({ ...prev, [pid]: !prev[pid] }));
  };

  // Count total unique descendants below top person
  const totalDescendants = useMemo(() => {
    const seen = new Set<string>([rootPerson.id]);
    const queue: string[] = [rootPerson.id];
    while (queue.length > 0) {
      const currId = queue.shift()!;
      const node = personById[currId];
      if (!node) continue;
      for (const cid of node.childIds) {
        if (!seen.has(cid) && personById[cid]) {
          seen.add(cid);
          queue.push(cid);
        }
      }
    }
    return seen.size - 1;
  }, [rootPerson.id, personById]);

  const getPerspectiveSubtitle = (node: PersonNode, depth: number) => {
    if (depth === 1) {
      return node.isCurrentUser ? tr("You · Top Perspective") : tr("Selected · Top Perspective");
    }
    if (depth === 2) {
      return node.gender === "MALE"
        ? `${tr("Son of")} ${rootPerson.firstName}`
        : node.gender === "FEMALE"
        ? `${tr("Daughter of")} ${rootPerson.firstName}`
        : `${tr("Child of")} ${rootPerson.firstName}`;
    }
    if (depth === 3) {
      return node.gender === "MALE"
        ? `${tr("Grandson of")} ${rootPerson.firstName}`
        : node.gender === "FEMALE"
        ? `${tr("Granddaughter of")} ${rootPerson.firstName}`
        : `${tr("Grandchild of")} ${rootPerson.firstName}`;
    }
    if (depth === 4) {
      return node.gender === "MALE"
        ? tr("Great-Grandson")
        : node.gender === "FEMALE"
        ? tr("Great-Granddaughter")
        : tr("Great-Grandchild");
    }
    return `${tr("Descendant")} (+${depth - 1} ${tr("Gen")})`;
  };

  const renderBranch = (node: PersonNode, depth: number, lineageVisited: Set<string>): React.ReactNode => {
    const children = node.childIds
      .map((cid) => personById[cid])
      .filter((c): c is PersonNode => Boolean(c && !lineageVisited.has(c.id)))
      .sort(
        (a, b) =>
          (a.birthYear === "Unknown" ? 9999 : Number(a.birthYear)) -
          (b.birthYear === "Unknown" ? 9999 : Number(b.birthYear))
      );

    const partners = node.partnerIds
      .map((pid) => personById[pid])
      .filter((p): p is PersonNode => Boolean(p));

    const hasChildren = children.length > 0;
    const isCollapsed = Boolean(collapsedIds[node.id]) || depth >= maxDepth;
    const nextVisited = new Set(lineageVisited);
    nextVisited.add(node.id);

    const isRoot = depth === 1;

    return (
      <div key={`${node.id}-${depth}`} className="flex flex-col items-center">
        {/* Node + Partner Pair */}
        <div
          className={`flex items-center gap-2.5 p-2 rounded-2xl transition-colors ${
            isRoot
              ? "bg-[#FAF5EE] dark:bg-[#241E17] border-2 border-[#C18B58]/60 shadow-sm"
              : "bg-transparent"
          }`}
        >
          <div className="space-y-1">
            <PersonCard
              person={node}
              subtitle={getPerspectiveSubtitle(node, depth)}
              isFocused={isRoot}
              accentSide={node.relativeSide === "MATERNAL" ? "MATERNAL" : "PATERNAL"}
              onSelect={() => onSelectPerson(node)}
              onFocus={!isRoot ? () => onFocusPerson(node.id) : undefined}
            />
            {(isRoot || (hasChildren && depth < maxDepth)) && (
              <div className="flex items-center justify-between px-1 text-[10px]">
                {isRoot ? (
                  <span className="font-semibold text-[#9C6635] dark:text-[#E4BD88]">
                    {totalDescendants}{" "}
                    {totalDescendants === 1 ? tr("descendant below") : tr("descendants below")}
                  </span>
                ) : (
                  <span className="text-[#7A7A7A] dark:text-[#A1A1AA]">
                    {children.length} {children.length === 1 ? tr("child") : tr("children")}
                  </span>
                )}
                {hasChildren && depth < maxDepth && (
                  <button
                    type="button"
                    onClick={() => toggleCollapse(node.id)}
                    className="cursor-pointer px-2 py-0.5 rounded-full bg-white dark:bg-[#141417] border border-[#D5C9B8] dark:border-[#34343C] text-[#5A5A5A] dark:text-[#A1A1AA] hover:border-[#C18B58] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] font-semibold"
                  >
                    {isCollapsed ? `+ ${children.length}` : tr("Collapse")}
                  </button>
                )}
              </div>
            )}
          </div>

          {partners.length > 0 && (
            <>
              <div className="flex flex-col items-center px-1">
                <div className="w-6 border-t-2 border-dashed border-[#C18B58]/60" />
                <span className="text-[9px] font-semibold text-[#9C6635] dark:text-[#E4BD88] mt-0.5">
                  {tr("Spouse")}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {partners.slice(0, 2).map((partner) => (
                  <PersonCard
                    key={partner.id}
                    person={partner}
                    subtitle={isRoot ? tr("Spouse / Partner") : `${tr("Partner of")} ${node.firstName}`}
                    isFocused={false}
                    onSelect={() => onSelectPerson(partner)}
                    onFocus={() => onFocusPerson(partner.id)}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Children Connectors & Sub-Branches */}
        {hasChildren && !isCollapsed && (
          <div className="flex flex-col items-center">
            <div className="w-[2px] h-7 bg-[#C18B58]/70" />
            <div className="relative flex items-start justify-center gap-6 pt-6">
              {children.length > 1 && (
                <div
                  className="absolute top-0 left-12 right-12 h-[2px] bg-[#C18B58]/60"
                  aria-hidden="true"
                />
              )}
              {children.map((child) => (
                <div key={child.id} className="relative flex flex-col items-center">
                  <div className="w-[2px] h-6 bg-[#C18B58]/70 -mt-6 mb-1" />
                  {renderBranch(child, depth + 1, nextVisited)}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const hasContextChips =
    topPerspectiveContext.parents.length > 0 ||
    topPerspectiveContext.siblings.length > 0 ||
    topPerspectiveContext.unclesAunts.length > 0;

  return (
    <div className="space-y-5">
      {/* Compact Top Perspective Bar: Immediate Parents/Siblings/Uncles & Depth Only (No Duplicate Search/Zoom) */}
      <div className="px-4 py-3 rounded-xl bg-[#FAF5EE]/80 dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#2E261E] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {hasContextChips ? (
            <>
              <span className="text-[11px] font-semibold text-[#7A7A7A] dark:text-[#A1A1AA] mr-1">
                {tr("From")} {rootPerson.firstName}:
              </span>
              {topPerspectiveContext.parents.map(({ person, relation }) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onFocusPerson(person.id)}
                  className="cursor-pointer inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#141417] border border-[#C18B58]/40 px-2.5 py-1 text-[11px] hover:border-[#C18B58] transition-colors"
                >
                  <span className="text-[#C18B58] font-semibold">{relation}:</span>
                  <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{person.firstName}</span>
                </button>
              ))}
              {topPerspectiveContext.siblings.slice(0, 4).map(({ person, relation }) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onFocusPerson(person.id)}
                  className="cursor-pointer inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#34343C] px-2.5 py-1 text-[11px] hover:border-[#C18B58] transition-colors"
                >
                  <span className="text-[#7A7A7A] dark:text-[#A1A1AA] font-semibold">{relation}:</span>
                  <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{person.firstName}</span>
                </button>
              ))}
              {topPerspectiveContext.unclesAunts.slice(0, 4).map(({ person, relation }) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onFocusPerson(person.id)}
                  className="cursor-pointer inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#34343C] px-2.5 py-1 text-[11px] hover:border-[#C18B58] transition-colors"
                >
                  <span className="text-[#2E6F64] dark:text-[#66B2A3] font-semibold">{relation}:</span>
                  <span className="font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{person.firstName}</span>
                </button>
              ))}
            </>
          ) : (
            <span className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA]">
              {tr("Showing hierarchy from")} <strong className="text-[#2B2B2B] dark:text-[#FAFAFA]">{rootPerson.fullName}</strong> {tr("at the top")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={maxDepth}
            onChange={(e) => setMaxDepth(Number(e.target.value))}
            aria-label={tr("Levels shown:")}
            className="px-2.5 py-1 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-xs font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
          >
            <option value={999}>{tr("All Generations")}</option>
            <option value={2}>2 {tr("Levels")}</option>
            <option value={3}>3 {tr("Levels")}</option>
            <option value={4}>4 {tr("Levels")}</option>
            <option value={5}>5 {tr("Levels")}</option>
          </select>

          {Object.values(collapsedIds).some(Boolean) && (
            <button
              type="button"
              onClick={() => setCollapsedIds({})}
              className="cursor-pointer px-2.5 py-1 rounded-md border border-[#C18B58] bg-white dark:bg-[#141417] text-[#9C6635] dark:text-[#E4BD88] font-semibold hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22]"
            >
              {tr("Expand All")}
            </button>
          )}
        </div>
      </div>

      {/* Connected Top-Down Hierarchy Tree Canvas */}
      <div className="pb-6">
        <div
          className="w-max min-w-full flex flex-col items-center py-4 transition-transform"
          style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top left" }}
        >
          {renderBranch(rootPerson, 1, new Set())}
        </div>
      </div>
    </div>
  );
}

function PersonCard({
  person,
  subtitle,
  isFocused,
  accentSide,
  onSelect,
  onFocus,
}: {
  person: PersonNode;
  subtitle: string;
  isFocused: boolean;
  accentSide?: "PATERNAL" | "MATERNAL";
  onSelect: () => void;
  onFocus?: () => void;
}) {
  const { tr } = useLanguage();
  const borderClass = isFocused
    ? "border-[#C18B58] ring-2 ring-[#C18B58]/30 shadow-md"
    : accentSide === "PATERNAL"
    ? "border-[#C18B58]/50"
    : accentSide === "MATERNAL"
    ? "border-[#2E6F64]/50"
    : "border-[#EAE3D6] dark:border-[#2B2B33]";

  return (
    <div
      onClick={onSelect}
      className={`p-4 rounded-xl border bg-white dark:bg-[#141417] cursor-pointer transition-all duration-200 min-w-[215px] max-w-[255px] shadow-[0_2px_8px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.07)] hover:-translate-y-0.5 relative group ${borderClass}`}
    >
      {onFocus && !isFocused && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFocus();
          }}
          title={tr("Put at top of tree")}
          aria-label={tr("Put at top of tree")}
          className="cursor-pointer absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-[#FAF5EE] dark:bg-[#241E17] border border-[#C18B58]/40 text-[#C18B58] flex items-center justify-center opacity-75 md:opacity-0 md:group-hover:opacity-100 hover:bg-[#C18B58] hover:text-white transition-all"
        >
          <Target className="w-3 h-3" />
        </button>
      )}
      <div className="flex items-center space-x-3 mb-2.5">
        {person.avatarUrl ? (
          <img
            src={resolveMediaUrl(person.avatarUrl)}
            alt={person.fullName}
            className="w-10 h-10 rounded-full object-cover border border-[#EAE3D6] dark:border-[#242429] shrink-0"
          />
        ) : (
          <div
            className={`w-10 h-10 rounded-full ${
              accentSide === "MATERNAL" ? "bg-[#2E6F64]" : person.avatarColor
            } text-white flex items-center justify-center font-serif font-bold text-sm shadow-xs shrink-0`}
          >
            {person.firstName.charAt(0)}
          </div>
        )}
        <div className="overflow-hidden pr-4">
          <h4 className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#FAFAFA] truncate group-hover:text-[#C18B58] transition-colors">
            {person.fullName}
          </h4>
          <span className="text-[11px] text-[#7A7A7A] dark:text-[#A1A1AA] block">
            {person.birthYear} – {person.isLiving ? tr("Present") : person.deathYear || tr("Deceased")}
          </span>
          {person.hasDuplicateName && person.disambiguationLabel && (
            <span
              className="text-[10px] text-[#9C6635] font-medium block truncate"
              title={person.disambiguationLabel}
            >
              {person.disambiguationLabel}
            </span>
          )}
        </div>
      </div>

      <div className="pt-2 border-t border-[#F6F1E9] dark:border-[#242429] flex items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-[#5A5A5A] dark:text-[#A1A1AA] truncate" title={subtitle}>
          {subtitle}
        </span>
        {person.isCurrentUser ? (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold shrink-0">
            {tr("You")}
          </span>
        ) : (
          <span className="text-[#C18B58] opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            &rarr;
          </span>
        )}
      </div>
    </div>
  );
}
