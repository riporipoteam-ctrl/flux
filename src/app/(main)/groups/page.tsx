"use client";

/** Communities became Clubs (the in-game clubs). Old route redirects. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoadingScreen } from "@/components/shared/loading-screen";

export default function GroupsRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/clubs");
  }, [router]);
  return <LoadingScreen label="Opening clubs…" />;
}
