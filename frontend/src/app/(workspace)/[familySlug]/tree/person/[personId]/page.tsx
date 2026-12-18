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
  X,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";

export default function PersonProfilePage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "family";
  const personId = (params?.personId as string) || "";

  const [activeTab, setActiveTab] = useState<"bio" | "family" | "memories">("bio");
  const [loading, setLoading] = useState(true);
  const [person, setPerson] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editFirstName, setEditFirstName] = useState("");
  const [editFatherName, setEditFatherName] = useState("");
  const [editGrandfatherName, setEditGrandfatherName] = useState("");
  const [editAmharicName, setEditAmharicName] = useState("");
  const [editAliases, setEditAliases] = useState("");
  const [editGender, setEditGender] = useState("UNKNOWN");
  const [editIsLiving, setEditIsLiving] = useState(true);
  const [editBirthYear, setEditBirthYear] = useState("");
  const [editDeathYear, setEditDeathYear] = useState("");
  const [editBirthPlace, setEditBirthPlace] = useState("");
  const [editDeathPlace, setEditDeathPlace] = useState("");
  const [editTitles, setEditTitles] = useState("");
  const [editBio, setEditBio] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editFeedback, setEditFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function loadPerson() {
    if (!personId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/persons/${personId}/`);
    if (res.success && res.data) {
      setPerson(res.data);
    } else {
      setError(res.error?.message || "Person profile not found in this Family Space.");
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
    setEditAliases(person.aliases || "");
    setEditGender(person.gender || "UNKNOWN");
    setEditIsLiving(person.is_living !== false);
    setEditBirthYear(person.birth_year ? String(person.birth_year) : "");
    setEditDeathYear(person.death_year ? String(person.death_year) : "");
    setEditBirthPlace(person.birth_place || "");
    setEditDeathPlace(person.death_place || "");
    setEditTitles(person.cultural_titles || "");
    setEditBio(person.biography || "");
    setShowEditModal(true);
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
        aliases: editAliases.trim(),
        gender: editGender,
        is_living: editIsLiving,
        birth_year: editBirthYear ? parseInt(editBirthYear, 10) : null,
        death_year: !editIsLiving && editDeathYear ? parseInt(editDeathYear, 10) : null,
        birth_place: editBirthPlace.trim(),
        death_place: !editIsLiving ? editDeathPlace.trim() : "",
        cultural_titles: editTitles.trim(),
        biography: editBio.trim(),
      }),
    });
    setSavingEdit(false);
    if (res.success) {
      setShowEditModal(false);
      setEditFeedback({
        type: "success",
        text: res.message || "Profile update saved or submitted for approval.",
      });
      await loadPerson();
    } else {
      setEditFeedback({
        type: "error",
        text: res.error?.message || "Could not update profile.",
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-[45vh] flex flex-col items-center justify-center text-xs text-[#5A5A5A]">
        <Loader2 className="w-6 h-6 animate-spin text-[#C18B58] mb-2" />
        <span>Loading family member profile...</span>
      </div>
    );
  }

  if (!person) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-xl p-8 border border-[#EAE3D6] text-center space-y-3 text-xs">
        <p className="font-serif text-lg font-bold text-[#2B2B2B]">Profile Unavailable</p>
        <p className="text-[#5A5A5A]">{error}</p>
        <Link href={`/${slug}/tree`} className="inline-block text-[#C18B58] font-semibold hover:underline">
          &larr; Back to Family Tree
        </Link>
      </div>
    );
  }

  const birthText = person.birth_date || (person.birth_year ? String(person.birth_year) : "Unknown");
  const deathText = person.is_living
    ? "Present (Living)"
    : person.death_date || (person.death_year ? String(person.death_year) : "Deceased");
  const rel = person.relationship_to_caller;
  const stories = Array.isArray(person.linked_stories) ? person.linked_stories : [];
  const memories = Array.isArray(person.tagged_memories) ? person.tagged_memories : [];
  const parents = Array.isArray(person.parents) ? person.parents : [];
  const children = Array.isArray(person.children) ? person.children : [];
  const partners = Array.isArray(person.partners) ? person.partners : [];
  const siblings = Array.isArray(person.siblings) ? person.siblings : [];

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-16">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center justify-between pb-4 border-b border-[#EAE3D6]">
        <Link
          href={`/${slug}/tree`}
          className="text-xs text-[#5A5A5A] hover:text-[#2B2B2B] flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          Back to Family Tree Canvas
        </Link>
        <div className="flex items-center space-x-4">
          <button
            type="button"
            onClick={openEditModal}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md border border-[#D5C9B8] bg-white hover:bg-[#F6F1E9] text-xs font-semibold text-[#2B2B2B]"
          >
            <Pencil className="w-3.5 h-3.5 text-[#C18B58]" />
            <span>Edit / Propose Details</span>
          </button>
          <Link
            href={`/${slug}/tree/kinship`}
            className="text-xs font-semibold text-[#C18B58] hover:underline"
          >
            Find My Relationship &rarr;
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
          <button type="button" onClick={() => setEditFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Person Header Card */}
      <div className="bg-white rounded-2xl p-8 border border-[#EAE3D6] shadow-[0_2px_8px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row items-center sm:items-start gap-6">
        {person.avatar_url ? (
          <img
            src={person.avatar_url}
            alt={person.full_name}
            className="w-24 h-24 rounded-full object-cover border border-[#EAE3D6] shadow-md shrink-0"
          />
        ) : (
          <div className="w-24 h-24 rounded-full bg-[#8B5E3C] text-white flex items-center justify-center font-serif font-bold text-4xl shadow-md shrink-0">
            {(person.first_name || "P").charAt(0)}
          </div>
        )}

        <div className="flex-1 text-center sm:text-left space-y-2">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h1 className="font-serif text-3xl font-bold text-[#2B2B2B]">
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
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#F6F1E9] border border-[#EAE3D6] font-medium text-[#C18B58]">
              {tr("Generation")} {person.generation_level}
            </span>
          </div>

          {person.amharic_name && (
            <p className="font-serif text-base text-[#C18B58] font-medium">
              {person.amharic_name}
            </p>
          )}
          {person.aliases && (
            <p className="text-xs text-[#7A7A7A]">
              Also known as: {person.aliases}
            </p>
          )}
          {person.cultural_titles && (
            <p className="font-serif text-sm text-[#7A7A7A] font-medium">
              {person.cultural_titles}
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs text-[#5A5A5A]">
            <span className="flex items-center">
              <Calendar className="w-3.5 h-3.5 mr-1 text-[#C18B58]" />
              {birthText} &ndash; {deathText}
            </span>
            {person.birth_place && (
              <span className="flex items-center">
                <MapPin className="w-3.5 h-3.5 mr-1 text-[#C18B58]" />
                Born in {person.birth_place}
              </span>
            )}
            {!person.is_living && person.death_place && (
              <span className="flex items-center">
                <MapPin className="w-3.5 h-3.5 mr-1 text-[#7A7A7A]" />
                Passed in {person.death_place}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Viewer-Specific Relationship Perspective Card */}
      <div className="bg-[#FAF5EE] rounded-2xl p-6 border border-[#EAE3D6] space-y-3 text-xs">
        <div className="flex items-center space-x-2 text-[10px] uppercase tracking-widest text-[#C18B58] font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>HOW {person.first_name.toUpperCase()} IS RELATED TO YOU</span>
        </div>

        {!person.caller_has_person_link ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[#5A5A5A]">
            <span>
              Link your KinKeep account to your own profile in the Family Tree to see your exact relationship to {person.full_name}.
            </span>
            <Link
              href={`/${slug}/tree/kinship`}
              className="font-semibold text-[#C18B58] hover:underline shrink-0"
            >
              Link Profile &amp; Calculate &rarr;
            </Link>
          </div>
        ) : rel?.relationship_code === "UNLINKED" ? (
          <div className="flex items-center space-x-2 text-[#5A5A5A]">
            <AlertCircle className="w-4 h-4 text-[#C18B58]" />
            <span>No confirmed relationship found in the recorded family tree.</span>
          </div>
        ) : rel ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-serif text-xl font-bold text-[#2B2B2B]">
                {rel.relationship_code === "SELF"
                  ? "This is your linked family profile"
                  : `Your ${(rel.detailed_title || rel.relationship_en).toLowerCase()}`}
              </p>
              {rel.relationship_am && (
                <span className="text-xs px-2 py-0.5 rounded bg-white border border-[#EAE3D6] text-[#C18B58] font-medium">
                  {rel.relationship_am}
                </span>
              )}
              {rel.side && rel.relationship_code !== "UNLINKED" && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-white border border-[#EAE3D6] text-[#5A5A5A] font-semibold">
                  {rel.side_label ||
                    (rel.side === "PATERNAL"
                      ? "Paternal Side"
                      : rel.side === "MATERNAL"
                      ? "Maternal Side"
                      : rel.side === "BOTH"
                      ? "Both Paternal & Maternal Sides"
                      : "Cannot be determined")}
                </span>
              )}
            </div>

            {Array.isArray(rel.ambiguity_notes) && rel.ambiguity_notes.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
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
                      className="px-2.5 py-1 rounded bg-white border border-[#D5C9B8] hover:border-[#C18B58] font-medium text-[#2B2B2B]"
                    >
                      {node.full_name}
                    </Link>
                    {idx < rel.path_nodes.length - 1 && (
                      <ArrowRight className="w-3.5 h-3.5 text-[#C18B58]" />
                    )}
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(rel.explanation_sentences) && rel.explanation_sentences.length > 0 && (
              <ul className="list-disc list-inside text-[#5A5A5A] space-y-0.5 pt-1">
                {rel.explanation_sentences.map((s: string, i: number) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#EAE3D6] space-x-8 text-xs font-medium">
        <button
          onClick={() => setActiveTab("bio")}
          className={`pb-3 transition-colors relative ${
            activeTab === "bio"
              ? "text-[#2B2B2B] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          Biography &amp; Stories ({stories.length})
        </button>
        <button
          onClick={() => setActiveTab("family")}
          className={`pb-3 transition-colors relative ${
            activeTab === "family"
              ? "text-[#2B2B2B] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          Family Relationships ({parents.length + partners.length + siblings.length + children.length})
        </button>
        <button
          onClick={() => setActiveTab("memories")}
          className={`pb-3 transition-colors relative ${
            activeTab === "memories"
              ? "text-[#2B2B2B] font-bold after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#C18B58]"
              : "text-[#7A7A7A] hover:text-[#2B2B2B]"
          }`}
        >
          Photos &amp; Memories ({memories.length})
        </button>
      </div>

      {/* 1. BIOGRAPHY & LINKED STORIES */}
      {activeTab === "bio" && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl p-6 sm:p-8 border border-[#EAE3D6] space-y-3">
            <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">
              Biography &amp; Background
            </h3>
            <p className="text-xs sm:text-sm text-[#5A5A5A] font-light leading-relaxed">
              {person.biography || "No biography has been written for this relative yet."}
            </p>
          </div>

          <div className="bg-white rounded-xl p-6 sm:p-8 border border-[#EAE3D6] space-y-4">
            <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">
              Linked Family Stories
            </h3>
            {stories.length === 0 ? (
              <p className="text-xs text-[#7A7A7A]">No published stories linked to {person.full_name} yet.</p>
            ) : (
              <div className="space-y-3">
                {stories.map((st: any) => (
                  <Link
                    key={st.id}
                    href={`/${slug}/stories/${st.id}`}
                    className="block p-4 rounded-xl bg-[#F6F1E9]/60 border border-[#EAE3D6] hover:border-[#C18B58] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-serif font-bold text-sm text-[#2B2B2B]">{st.title}</h4>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                        {st.story_type}
                      </span>
                    </div>
                    {st.summary && <p className="text-xs text-[#5A5A5A] font-light">{st.summary}</p>}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. FAMILY RELATIONSHIPS */}
      {activeTab === "family" && (
        <div className="bg-white rounded-xl p-6 sm:p-8 border border-[#EAE3D6] space-y-6">
          <h3 className="font-serif text-lg font-bold text-[#2B2B2B]">
            Recorded Genealogical Relationships
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Parents */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 border border-[#EAE3D6] space-y-2">
              <span className="text-[10px] uppercase font-bold text-[#7A7A7A]">Parents</span>
              {parents.length === 0 ? (
                <p className="text-[#7A7A7A]">No parents recorded yet.</p>
              ) : (
                parents.map((p: any) => (
                  <Link
                    key={p.id}
                    href={`/${slug}/tree/person/${p.id}`}
                    className="block p-2 rounded-lg bg-white border border-[#EAE3D6] hover:border-[#C18B58]"
                  >
                    <p className="font-serif font-bold text-xs text-[#2B2B2B]">{p.full_name}</p>
                    <p className="text-[10px] text-[#7A7A7A]">
                      {p.relationship_type_display || p.relationship_type} Parent
                    </p>
                  </Link>
                ))
              )}
            </div>

            {/* Spouses / Partners */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 border border-[#EAE3D6] space-y-2">
              <span className="text-[10px] uppercase font-bold text-[#7A7A7A]">Spouse / Partner</span>
              {partners.length === 0 ? (
                <p className="text-[#7A7A7A]">No spouse or partner recorded.</p>
              ) : (
                partners.map((pt: any) => (
                  <Link
                    key={pt.id}
                    href={`/${slug}/tree/person/${pt.id}`}
                    className="block p-2 rounded-lg bg-white border border-[#EAE3D6] hover:border-[#C18B58]"
                  >
                    <p className="font-serif font-bold text-xs text-[#2B2B2B]">{pt.full_name}</p>
                    <p className="text-[10px] text-[#7A7A7A]">
                      {pt.relationship_type_display || pt.relationship_type}
                      {pt.marriage_date ? ` (${pt.marriage_date})` : ""}
                    </p>
                  </Link>
                ))
              )}
            </div>

            {/* Siblings */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 border border-[#EAE3D6] space-y-2">
              <span className="text-[10px] uppercase font-bold text-[#7A7A7A]">Siblings</span>
              {siblings.length === 0 ? (
                <p className="text-[#7A7A7A]">No siblings recorded.</p>
              ) : (
                siblings.map((s: any) => (
                  <Link
                    key={s.id}
                    href={`/${slug}/tree/person/${s.id}`}
                    className="block p-2 rounded-lg bg-white border border-[#EAE3D6] hover:border-[#C18B58]"
                  >
                    <p className="font-serif font-bold text-xs text-[#2B2B2B]">{s.full_name}</p>
                    <p className="text-[10px] text-[#7A7A7A]">
                      {s.gender === "MALE" ? "Brother" : s.gender === "FEMALE" ? "Sister" : "Sibling"}
                    </p>
                  </Link>
                ))
              )}
            </div>

            {/* Children */}
            <div className="p-4 rounded-xl bg-[#F6F1E9]/40 border border-[#EAE3D6] space-y-2">
              <span className="text-[10px] uppercase font-bold text-[#7A7A7A]">Children</span>
              {children.length === 0 ? (
                <p className="text-[#7A7A7A]">No children recorded.</p>
              ) : (
                children.map((c: any) => (
                  <Link
                    key={c.id}
                    href={`/${slug}/tree/person/${c.id}`}
                    className="block p-2 rounded-lg bg-white border border-[#EAE3D6] hover:border-[#C18B58]"
                  >
                    <p className="font-serif font-bold text-xs text-[#2B2B2B]">{c.full_name}</p>
                    <p className="text-[10px] text-[#7A7A7A]">
                      {c.relationship_type_display || c.relationship_type} Child
                    </p>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. MEMORIES */}
      {activeTab === "memories" && (
        <div className="bg-white rounded-xl p-6 border border-[#EAE3D6]">
          {memories.length === 0 ? (
            <p className="text-center text-xs text-[#7A7A7A] py-6">
              No published memories tagged with {person.full_name} yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {memories.map((m: any) => (
                <Link
                  key={m.id}
                  href={`/${slug}/memories/${m.id}`}
                  className="bg-white rounded-xl overflow-hidden border border-[#EAE3D6] hover:border-[#C18B58] shadow-xs"
                >
                  <div className="aspect-[4/3] bg-[#EAE3D6] flex items-center justify-center text-[#7A7A7A]">
                    <ImageIcon className="w-8 h-8" />
                  </div>
                  <div className="p-4">
                    <h4 className="font-serif font-bold text-xs text-[#2B2B2B]">{m.title}</h4>
                    <div className="flex justify-between items-center text-[10px] text-[#7A7A7A] mt-2">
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

      {/* Edit / Propose Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-[#EAE3D6] shadow-2xl space-y-4 my-8">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-serif text-xl font-bold text-[#2B2B2B]">Edit Person Profile</h3>
                <p className="text-[11px] text-[#7A7A7A]">
                  Managers save directly; ordinary members submit an edit proposal for approval.
                </p>
              </div>
              <button type="button" onClick={() => setShowEditModal(false)} className="text-[#7A7A7A] hover:text-[#2B2B2B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">First Name *</label>
                  <input type="text" required value={editFirstName} onChange={(e) => setEditFirstName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Father&apos;s Name</label>
                  <input type="text" value={editFatherName} onChange={(e) => setEditFatherName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Grandfather&apos;s Name</label>
                  <input type="text" value={editGrandfatherName} onChange={(e) => setEditGrandfatherName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Amharic / Local Script Name</label>
                  <input type="text" value={editAmharicName} onChange={(e) => setEditAmharicName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Aliases / Alternate Spellings</label>
                  <input type="text" value={editAliases} onChange={(e) => setEditAliases(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Gender</label>
                  <select value={editGender} onChange={(e) => setEditGender(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white">
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                    <option value="UNKNOWN">Unknown</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Status</label>
                  <select value={editIsLiving ? "LIVING" : "DECEASED"} onChange={(e) => setEditIsLiving(e.target.value === "LIVING")} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8] bg-white">
                    <option value="LIVING">Living</option>
                    <option value="DECEASED">Deceased</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Birth Year</label>
                  <input type="number" value={editBirthYear} onChange={(e) => setEditBirthYear(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                </div>
                <div>
                  <label className="block font-medium text-[#2B2B2B] mb-1">Birthplace</label>
                  <input type="text" value={editBirthPlace} onChange={(e) => setEditBirthPlace(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                </div>
              </div>
              {!editIsLiving && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1">Death Year</label>
                    <input type="number" value={editDeathYear} onChange={(e) => setEditDeathYear(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                  </div>
                  <div>
                    <label className="block font-medium text-[#2B2B2B] mb-1">Place of Passing</label>
                    <input type="text" value={editDeathPlace} onChange={(e) => setEditDeathPlace(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
                  </div>
                </div>
              )}
              <div>
                <label className="block font-medium text-[#2B2B2B] mb-1">Cultural / Honorary Titles</label>
                <input type="text" value={editTitles} onChange={(e) => setEditTitles(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
              </div>
              <div>
                <label className="block font-medium text-[#2B2B2B] mb-1">Biography</label>
                <textarea rows={3} value={editBio} onChange={(e) => setEditBio(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[#D5C9B8]" />
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button type="button" onClick={() => setShowEditModal(false)} className="px-3.5 py-1.5 rounded border border-[#D5C9B8]">Cancel</button>
                <button type="submit" disabled={savingEdit} className="px-4 py-1.5 rounded bg-[#C18B58] text-white font-semibold hover:bg-[#b07d4b]">
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
