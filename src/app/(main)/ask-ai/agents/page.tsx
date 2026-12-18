"use client";

// AskAI Agents is removed for now, together with AskAI. Old links go Home.
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function AskAIAgentsRemovedPage() {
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
