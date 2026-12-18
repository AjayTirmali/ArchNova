import type { HousePlan } from "@/types/house";

export interface ProjectSummary {
  id: string;
  name: string;
  thumbnail: string | null;
  floorCount: number;
  totalArea: number;
  plotWidth: number;
  plotLength: number;
  unit: "ft" | "m";
  createdAt: string;
  updatedAt: string;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) msg = j.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  list: () => call<{ projects: ProjectSummary[] }>("/api/projects").then((r) => r.projects),
  create: (plan: HousePlan) => call<{ id: string }>("/api/projects", { method: "POST", body: JSON.stringify({ plan }) }),
  load: (id: string) => call<{ id: string; updatedAt: string; plan: HousePlan }>(`/api/projects/${id}`),
  save: (id: string, plan: HousePlan, opts?: { createVersion?: boolean; label?: string }) =>
    call<{ ok: true; updatedAt: string }>(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify({ plan, ...opts }) }),
  remove: (id: string) => call<{ ok: true }>(`/api/projects/${id}`, { method: "DELETE" }),
  duplicate: (id: string) => call<{ id: string }>(`/api/projects/${id}/duplicate`, { method: "POST" }),
  versions: (id: string) => call<{ versions: { id: string; label: string; createdAt: string }[] }>(`/api/projects/${id}/versions`).then((r) => r.versions),
  restore: (id: string, versionId: string) =>
    call<{ ok: true; plan: HousePlan }>(`/api/projects/${id}/versions`, { method: "POST", body: JSON.stringify({ action: "restore", versionId }) }),
};
