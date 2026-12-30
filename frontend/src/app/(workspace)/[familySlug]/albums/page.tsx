"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function FamilyAlbumsMergedRedirectPage() {
  const params = useParams();
  const router = useRouter();
  const slug = (params?.familySlug as string) || "";

  useEffect(() => {
    if (slug) {
      router.replace(`/${slug}/memories?tab=albums`);
    }
  }, [slug, router]);

  return (
    <div className="flex min-h-[320px] items-center justify-center rounded-2xl bg-[#F6F1E9] dark:bg-[#14110E]">
      <Loader2 className="h-7 w-7 animate-spin text-[#C18B58]" />
    </div>
  );
}
