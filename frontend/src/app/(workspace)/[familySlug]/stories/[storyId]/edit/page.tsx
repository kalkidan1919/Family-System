"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { apiRequest } from "@/services/api";
import { useLanguage } from "@/contexts/LanguageContext";
import { InitialStoryData, StoryEditorForm } from "@/components/heritage/StoryEditorForm";

export default function EditStoryPage() {
  const params = useParams();
  const { tr } = useLanguage();
  const slug = (params?.familySlug as string) || "";
  const storyId = (params?.storyId as string) || "";

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [story, setStory] = useState<InitialStoryData | null>(null);

  useEffect(() => {
    if (!slug || !storyId) {
      setLoading(false);
      return;
    }
    let active = true;
    apiRequest<InitialStoryData>(`/api/v1/families/by-slug/${slug}/stories/${storyId}/`).then(
      (res) => {
        if (!active) return;
        if (res.success && res.data) {
          setStory(res.data);
        } else {
          setErrorMsg(res.error?.message || tr("Story not found."));
        }
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, [slug, storyId]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 flex items-center justify-center text-xs text-[#7A7A7A] dark:text-[#A1A1AA] gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#C18B58]" />
        <span>{tr("Loading story...")}</span>
      </div>
    );
  }

  if (errorMsg || !story) {
    return (
      <div className="max-w-3xl mx-auto py-12 space-y-4">
        <Link
          href={`/${slug}/stories`}
          className="text-xs text-[#5A5A5A] dark:text-[#A1A1AA] hover:text-[#2B2B2B] inline-flex items-center"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {tr("Back to Family Stories")}
        </Link>
        <div className="bg-white dark:bg-[#1D1814] rounded-2xl p-10 border border-[#EAE3D6] dark:border-[#342B22] text-center space-y-2">
          <AlertCircle className="w-6 h-6 text-[#C18B58] mx-auto" />
          <p className="text-sm font-semibold text-[#2B2B2B] dark:text-[#F4EDE2]">
            {errorMsg || tr("Story not found.")}
          </p>
        </div>
      </div>
    );
  }

  return <StoryEditorForm slug={slug} mode="edit" initialStory={story} />;
}
