import { NextResponse } from "next/server";
import { projectUpdateSchema } from "@/lib/validation/schema";
import { UUID_RE, deleteProject, getProject, updateProject } from "@/lib/database/projects";
import type { HousePlan } from "@/types/house";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const row = await getProject(id);
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ id: row.id, updatedAt: row.updatedAt, plan: { ...row.data, id: row.id } });
  } catch (e) {
    console.error("[homecraft] load project failed", e);
    return NextResponse.json({ error: "Could not load project" }, { status: 500 });
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const raw = await req.text();
    if (raw.length > 8_000_000) return NextResponse.json({ error: "Project too large" }, { status: 413 });
    const parsed = projectUpdateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return NextResponse.json({ error: `Invalid project: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` }, { status: 400 });
    const row = await updateProject(id, parsed.data.plan as unknown as HousePlan, parsed.data.createVersion ? { label: parsed.data.label ?? "Manual save" } : undefined);
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, updatedAt: row.updatedAt });
  } catch (e) {
    console.error("[homecraft] save project failed", e);
    return NextResponse.json({ error: "Could not save project" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const ok = await deleteProject(id);
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    console.error("[homecraft] delete project failed", e);
    return NextResponse.json({ error: "Could not delete project" }, { status: 500 });
  }
}
