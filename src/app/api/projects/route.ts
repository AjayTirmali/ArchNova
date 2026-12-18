import { NextResponse } from "next/server";
import { projectCreateSchema } from "@/lib/validation/schema";
import { createProject, listProjects } from "@/lib/database/projects";
import type { HousePlan } from "@/types/house";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ projects: await listProjects() });
  } catch (e) {
    console.error("[homecraft] list projects failed", e);
    return NextResponse.json({ error: "Could not load projects" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > 8_000_000) return NextResponse.json({ error: "Project too large" }, { status: 413 });
    const parsed = projectCreateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return NextResponse.json({ error: `Invalid project: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` }, { status: 400 });
    const row = await createProject(parsed.data.plan as unknown as HousePlan);
    return NextResponse.json({ id: row.id }, { status: 201 });
  } catch (e) {
    console.error("[homecraft] create project failed", e);
    return NextResponse.json({ error: "Could not create project" }, { status: 500 });
  }
}
