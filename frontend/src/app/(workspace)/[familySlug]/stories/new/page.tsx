"use client";

import { useParams } from "next/navigation";
import { StoryEditorForm } from "@/components/heritage/StoryEditorForm";

export default function CreateStoryPage() {
  const params = useParams();
  const slug = (params?.familySlug as string) || "";
  return <StoryEditorForm slug={slug} mode="create" />;
}
