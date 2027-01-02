"use client";

import { useEffect, useState } from "react";
import ClubDetailPage from "../clubs/[clubId]/page-client";
import { LoadingScreen } from "@/components/shared/loading-screen";

/** Static-export-safe club route: /club?clubId=<in-game club id>. */
export default function StaticClubPage() {
  const [clubId, setClubId] = useState<string | null>(null);

  useEffect(() => {
    setClubId(new URLSearchParams(window.location.search).get("clubId")?.trim() || "");
  }, []);

  if (clubId === null) return <LoadingScreen label="Opening club…" />;
  return <ClubDetailPage clubIdOverride={clubId} />;
}
