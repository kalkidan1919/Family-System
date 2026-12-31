"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import {
  ArrowLeft,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Save,
  Loader2,
  AlertCircle,
  Calendar,
} from "lucide-react";
import { apiRequest } from "@/services/api";
import { gregorianToEthiopian } from "@/lib/ethiopianCalendar";
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbumOption {
  id: string;
  title: string;
}

interface PersonOption {
  id: string;
  label: string;
}

export default function EditMemoryMetadataPage() {
  const router = useRouter();
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const memoryId = (params?.memoryId as string) || "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [dateGregorian, setDateGregorian] = useState("");
  const [isApproximateDate, setIsApproximateDate] = useState(false);
  const [location, setLocation] = useState("");
  const [selectedAlbumId, setSelectedAlbumId] = useState("");
  const [selectedEventId, setSelectedEventId] = useState("");
  const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>([]);
  const [description, setDescription] = useState("");

  const [albums, setAlbums] = useState<AlbumOption[]>([]);
  const [events, setEvents] = useState<AlbumOption[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showTrashConfirm, setShowTrashConfirm] = useState(false);
  const [isTrashing, setIsTrashing] = useState(false);

  useEffect(() => {
    if (!slug || !memoryId) return;
    async function loadData() {
      setLoading(true);
      setError(null);

      const [memRes, albRes, perRes, evRes] = await Promise.all([
        apiRequest(`/api/v1/families/by-slug/${slug}/memories/${memoryId}/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/albums/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/persons/`),
        apiRequest(`/api/v1/families/by-slug/${slug}/events/`),
      ]);

      if (!memRes.success || !memRes.data) {
        setError(tr(memRes.error?.message || "Unable to load memory for editing."));
        setLoading(false);
        return;
      }

      const m = memRes.data;
      setTitle(m.title || "");
      setDateGregorian(m.taken_at || "");
      setIsApproximateDate(Boolean(m.taken_at_is_approximate));
      setLocation(m.location_name || "");
      setDescription(m.description || "");
      setSelectedAlbumId(Array.isArray(m.albums) && m.albums[0] ? m.albums[0].id : "");
      setSelectedEventId(m.event_id || "");
      setSelectedPersonIds(
        Array.isArray(m.linked_persons) ? m.linked_persons.map((p: any) => p.id) : []
      );

      if (albRes.success && Array.isArray(albRes.data)) {
        setAlbums(albRes.data.map((a: any) => ({ id: a.id, title: a.title })));
      }
      if (evRes.success && Array.isArray(evRes.data)) {
        setEvents(evRes.data.map((ev: any) => ({ id: ev.id, title: ev.title })));
      }
      if (perRes.success && Array.isArray(perRes.data)) {
        setPeople(
          perRes.data.map((p: any) => ({
            id: p.id,
            label: `${p.first_name || ""} ${p.father_name || ""}`.trim() || "Relative",
          }))
        );
      }

      setLoading(false);
    }
    loadData();
  }, [slug, memoryId]);

  const ethiopianDate = dateGregorian ? gregorianToEthiopian(dateGregorian) : null;

  const togglePerson = (personId: string) => {
    setSelectedPersonIds((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError(tr("Title is required."));
      return;
    }

    setIsSaving(true);
    setError(null);

    const payload: Record<string, any> = {
      title: title.trim(),
      description: description.trim(),
      location_name: location.trim(),
      taken_at: dateGregorian || null,
      taken_at_is_approximate: isApproximateDate,
      album_id: selectedAlbumId || null,
      event: selectedEventId || null,
      linked_person_ids: selectedPersonIds,
    };

    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/${memoryId}/`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });

    setIsSaving(false);
    if (!res.success) {
      setError(tr(res.error?.message || "Failed to save memory changes."));
      return;
    }

    setSaveSuccess(true);
    setTimeout(() => {
      router.push(`/${slug}/memories/${memoryId}`);
    }, 600);
  };

  const handleTrash = async () => {
    setIsTrashing(true);
    const res = await apiRequest(`/api/v1/families/by-slug/${slug}/memories/${memoryId}/`, {
      method: "DELETE",
    });
    setIsTrashing(false);
    if (!res.success) {
      setShowTrashConfirm(false);
      setError(tr(res.error?.message || "Failed to move memory to trash."));
      return;
    }
    router.push(`/${slug}/memories/trash`);
  };

  if (loading) {
    return (
      <div className="flex min-h-[380px] flex-col items-center justify-center rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-12 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-ink" />
        <p className="mt-3 text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Loading memory metadata...")}</p>
      </div>
    );
  }

  return (
    <div className="bg-[#F6F1E9] dark:bg-[#0B0B0D] text-[#2B2B2B] dark:text-[#FAFAFA] rounded-2xl">
      {/* Top Header */}
      <div className="rounded-2xl border shadow-sm border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-5 py-4 sm:px-7">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-3">
            <Link aria-label={tr("Go back")}
              href={`/${slug}/memories/${memoryId}`}
              className="rounded-lg p-1.5 text-[#736B5E] dark:text-[#A1A1AA] transition hover:bg-[#F6F1E9] dark:hover:bg-[#1C1C22] hover:text-[#2B2B2B]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="font-serif text-xl font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
                {tr("Edit Memory Details")}
              </h1>
              <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">
                {tr("Update dates, locations, tagged relatives, or album assignment")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowTrashConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-3.5 py-1.5 text-xs font-semibold text-[#9A3B3B] hover:bg-[#F9E2E2]"
          >
            <Trash2 className="h-4 w-4" />
            <span>{tr("Move to Trash")}</span>
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-4xl py-8">
        {error && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#9A3B3B]/30 bg-[#FDF2F2] px-4 py-3 text-xs text-[#9A3B3B]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {saveSuccess ? (
          <div className="rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EAF3EC] text-[#3F6B4C] dark:text-[#7BC894]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-3 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Changes Saved!")}
            </h2>
            <p className="text-xs text-[#736B5E] dark:text-[#A1A1AA]">{tr("Redirecting to memory view...")}</p>
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="space-y-6 rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-sm md:p-8"
          >
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Memory Title")} *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Date Taken (Gregorian)")}
                </label>
                <input
                  type="date"
                  value={dateGregorian}
                  onChange={(e) => setDateGregorian(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                />
                <label className="mt-2 inline-flex items-center gap-2 text-[12px] text-[#736B5E] dark:text-[#A1A1AA]">
                  <input
                    type="checkbox"
                    checked={isApproximateDate}
                    onChange={(e) => setIsApproximateDate(e.target.checked)}
                    className="rounded border-[#EAE3D6] dark:border-[#242429] text-brand-ink"
                  />
                  <span>{tr("Approximate historical date")}</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Ethiopian Calendar Equivalent")}
                </label>
                <div className="mt-1.5 flex min-h-[40px] items-center gap-2 rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF5EE] dark:bg-[#241E17] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA]">
                  <Calendar className="h-4 w-4 text-brand-ink shrink-0" />
                  {ethiopianDate ? (
                    <span>
                      <strong>{ethiopianDate.formattedAmharic}</strong>{" "}
                      <span className="text-[#736B5E] dark:text-[#A1A1AA]">({ethiopianDate.formattedEnglish})</span>
                    </span>
                  ) : (
                    <span className="text-faint">{tr("Select a Gregorian date")}</span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Location / Landmark")}
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={tr("Enter location...")}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Assigned Album")}
                </label>
                <select
                  value={selectedAlbumId}
                  onChange={(e) => setSelectedAlbumId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                >
                  <option value="">{tr("No Album (Vault Only)")}</option>
                  {albums.map((alb) => (
                    <option key={alb.id} value={alb.id}>
                      {alb.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Linked Family Event")}
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] px-3.5 py-2.5 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                >
                  <option value="">{tr("No Event Linked")}</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>

              {people.length > 0 && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                    {tr("Tagged Relatives")} ({selectedPersonIds.length})
                  </label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {people.map((person) => {
                      const active = selectedPersonIds.includes(person.id);
                      return (
                        <button
                          key={person.id}
                          type="button"
                          onClick={() => togglePerson(person.id)}
                          className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                            active
                              ? "bg-brand text-white"
                              : "border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] text-[#2B2B2B] dark:text-[#FAFAFA] hover:border-[#C18B58]"
                          }`}
                        >
                          {active && "✓ "}
                          {person.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#2B2B2B] dark:text-[#FAFAFA]">
                  {tr("Story & Historical Notes")}
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tr("Describe this memory...")}
                  className="mt-1.5 w-full rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-[#FAF8F5] dark:bg-[#1A1A1F] p-3 text-xs text-[#2B2B2B] dark:text-[#FAFAFA] focus:border-[#C18B58] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#EAE3D6] dark:border-[#242429] pt-5">
              <Link
                href={`/${slug}/memories/${memoryId}`}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] px-4 py-2 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                {tr("Cancel")}
              </Link>

              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{isSaving ? tr("Saving...") : tr("Save Changes")}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Trash Confirmation Modal */}
      {showTrashConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#EAE3D6] dark:border-[#242429] bg-white dark:bg-[#141417] p-6 shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FDF2F2] text-[#9A3B3B]">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-serif text-lg font-bold text-[#2B2B2B] dark:text-[#FAFAFA]">
              {tr("Move Memory to Trash?")}
            </h3>
            <p className="mt-1 text-xs text-[#736B5E] dark:text-[#A1A1AA]">
              {tr("This memory will be removed from the Memory Vault and kept in Archive Trash for 30 days.")}
            </p>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowTrashConfirm(false)}
                className="rounded-xl border border-[#EAE3D6] dark:border-[#242429] px-4 py-2 text-xs font-semibold text-[#736B5E] dark:text-[#A1A1AA] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1C22]"
              >
                {tr("Keep Memory")}
              </button>
              <button
                type="button"
                disabled={isTrashing}
                onClick={handleTrash}
                className="rounded-xl bg-[#9A3B3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#802E2E] disabled:opacity-50"
              >
                {isTrashing ? tr("Moving...") : tr("Confirm Move to Trash")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
