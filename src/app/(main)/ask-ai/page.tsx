"use client";

// AskAI is removed for now (owner decision, Dec 2026). Old links land
// on Home instead of a dead page. The AskAI components/services stay in
// the repo, unused by this route, so it can return later without a rebuild.
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function AskAIRemovedPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/home");
  }, [router]);
  return (
    <div className="grid min-h-[60dvh] place-items-center px-5 text-center">
      <div>
        <h1 className="text-xl font-black">AskAI is taking a break</h1>
        <p className="mt-2 text-sm opacity-70">
          This page is offline for now.
        </p>
        <Link href="/home" className="mt-5 inline-block font-bold text-[#0f8fe8]">
          Go to Home
        </Link>
      </div>
    </div>
  );
}
