"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import type { HousePlan } from "@/types/house";
import { api } from "@/lib/database/client";
import { getLocal } from "@/lib/database/local";
import { parsePlan } from "@/lib/validation/schema";
import { sampleHousePlan } from "@/components/presentation/sampleHousePlan";

const PresentationMode = dynamic(() => import("@/components/presentation/PresentationMode"), { ssr: false });

export default function PresentationPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [plan, setPlan] = useState<HousePlan | null>(id === "sample" ? sampleHousePlan : null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (id === "sample") return;
    let alive = true;
    (async () => {
      try {
        const [server, local] = await Promise.all([api.load(id).catch(() => null), getLocal(id)]);
        let p = server?.plan ?? null;
        if (local && !local.synced) {
          const c = parsePlan(local.plan);
          if (c.ok) p = c.plan;
        }
        if (!alive) return;
        if (!p) setError("Project not found.");
        else setPlan(p);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Failed to load project");
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  if (error)
    return (
      <div className="grid h-screen place-items-center text-center">
        <div>
          <div className="text-lg font-semibold text-white">{error}</div>
          <Link href="/" className="mt-4 inline-block rounded bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950">Back to projects</Link>
        </div>
      </div>
    );
  if (!plan) return <div className="grid h-screen place-items-center bg-[#040812] text-sm text-cyan-300/70">Loading presentation…</div>;
  return <PresentationMode housePlan={plan} onExit={() => router.push(id === "sample" ? "/" : `/editor/${id}`)} />;
}
