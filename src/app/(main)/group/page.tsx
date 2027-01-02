"use client";

/**
 * Legacy community route. Numeric ids are in-game club ids; old Firestore
 * group ids are not game clubs, so they land on the clubs list honestly
 * instead of a migrated fake page.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoadingScreen } from "@/components/shared/loading-screen";
import { clubPath } from "@/lib/routes";

export default function GroupRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("groupId")?.trim() || "";
    router.replace(/^\d+$/.test(id) ? clubPath(id) : "/clubs");
  }, [router]);
  return <LoadingScreen label="Opening clubs…" />;
}
