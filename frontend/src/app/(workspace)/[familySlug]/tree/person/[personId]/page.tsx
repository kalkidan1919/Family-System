"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  MapPin,
  Sparkles,
  Loader2,
  Image as ImageIcon,
  AlertCircle,
  Pencil,
  Trash2,
  Upload,
  Plus,
  UserPlus,
  X,
} from "lucide-react";
import { apiRequest, resolveMediaUrl } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { AddRelativeModal } from "@/components/genealogy/AddRelativeModal";
import { AmharicInputHelper } from "@/components/common/AmharicInputHelper";

export default function PersonProfilePage() {
  const params = useParams();
  const { language, tr } = useLanguage();
  const slug = (params?.familySlug as string) || "family";
  const personId = (params?.personId as string) || "";

  const [activeTab, setActiveTab] = useState<"bio" | "family" | "memories">("bio");
  const [loading, setLoading] = useState(true);
  const [person, setPerson] = useState<any | null>(null);
  const [allPersons, setAllPersons] = useState<any[]>([]);
  const [showAddRelativeModal, setShowAddRelativeModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editFirstName, setEditFirstName] = useState("");
  const [editFatherName, setEditFatherName] = useState("");
  const [editGrandfatherName, setEditGrandfatherName] = useState("");
  const [editAmharicName, setEditAmharicName] = useState("");
  const [editMaidenName, setEditMaidenName] = useState("");
  const [editGender, setEditGender] = useState("UNKNOWN");
  const [editIsLiving, setEditIsLiving] = useState(true);
  const [editBirthDate, setEditBirthDate] = useState("");
  const [editBirthYear, setEditBirthYear] = useState("");
  const [editDeathDate, setEditDeathDate] = useState("");
  const [editDeathYear, setEditDeathYear] = useState("");
  const [editBirthPlace, setEditBirthPlace] = useState("");
  const [editDeathPlace, setEditDeathPlace] = useState("");
  const [editTitles, setEditTitles] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editAvatarUrl, setEditAvatarUrl] = useState("");
  const [editFatherId, setEditFatherId] = useState("");
  const [editFatherRelType, setEditFatherRelType] = useState("BIOLOGICAL");
  const [origFather, setOrigFather] = useState<{ id: string; relId: string; type: string } | null>(null);
  const [editMotherId, setEditMotherId] = useState("");
  const [editMotherRelType, setEditMotherRelType] = useState("BIOLOGICAL");
  const [origMother, setOrigMother] = useState<{ id: string; relId: string; type: string } | null>(null);
  const [editExtraRelKind, setEditExtraRelKind] = useState<"" | "PARTNER" | "PARENT_OF" | "SIBLING_OF">("");
  const [editExtraRelTargetId, setEditExtraRelTargetId] = useState("");
  const [editExtraRelType, setEditExtraRelType] = useState("MARRIED");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editFeedback, setEditFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [newRelKind, setNewRelKind] = useState<"PARENT_OF" | "CHILD_OF" | "PARTNER">("CHILD_OF");
  const [newRelTargetId, setNewRelTargetId] = useState("");
  const [newRelType, setNewRelType] = useState("BIOLOGICAL");
  const [relBusy, setRelBusy] = useState(false);

  async function loadPerson() {
    if (!personId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [res, listRes] = await Promise.all([
      apiRequest(`/api/v1/families/by-slug/${slug}/persons/${personId}/`),
      apiRequest<any[]>(`/api/v1/families/by-slug/${slug}/persons/`),
    ]);
    if (res.success && res.data) {
      setPerson(res.data);
    } else {
      setError(tr(res.error?.message || "Person profile not found in this Family Space."));
    }
    if (listRes.success && Array.isArray(listRes.data)) {
      setAllPersons(listRes.data.filter((p: any) => p.id !== personId));
    }
    setLoading(false);
  }

  useEffect(() => {
    loadPerson();
  }, [slug, personId]);

  const openEditModal = () => {
    if (!person) return;
    setEditFirstName(person.first_name || "");
    setEditFatherName(person.father_name || "");
    setEditGrandfatherName(person.grandfather_name || "");
    setEditAmharicName(person.amharic_name || "");
    setEditMaidenName(person.maiden_name || "");
    setEditGender(person.gender || "UNKNOWN");
    setEditIsLiving(person.is_living !== false);
    setEditBirthDate(person.birth_date || "");
    setEditBirthYear(person.birth_year ? String(person.birth_year) : "");
    setEditDeathDate(person.death_date || "");
    setEditDeathYear(person.death_year ? String(person.death_year) : "");
    setEditBirthPlace(person.birth_place || "");
    setEditDeathPlace(person.death_place || "");
    setEditTitles(person.cultural_titles || "");
    setEditBio(person.biography || "");
    setEditAvatarUrl(person.avatar_url || "");

    const currentParents: any[] = Array.isArray(person.parents) ? person.parents : [];
    const maleParent = currentParents.find((p) => p.gender === "MALE") || currentParents[0] || null;
    const femaleParent =
      currentParents.find((p) => p.gender === "FEMALE" && (!maleParent || p.id !== maleParent.id)) ||
      currentParents.find((p) => !maleParent || p.id !== maleParent.id) ||
      null;

    if (maleParent) {
      setOrigFather({ id: maleParent.id, relId: maleParent.relationship_id || "", type: maleParent.relationship_type || "BIOLOGICAL" });
      setEditFatherId(maleParent.id);
      setEditFatherRelType(maleParent.relationship_type || "BIOLOGICAL");
    } else {
      setOrigFather(null);
      setEditFatherId("");
      setEditFatherRelType("BIOLOGICAL");
    }

    if (femaleParent) {
      setOrigMother({ id: femaleParent.id, relId: femaleParent.relationship_id || "", type: femaleParent.relationship_type || "BIOLOGICAL" });
      setEditMotherId(femaleParent.id);
      setEditMotherRelType(femaleParent.relationship_type || "BIOLOGICAL");
    } else {
      setOrigMother(null);
      setEditMotherId("");
      setEditMotherRelType("BIOLOGICAL");
    }

    setEditExtraRelKind("");
    setEditExtraRelTargetId("");
    setEditExtraRelType("MARRIED");
    setShowEditModal(true);
  };

  const handlePhotoUpload = async (file: File) => {
    setUploadingPhoto(true);
    const fd = new FormData();
    fd.append("file", file);
    const upRes = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/upload-photo/`, {
      method: "POST",
      body: fd,
    });
    setUploadingPhoto(false);
    if (upRes.success && upRes.data?.url) {
      setEditAvatarUrl(upRes.data.url);
    } else {
      setEditFeedback({ type: "error", text: upRes.error?.message || "Failed to upload person photo." });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFirstName.trim()) return;
    setSavingEdit(true);
    setEditFeedback(null);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/${personId}/`, {
      method: "PATCH",
      body: JSON.stringify({
        first_name: editFirstName.trim(),
        father_name: editFatherName.trim(),
        grandfather_name: editGrandfatherName.trim(),
        amharic_name: editAmharicName.trim(),
        maiden_name: editMaidenName.trim(),
        gender: editGender,
        is_living: editIsLiving,
        birth_date: editBirthDate || null,
        birth_year: editBirthYear ? parseInt(editBirthYear, 10) : null,
        death_date: !editIsLiving && editDeathDate ? editDeathDate : null,
        death_year: !editIsLiving && editDeathYear ? parseInt(editDeathYear, 10) : null,
        birth_place: editBirthPlace.trim(),
        death_place: !editIsLiving ? editDeathPlace.trim() : "",
        cultural_titles: editTitles.trim(),
        biography: editBio.trim(),
        avatar_url: editAvatarUrl.trim(),
      }),
    });

    if (!res.success) {
      setSavingEdit(false);
      setEditFeedback({
        type: "error",
        text: tr(res.error?.message || "Could not update profile."),
      });
      return;
    }

    const relErrors: string[] = [];
    const syncParentSlot = async (
      orig: { id: string; relId: string; type: string } | null,
      nextId: string,
      nextType: string
    ) => {
      if (orig && orig.id !== nextId && orig.relId) {
        const delRes = await apiRequest(
          `/api/v1/families/by-slug/${slug}/relationships/parent-child/${orig.relId}/`,
          { method: "DELETE" }
        );
        if (!delRes.success) relErrors.push(delRes.error?.message || "Could not update previous parent link.");
      }
      if (nextId && (!orig || orig.id !== nextId)) {
        const addRes = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/parent-child/`, {
          method: "POST",
          body: JSON.stringify({
            parent_id: nextId,
            child_id: personId,
            relationship_type: nextType,
          }),
        });
        if (!addRes.success) relErrors.push(addRes.error?.message || "Could not add parent link.");
      } else if (nextId && orig && orig.id === nextId && orig.relId && orig.type !== nextType) {
        const patchRes = await apiRequest(
          `/api/v1/families/by-slug/${slug}/relationships/parent-child/${orig.relId}/`,
          { method: "PATCH", body: JSON.stringify({ relationship_type: nextType }) }
        );
        if (!patchRes.success) relErrors.push(patchRes.error?.message || "Could not update parent type.");
      }
    };

    await syncParentSlot(origFather, editFatherId, editFatherRelType);
    if (!editMotherId || editMotherId !== editFatherId) {
      await syncParentSlot(origMother, editMotherId, editMotherRelType);
    }

    if (editExtraRelKind && editExtraRelTargetId) {
      if (editExtraRelKind === "PARTNER") {
        const pRes = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/partner/`, {
          method: "POST",
          body: JSON.stringify({
            person1_id: personId,
            person2_id: editExtraRelTargetId,
            relationship_type: editExtraRelType,
          }),
        });
        if (!pRes.success) relErrors.push(pRes.error?.message || "Could not add partner link.");
      } else if (editExtraRelKind === "PARENT_OF") {
        const pcRes = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/parent-child/`, {
          method: "POST",
          body: JSON.stringify({
            parent_id: personId,
            child_id: editExtraRelTargetId,
            relationship_type: editExtraRelType,
          }),
        });
        if (!pcRes.success) relErrors.push(pcRes.error?.message || "Could not add child link.");
      } else if (editExtraRelKind === "SIBLING_OF") {
        const sibRes = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/${personId}/relatives/`, {
          method: "POST",
          body: JSON.stringify({
            mode: "EXISTING",
            relation_kind: "SIBLING_OF",
            target_person_id: editExtraRelTargetId,
            relationship_type: editExtraRelType,
          }),
        });
        if (!sibRes.success) relErrors.push(sibRes.error?.message || "Could not add sibling link.");
      }
    }

    setSavingEdit(false);
    setShowEditModal(false);
    if (relErrors.length > 0) {
      setEditFeedback({
        type: "error",
        text: `${tr("Profile saved, with relationship note:")} ${relErrors[0]}`,
      });
    } else {
      setEditFeedback({
        type: "success",
        text: tr(res.message || "Profile and family connections updated or submitted for approval."),
      });
    }
    await loadPerson();
  };

  const handleAddRelationship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRelTargetId || !person) return;
    setRelBusy(true);
    setEditFeedback(null);
    let res: any;
    if (newRelKind === "PARTNER") {
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/partner/`, {
        method: "POST",
        body: JSON.stringify({
          person1_id: person.id,
          person2_id: newRelTargetId,
          relationship_type: newRelType === "BIOLOGICAL" ? "MARRIED" : newRelType,
        }),
      });
    } else {
      const parentId = newRelKind === "CHILD_OF" ? newRelTargetId : person.id;
      const childId = newRelKind === "CHILD_OF" ? person.id : newRelTargetId;
      res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/parent-child/`, {
        method: "POST",
        body: JSON.stringify({
          parent_id: parentId,
          child_id: childId,
          relationship_type: newRelType,
        }),
      });
    }
    setRelBusy(false);
    if (res.success) {
      setNewRelTargetId("");
      setEditFeedback({ type: "success", text: res.message || "Relationship updated or queued for approval." });
      await loadPerson();
    } else {
      setEditFeedback({ type: "error", text: res.error?.message || "Could not save relationship." });
    }
  };

  const handleChangeRelType = async (
    kind: "parent-child" | "partner",
    relationshipId: string,
    newType: string
  ) => {
    setRelBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/${kind}/${relationshipId}/`, {
      method: "PATCH",
      body: JSON.stringify({ relationship_type: newType }),
    });
    setRelBusy(false);
    if (res.success) {
      setEditFeedback({ type: "success", text: res.message || tr("Relationship type updated.") });
      await loadPerson();
    } else {
      setEditFeedback({ type: "error", text: res.error?.message || tr("Failed to update relationship.") });
    }
  };

  const handleRemoveRel = async (kind: "parent-child" | "partner", relationshipId: string, label: string) => {
    if (!confirm(`${tr("Remove relationship with")} ${label}? ${tr("Managers remove immediately; ordinary members submit a removal proposal.")}`)) {
      return;
    }
    setRelBusy(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/relationships/${kind}/${relationshipId}/`, {
      method: "DELETE",
    });
    setRelBusy(false);
    if (res.success) {
      setEditFeedback({ type: "success", text: res.message || tr("Relationship removed or queued for approval.") });
      await loadPerson();
    } else {
      setEditFeedback({ type: "error", text: res.error?.message || tr("Failed to remove relationship.") });
    }
  };

  if (loading) {
    return (
      <div className="min-h-[45vh] flex flex-col items-center justify-center text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
        <Loader2 className="w-6 h-6 animate-spin text-brand-ink mb-2" />
        <span>{tr("Loading family member profile...")}</span>
      </div>
    );
  }

  if (!person) {
    return (
      <div className="max-w-3xl mx-auto bg-white dark:bg-[#141417] rounded-xl p-8 border border-[#EAE3D6] dark:border-[#242429] text-center space-y-3 text-xs">
        <p className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Profile Unavailable")}</p>
        <p className="text-[#5A5A5A] dark:text-[#A1A1AA]">{error}</p>
        <Link href={`/${slug}/tree`} className="inline-block text-brand-ink font-semibold hover:underline">
          &larr; {tr("Back to Family Tree")}
        </Link>
      </div>
    );
  }

  const birthText = person.birth_date || (person.birth_year ? String(person.birth_year) : tr("Unknown"));
  const deathText = person.is_living
    ? tr("Present (Living)")
    : person.death_date || (person.death_year ? String(person.death_year) : tr("Deceased"));
  const rel = person.relationship_to_caller;
  const stories = Array.isArray(person.linked_stories) ? person.linked_stories : [];
  const memories = Array.isArray(person.tagged_memories) ? person.tagged_memories : [];
  const parents = Array.isArray(person.parents) ? person.parents : [];
  const children = Array.isArray(person.children) ? person.children : [];
  const partners = Array.isArray(person.partners) ? person.partners : [];
  const siblings = Array.isArray(person.siblings) ? person.siblings : [];
  const extendedRelatives = Array.isArray(person.extended_relatives) ? person.extended_relatives : [];

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-16">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE3D6] dark:border-[#242429]">
        <Link
          href={`/${slug}/tree`}
          className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA] flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Tree Canvas")}
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddRelativeModal(true)}
            className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-md bg-brand hover:bg-brand-dark text-xs font-semibold text-white transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{tr("Add Relative")}</span>
          </button>
          <button
            type="button"
            onClick={openEditModal}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]"
          >
            <Pencil className="w-3.5 h-3.5 text-brand-ink" />
            <span>{tr("Edit / Propose Details")}</span>
          </button>
          <Link
            href={`/${slug}/tree/kinship`}
            className="text-xs font-semibold text-brand-ink hover:underline"
          >
            {tr("Find My Relationship")} &rarr;
          </Link>
        </div>
      </div>

      {editFeedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            editFeedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span>{editFeedback.text}</span>
          <button aria-label={tr("Close")} type="button" onClick={() => setEditFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Person Header Card */}
      <div className="bg-white dark:bg-[#141417] rounded-2xl p-8 border border-[#EAE3D6] dark:border-[#242429] shadow-[0_2px_8px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row items-center sm:items-start gap-6">
        {person.avatar_url ? (
          <img
            src={resolveMediaUrl(person.avatar_url)}
            alt={person.full_name}
            className="w-24 h-24 rounded-full object-cover border border-[#EAE3D6] dark:border-[#34343C] shadow-md shrink-0"
          />
        ) : (
          <div className="w-24 h-24 rounded-full bg-[#8B5E3C] text-white flex items-center justify-center font-serif font-bold text-4xl shadow-md shrink-0">
            {(person.first_name || "P").charAt(0)}
          </div>
        )}

        <div className="flex-1 text-center sm:text-left space-y-2">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h1 className="font-serif text-3xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {person.full_name}
            </h1>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                person.is_living
                  ? "bg-emerald-50 border border-emerald-200 text-emerald-700"
                  : "bg-gray-100 border border-gray-200 text-gray-700"
              }`}
            >
              {person.is_living ? tr("Living") : tr("Deceased")}
            </span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#F6F1E9] dark:bg-[#241E17] border border-[#EAE3D6] dark:border-[#3A2F22] font-medium text-brand-ink">
              {tr("Generation")} {person.generation_level}
            </span>
          </div>

          {person.amharic_name && (
            <p className="font-serif text-base text-brand-ink font-medium">
              {person.amharic_name}
            </p>
          )}
          {person.aliases && (
            <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
              {tr("Also known as:")} {person.aliases}
            </p>
          )}
          {person.cultural_titles && (
            <p className="font-serif text-sm text-[#6B6B6B] dark:text-[#A1A1AA] font-medium">
              {person.cultural_titles}
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs text-[#5A5A5A] dark:text-[#A1A1AA]">
            <span className="flex items-center">
              <Calendar className="w-3.5 h-3.5 mr-1 text-brand-ink" />
              {person.is_minor_masked ? tr("Protected (Minor)") : `${birthText} – ${deathText}`}
            </span>
            {person.birth_place && (
              <span className="flex items-center">
                <MapPin className="w-3.5 h-3.5 mr-1 text-brand-ink" />
                {tr("Born in")} {tr(person.birth_place)}
              </span>
            )}
            {!person.is_living && person.death_place && (
              <span className="flex items-center">
                <MapPin className="w-3.5 h-3.5 mr-1 text-[#6B6B6B] dark:text-[#A1A1AA]" />
                {tr("Passed in")} {person.death_place}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Viewer-Specific Relationship Perspective Card */}
      <div className="bg-[#FAF5EE] dark:bg-[#1A1713] rounded-2xl p-6 border border-[#EAE3D6] dark:border-[#342B22] space-y-3 text-xs">
        <div className="flex items-center space-x-2 text-[11px] uppercase tracking-widest text-brand-ink font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{tr("HOW THIS RELATIVE IS CONNECTED TO YOU")}</span>
        </div>

        {!person.caller_has_person_link ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[#5A5A5A] dark:text-[#A1A1AA]">
            <span>
              {tr("Link your Adera account to your own profile in the Family Tree to see your exact relationship.")}
            </span>
            <Link
              href={`/${slug}/tree/kinship`}
              className="font-semibold text-brand-ink hover:underline shrink-0"
            >
              {tr("Link Profile & Calculate")} &rarr;
            </Link>
          </div>
        ) : rel?.relationship_code === "UNLINKED" ? (
          <div className="flex items-center space-x-2 text-[#5A5A5A] dark:text-[#A1A1AA]">
            <AlertCircle className="w-4 h-4 text-brand-ink" />
            <span>{tr("No confirmed relationship found in the recorded family tree.")}</span>
          </div>
        ) : rel ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {rel.relationship_code === "SELF"
                  ? tr("This is your linked family profile")
                  : language === "am" && rel.relationship_am
                  ? rel.relationship_am
                  : `${tr("Your")} ${(rel.detailed_title || rel.relationship_en).toLowerCase()}`}
              </p>
              {language !== "am" && rel.relationship_am && (
                <span className="text-xs px-2 py-0.5 rounded bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#34343C] text-brand-ink font-medium">
                  {rel.relationship_am}
                </span>
              )}
              {rel.side && rel.relationship_code !== "UNLINKED" && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#34343C] text-[#5A5A5A] dark:text-[#A1A1AA] font-semibold">
                  {tr(
                    rel.side_label ||
                      (rel.side === "PATERNAL"
                        ? "Paternal Side"
                        : rel.side === "MATERNAL"
                        ? "Maternal Side"
                        : rel.side === "BOTH"
                        ? "Both Paternal & Maternal Sides"
                        : "Cannot be determined")
                  )}
                </span>
              )}
            </div>

            {Array.isArray(rel.ambiguity_notes) && rel.ambiguity_notes.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[12px] text-amber-900 space-y-1">
                {rel.ambiguity_notes.map((n: string, i: number) => (
                  <p key={i}>{n}</p>
                ))}
              </div>
            )}

            {Array.isArray(rel.path_nodes) && rel.path_nodes.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {rel.path_nodes.map((node: any, idx: number) => (
                  <div key={`${node.id}-${idx}`} className="flex items-center space-x-2">
                    <Link
                      href={`/${slug}/tree/person/${node.id}`}
                      className="px-2.5 py-1 rounded bg-white dark:bg-[#141417] border border-[#D5C9B8] dark:border-[#34343C] hover:border-[#C18B58] font-medium text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      {node.full_name}
                    </Link>
                    {idx < rel.path_nodes.length - 1 && (
                      <ArrowRight className="w-3.5 h-3.5 text-brand-ink" />
                    )}
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(rel.explanation_sentences) && rel.explanation_sentences.length > 0 && (
              <ul className="list-disc list-inside text-[#5A5A5A] dark:text-[#A1A1AA] space-y-0.5 pt-1">
                {rel.explanation_sentences.map((s: string, i: number) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>

      {/* Tabs */}
      <div className="flex kk-tabs border-b border-[#EAE3D6] dark:border-[#242429] gap-6 sm:gap-8 text-xs font-medium">
        <button
          onClick={() => setActiveTab("bio")}
          className={`pb-3 transition-colors relative ${
            activeTab === "bio"
              ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
          }`}
        >
          {tr("Biography & Stories")} ({stories.length})
        </button>
        <button
          onClick={() => setActiveTab("family")}
          className={`pb-3 transition-colors relative ${
            activeTab === "family"
              ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
          }`}
        >
          {tr("Family Relationships")} ({parents.length + partners.length + siblings.length + children.length + extendedRelatives.length})
        </button>
        <button
          onClick={() => setActiveTab("memories")}
          className={`pb-3 transition-colors relative ${
            activeTab === "memories"
              ? "text-[#2B2B2B] dark:text-[#FAFAFA] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-[#FAFAFA]"
          }`}
        >
          {tr("Photos & Memories")} ({memories.length})
        </button>
      </div>

      {/* 1. BIOGRAPHY & LINKED STORIES */}
      {activeTab === "bio" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#141417] rounded-xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#242429] space-y-3">
            <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Biography & Background")}
            </h3>
            <p className="text-xs sm:text-sm text-[#5A5A5A] dark:text-[#A1A1AA] font-light leading-relaxed">
              {person.is_minor_masked
                ? tr("Protected under minor privacy settings.")
                : person.biography || tr("No biography has been written for this relative yet.")}
            </p>
          </div>

          <div className="bg-white dark:bg-[#141417] rounded-xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#242429] space-y-4">
            <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Linked Family Stories")}
            </h3>
            {stories.length === 0 ? (
              <p className="text-xs text-[#6B6B6B] dark:text-[#A1A1AA]">
                {tr("No published stories linked to this relative yet.")}
              </p>
            ) : (
              <div className="space-y-3">
                {stories.map((st: any) => (
                  <Link
                    key={st.id}
                    href={`/${slug}/stories/${st.id}`}
                    className="block p-4 rounded-xl bg-[#F6F1E9]/60 dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-serif font-bold text-sm text-[#2B2B2B] dark:text-[#FAFAFA]">{st.title}</h4>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                        {st.story_type}
                      </span>
                    </div>
                    {st.summary && <p className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] font-light">{st.summary}</p>}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. FAMILY RELATIONSHIPS */}
      {activeTab === "family" && (
        <div className="bg-white dark:bg-[#141417] rounded-xl p-6 sm:p-8 border border-[#EAE3D6] dark:border-[#242429] space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Recorded Genealogical Relationships")}
            </h3>
            <button
              type="button"
              onClick={() => setShowAddRelativeModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-xs font-semibold transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{tr("Add Relative")}</span>
            </button>
          </div>

          {/* Connect / Propose Relationship Form */}
          <form onSubmit={handleAddRelationship} className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF5EE] dark:bg-[#241E17] p-4 space-y-3 text-xs">
            <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA] flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-brand-ink" />
              <span>{tr("Add or Propose Connection for")} {person.full_name}</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select
                value={newRelKind}
                onChange={(e) => {
                  const val = e.target.value as "PARENT_OF" | "CHILD_OF" | "PARTNER";
                  setNewRelKind(val);
                  setNewRelType(val === "PARTNER" ? "MARRIED" : "BIOLOGICAL");
                }}
                className="px-2.5 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417]"
              >
                <option value="CHILD_OF">{tr("Selected person is PARENT of")} {person.first_name}</option>
                <option value="PARENT_OF">{tr("Selected person is CHILD of")} {person.first_name}</option>
                <option value="PARTNER">{tr("Selected person is SPOUSE/PARTNER of")} {person.first_name}</option>
              </select>
              <select
                value={newRelTargetId}
                onChange={(e) => setNewRelTargetId(e.target.value)}
                required
                className="px-2.5 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] sm:col-span-2"
              >
                <option value="">{tr("-- Choose relative in tree --")}</option>
                {allPersons.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} {p.birth_year ? `(b. ${p.birth_year})` : ""}
                  </option>
                ))}
              </select>
              <select
                value={newRelType}
                onChange={(e) => setNewRelType(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417]"
              >
                {newRelKind === "PARTNER" ? (
                  <>
                    <option value="MARRIED">{tr("Married")}</option>
                    <option value="PARTNER">{tr("Partner")}</option>
                    <option value="WIDOWED">{tr("Widowed")}</option>
                    <option value="DIVORCED">{tr("Divorced")}</option>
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
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                Direction &amp; permissions are validated on the server; ordinary members create a pending proposal.
              </span>
              <button
                type="submit"
                disabled={relBusy || !newRelTargetId}
                className="px-4 py-1.5 rounded-lg bg-brand text-white font-semibold hover:bg-brand-dark disabled:opacity-50"
              >
                {relBusy ? "Saving..." : "Connect"}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Parents */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] space-y-2">
              <span className="text-[11px] uppercase font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("Parents")}</span>
              {parents.length === 0 ? (
                <p className="text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("No parents recorded yet.")}</p>
              ) : (
                parents.map((p: any) => (
                  <div key={p.id} className="p-2 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-between gap-2">
                    <Link href={`/${slug}/tree/person/${p.id}`} className="min-w-0 flex-1 hover:text-brand-ink">
                      <p className="font-serif font-bold text-xs text-[#2B2B2B] dark:text-[#FAFAFA] truncate">{p.full_name}</p>
                      <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {tr(p.relationship_type_display || p.relationship_type)} {tr("Parent")}
                      </p>
                    </Link>
                    {p.relationship_id && (
                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          aria-label={`Parent type for ${p.full_name}`}
                          value={p.relationship_type}
                          disabled={relBusy}
                          onChange={(e) => handleChangeRelType("parent-child", p.relationship_id, e.target.value)}
                          className="rounded border border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="BIOLOGICAL">{tr("Biological")}</option>
                          <option value="ADOPTIVE">{tr("Adoptive")}</option>
                          <option value="STEP">{tr("Step")}</option>
                          <option value="FOSTER">{tr("Foster")}</option>
                        </select>
                        <button
                          type="button"
                          disabled={relBusy}
                          onClick={() => handleRemoveRel("parent-child", p.relationship_id, p.full_name)}
                          className="p-1 rounded text-red-700 hover:bg-red-50"
                          title={tr("Remove parent relationship")}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Spouses / Partners */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] space-y-2">
              <span className="text-[11px] uppercase font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("Spouse / Partner")}</span>
              {partners.length === 0 ? (
                <p className="text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("No spouse or partner recorded.")}</p>
              ) : (
                partners.map((pt: any) => (
                  <div key={pt.id} className="p-2 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-between gap-2">
                    <Link href={`/${slug}/tree/person/${pt.id}`} className="min-w-0 flex-1 hover:text-brand-ink">
                      <p className="font-serif font-bold text-xs text-[#2B2B2B] dark:text-[#FAFAFA] truncate">{pt.full_name}</p>
                      <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {pt.gender === "FEMALE" ? tr("Wife") : pt.gender === "MALE" ? tr("Husband") : tr("Partner")} &middot;{" "}
                        {tr(pt.relationship_type_display || pt.relationship_type)}
                        {pt.marriage_date ? ` (${pt.marriage_date})` : ""}
                      </p>
                    </Link>
                    {pt.relationship_id && (
                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          aria-label={`Partner type for ${pt.full_name}`}
                          value={pt.relationship_type}
                          disabled={relBusy}
                          onChange={(e) => handleChangeRelType("partner", pt.relationship_id, e.target.value)}
                          className="rounded border border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="MARRIED">{tr("Married")}</option>
                          <option value="PARTNER">{tr("Partner")}</option>
                          <option value="WIDOWED">{tr("Widowed")}</option>
                          <option value="DIVORCED">{tr("Divorced")}</option>
                        </select>
                        <button
                          type="button"
                          disabled={relBusy}
                          onClick={() => handleRemoveRel("partner", pt.relationship_id, pt.full_name)}
                          className="p-1 rounded text-red-700 hover:bg-red-50"
                          title={tr("Remove partner relationship")}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Siblings */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] space-y-2">
              <span className="text-[11px] uppercase font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("Siblings")}</span>
              {siblings.length === 0 ? (
                <p className="text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("No siblings recorded.")}</p>
              ) : (
                siblings.map((s: any) => (
                  <Link
                    key={s.id}
                    href={`/${slug}/tree/person/${s.id}`}
                    className="block p-2 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58]"
                  >
                    <p className="font-serif font-bold text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">{s.full_name}</p>
                    <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      {s.gender === "MALE" ? tr("Brother") : s.gender === "FEMALE" ? tr("Sister") : tr("Sibling")}
                    </p>
                  </Link>
                ))
              )}
            </div>

            {/* Children */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] space-y-2">
              <span className="text-[11px] uppercase font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("Children")}</span>
              {children.length === 0 ? (
                <p className="text-[#6B6B6B] dark:text-[#A1A1AA]">{tr("No children recorded.")}</p>
              ) : (
                children.map((c: any) => (
                  <div key={c.id} className="p-2 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] flex items-center justify-between gap-2">
                    <Link href={`/${slug}/tree/person/${c.id}`} className="min-w-0 flex-1 hover:text-brand-ink">
                      <p className="font-serif font-bold text-xs text-[#2B2B2B] dark:text-[#FAFAFA] truncate">{c.full_name}</p>
                      <p className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {tr(c.relationship_type_display || c.relationship_type)} {tr("Child")}
                      </p>
                    </Link>
                    {c.relationship_id && (
                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          aria-label={`Child type for ${c.full_name}`}
                          value={c.relationship_type}
                          disabled={relBusy}
                          onChange={(e) => handleChangeRelType("parent-child", c.relationship_id, e.target.value)}
                          className="rounded border border-[#D5C9B8] dark:border-[#34343C] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="BIOLOGICAL">{tr("Biological")}</option>
                          <option value="ADOPTIVE">{tr("Adoptive")}</option>
                          <option value="STEP">{tr("Step")}</option>
                          <option value="FOSTER">{tr("Foster")}</option>
                        </select>
                        <button
                          type="button"
                          disabled={relBusy}
                          onClick={() => handleRemoveRel("parent-child", c.relationship_id, c.full_name)}
                          className="p-1 rounded text-red-700 hover:bg-red-50"
                          title={tr("Remove child relationship")}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Extended Relatives (Uncles, Aunts, Grandparents, Grandchildren, Nieces, Nephews, Cousins) */}
          <div className="p-4 rounded-xl bg-[#F6F1E9]/40 dark:bg-[#1A1A1F] border border-[#EAE3D6] dark:border-[#2D2D34] space-y-3 text-xs">
            <span className="text-[11px] uppercase font-bold text-[#6B6B6B] dark:text-[#A1A1AA]">
              {tr("Extended Family (Uncles, Aunts, Grandparents, Cousins & More)")}
            </span>
            {extendedRelatives.length === 0 ? (
              <p className="text-[#6B6B6B] dark:text-[#A1A1AA]">
                {tr("No extended relatives recorded yet. Use Add Relative to link an uncle, aunt, grandparent, or cousin.")}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {extendedRelatives.map((er: any, idx: number) => (
                  <Link
                    key={`${er.id}-${idx}`}
                    href={`/${slug}/tree/person/${er.id}`}
                    className="block p-2.5 rounded-lg bg-white dark:bg-[#141417] border border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58]"
                  >
                    <p className="font-serif font-bold text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">{er.full_name}</p>
                    <p className="text-[11px] text-brand-ink font-medium">
                      {language === "am" && er.relation_label_am ? er.relation_label_am : tr(er.relation_label)}
                      {er.is_unconfirmed ? ` · ${tr("Claim")}` : ""}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. MEMORIES */}
      {activeTab === "memories" && (
        <div className="bg-white dark:bg-[#141417] rounded-xl p-6 border border-[#EAE3D6] dark:border-[#242429]">
          {memories.length === 0 ? (
            <p className="text-center text-xs text-[#6B6B6B] dark:text-[#A1A1AA] py-6">
              {tr("No published memories tagged with this relative yet.")}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {memories.map((m: any) => (
                <Link
                  key={m.id}
                  href={`/${slug}/memories/${m.id}`}
                  className="bg-white dark:bg-[#1A1A1F] rounded-xl overflow-hidden border border-[#EAE3D6] dark:border-[#2D2D34] hover:border-[#C18B58] shadow-xs"
                >
                  <div className="aspect-[4/3] bg-[#EAE3D6] dark:bg-[#242429] overflow-hidden flex items-center justify-center text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {m.file_url ? (
                      <img src={resolveMediaUrl(m.file_url)} alt={m.title} className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-8 h-8" />
                    )}
                  </div>
                  <div className="p-4">
                    <h4 className="font-serif font-bold text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">{m.title}</h4>
                    <div className="flex justify-between items-center text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA] mt-2">
                      <span>{m.media_type}</span>
                      <span>{m.date_display}</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Relative Modal */}
      {showAddRelativeModal && (
        <AddRelativeModal
          familySlug={slug}
          anchorPerson={person}
          allPersons={allPersons}
          onClose={() => setShowAddRelativeModal(false)}
          onSuccess={async (msg) => {
            setShowAddRelativeModal(false);
            setEditFeedback({ type: "success", text: msg });
            await loadPerson();
          }}
        />
      )}

      {/* Edit / Propose Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-[#141417] rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 border border-[#EAE3D6] dark:border-[#242429] shadow-2xl space-y-4 my-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Edit Person Profile")}</h3>
                <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {tr("Managers save directly; ordinary members submit an edit proposal for approval.")}
                </p>
              </div>
              <button type="button" onClick={() => setShowEditModal(false)} aria-label={tr("Close")} className="text-[#6B6B6B] dark:text-[#A1A1AA] hover:text-[#2B2B2B] dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <AmharicInputHelper compact />
            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("First Name *")}</label>
                  <input type="text" required value={editFirstName} onChange={(e) => setEditFirstName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Father's Name")}</label>
                  <input type="text" value={editFatherName} onChange={(e) => setEditFatherName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Grandfather's Name")}</label>
                  <input type="text" value={editGrandfatherName} onChange={(e) => setEditGrandfatherName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Amharic / Local Script Name")}</label>
                  <input type="text" data-keyboard-mode="amharic" lang="am" dir="ltr" value={editAmharicName} onChange={(e) => setEditAmharicName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Maiden / Birth Surname")}</label>
                  <input type="text" value={editMaidenName} onChange={(e) => setEditMaidenName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
              </div>

              {/* Gender & Living Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Gender")}</label>
                  <select value={editGender} onChange={(e) => setEditGender(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]">
                    <option value="MALE">{tr("Male")}</option>
                    <option value="FEMALE">{tr("Female")}</option>
                    <option value="OTHER">{tr("Other")}</option>
                    <option value="UNKNOWN">{tr("Unknown")}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Status")}</label>
                  <select value={editIsLiving ? "LIVING" : "DECEASED"} onChange={(e) => setEditIsLiving(e.target.value === "LIVING")} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]">
                    <option value="LIVING">{tr("Living")}</option>
                    <option value="DECEASED">{tr("Deceased")}</option>
                  </select>
                </div>
              </div>

              {/* Birth Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Birth Year")}</label>
                  <input type="number" value={editBirthYear} onChange={(e) => setEditBirthYear(e.target.value)} placeholder={tr("e.g. 1968")} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Birth Date")}</label>
                  <input type="date" value={editBirthDate} onChange={(e) => setEditBirthDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Place of Birth")}</label>
                  <input type="text" value={editBirthPlace} onChange={(e) => setEditBirthPlace(e.target.value)} placeholder={tr("e.g. North Shewa")} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                </div>
              </div>

              {/* Death Details */}
              {!editIsLiving && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-lg bg-[#F6F1E9]/50 dark:bg-[#221C17] border border-[#EAE3D6] dark:border-[#342B22]">
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Death Year")}</label>
                    <input type="number" value={editDeathYear} onChange={(e) => setEditDeathYear(e.target.value)} placeholder={tr("e.g. 2019")} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Death Date")}</label>
                    <input type="date" value={editDeathDate} onChange={(e) => setEditDeathDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Place of Passing")}</label>
                    <input type="text" value={editDeathPlace} onChange={(e) => setEditDeathPlace(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
                  </div>
                </div>
              )}

              {/* Parents & Family Connections */}
              <div className="p-3.5 rounded-xl bg-[#FAF5EE] dark:bg-[#1C1814] border border-[#EAE3D6] dark:border-[#342B22] space-y-3">
                <p className="font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Parents & Family Connections")}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-7">
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Father (Paternal Parent)")}</label>
                    <select
                      value={editFatherId}
                      onChange={(e) => setEditFatherId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      <option value="">{tr("-- Not selected / Unknown --")}</option>
                      {allPersons.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.gender && p.gender !== "UNKNOWN" ? `(${p.gender.toLowerCase()})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">{tr("Parent Type")}</label>
                    <select
                      value={editFatherRelType}
                      onChange={(e) => setEditFatherRelType(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      <option value="BIOLOGICAL">{tr("Biological")}</option>
                      <option value="ADOPTIVE">{tr("Adoptive")}</option>
                      <option value="STEP">{tr("Step")}</option>
                      <option value="FOSTER">{tr("Foster")}</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-7">
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Mother (Maternal Parent)")}</label>
                    <select
                      value={editMotherId}
                      onChange={(e) => setEditMotherId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      <option value="">{tr("-- Not selected / Unknown --")}</option>
                      {allPersons.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.gender && p.gender !== "UNKNOWN" ? `(${p.gender.toLowerCase()})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block font-medium text-[#5A5A5A] dark:text-[#A1A1AA] mb-1">{tr("Parent Type")}</label>
                    <select
                      value={editMotherRelType}
                      onChange={(e) => setEditMotherRelType(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA]"
                    >
                      <option value="BIOLOGICAL">{tr("Biological")}</option>
                      <option value="ADOPTIVE">{tr("Adoptive")}</option>
                      <option value="STEP">{tr("Step")}</option>
                      <option value="FOSTER">{tr("Foster")}</option>
                    </select>
                  </div>
                </div>

                {allPersons.length > 0 && (
                  <div className="pt-2 border-t border-[#EAE3D6] dark:border-[#342B22] space-y-1.5">
                    <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">
                      {tr("Add Spouse / Child / Sibling Link (Optional)")}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={editExtraRelKind}
                        onChange={(e) => {
                          const val = e.target.value as any;
                          setEditExtraRelKind(val);
                          setEditExtraRelType(val === "PARTNER" ? "MARRIED" : "BIOLOGICAL");
                        }}
                        className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417]"
                      >
                        <option value="">{tr("None (keep existing)")}</option>
                        <option value="PARTNER">{tr("Spouse / Partner of")}</option>
                        <option value="PARENT_OF">{tr("Parent of (existing relative)")}</option>
                        <option value="SIBLING_OF">{tr("Sibling of")}</option>
                      </select>
                      {editExtraRelKind && (
                        <>
                          <select
                            value={editExtraRelTargetId}
                            onChange={(e) => setEditExtraRelTargetId(e.target.value)}
                            className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417]"
                          >
                            <option value="">{tr("-- Select relative --")}</option>
                            {allPersons.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.full_name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editExtraRelType}
                            onChange={(e) => setEditExtraRelType(e.target.value)}
                            className="px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417]"
                          >
                            {editExtraRelKind === "PARTNER" ? (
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
              </div>

              {/* Profile Photo */}
              <div className="space-y-1.5">
                <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA]">{tr("Profile Photo")}</label>
                <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg border border-[#EAE3D6] dark:border-[#2D2D34] bg-[#FAF8F5] dark:bg-[#1A1A1F]">
                  {editAvatarUrl && (
                    <img
                      src={resolveMediaUrl(editAvatarUrl)}
                      alt={editFirstName || "Preview"}
                      className="w-10 h-10 rounded-full object-cover border border-[#D5C9B8] dark:border-[#34343C] shrink-0"
                    />
                  )}
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] cursor-pointer hover:bg-[#FAF5EE] dark:hover:bg-[#241E17] font-semibold shrink-0">
                    <Upload className="w-3.5 h-3.5 text-brand-ink" />
                    <span>{uploadingPhoto ? tr("Uploading...") : tr("Upload Profile Photo")}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePhotoUpload(f);
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    value={editAvatarUrl}
                    onChange={(e) => setEditAvatarUrl(e.target.value)}
                    placeholder={tr("Or paste photo URL (https://...)")}
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#141417] text-[#2B2B2B] dark:text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Cultural / Honorary Titles")}</label>
                <input type="text" value={editTitles} onChange={(e) => setEditTitles(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
              </div>

              <div>
                <label className="block font-medium text-[#2B2B2B] dark:text-[#FAFAFA] mb-1">{tr("Biography & Additional Notes")}</label>
                <textarea rows={3} value={editBio} onChange={(e) => setEditBio(e.target.value)} placeholder={tr("Share background, hometown, stories, or titles...")} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] bg-white dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA]" />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button type="button" onClick={() => setShowEditModal(false)} className="px-3.5 py-1.5 rounded border border-[#D5C9B8] dark:border-[#34343C] text-[#5A5A5A] dark:text-[#A1A1AA]">{tr("Cancel")}</button>
                <button type="submit" disabled={savingEdit} className="px-4 py-1.5 rounded bg-brand text-white font-semibold hover:bg-brand-dark disabled:opacity-50">
                  {savingEdit ? tr("Saving...") : tr("Save Changes")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
