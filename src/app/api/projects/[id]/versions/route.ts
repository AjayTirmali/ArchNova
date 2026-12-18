import { NextResponse } from "next/server";
import { z } from "zod";
import { UUID_RE, getProject, getVersion, listVersions, updateProject } from "@/lib/database/projects";
import { parsePlan } from "@/lib/validation/schema";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    return NextResponse.json({ versions: await listVersions(id) });
  } catch (e) {
    console.error("[homecraft] list versions failed", e);
    return NextResponse.json({ error: "Could not load versions" }, { status: 500 });
  }
}

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("restore"), versionId: z.string().regex(UUID_RE) }),
  z.object({ action: z.literal("snapshot"), label: z.string().max(80).optional() }),
]);

/** snapshot: stores the current saved project as a named version. restore: replaces project data with a previous version. */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const parsed = body.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const project = await getProject(id);
    if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (parsed.data.action === "snapshot") {
      await updateProject(id, project.data, { label: (parsed.data.label ?? "Snapshot").replace(/[<>]/g, "") });
      return NextResponse.json({ ok: true });
    }
    const v = await getVersion(parsed.data.versionId);
    if (!v || v.projectId !== id) return NextResponse.json({ error: "Version not found" }, { status: 404 });
    // keep a safety copy of the state we are about to replace
    await updateProject(id, project.data, { label: "Before restore" });
    const checked = parsePlan(v.data);
    if (!checked.ok) return NextResponse.json({ error: `Version is invalid: ${checked.error}` }, { status: 422 });
    await updateProject(id, checked.plan);
    return NextResponse.json({ ok: true, plan: { ...checked.plan, id } });
  } catch (e) {
    console.error("[homecraft] versions failed", e);
    return NextResponse.json({ error: "Version operation failed" }, { status: 500 });
  }
}
