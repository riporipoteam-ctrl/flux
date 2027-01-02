"use client";

/** Legacy community detail route — redirects to Clubs (see /group). */
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { LoadingScreen } from "@/components/shared/loading-screen";
import { clubPath } from "@/lib/routes";

export default function GroupRedirectClient({
  groupIdOverride,
}: {
  groupIdOverride?: string;
} = {}) {
  const params = useParams();
  const router = useRouter();
  const id = groupIdOverride || String(params.groupId || "");
  useEffect(() => {
    router.replace(/^\d+$/.test(id) ? clubPath(id) : "/clubs");
  }, [router, id]);
  return <LoadingScreen label="Opening clubs…" />;
}
