import { NextResponse } from "next/server";
import { UUID_RE, duplicateProject } from "@/lib/database/projects";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const row = await duplicateProject(id);
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ id: row.id }, { status: 201 });
  } catch (e) {
    console.error("[homecraft] duplicate project failed", e);
    return NextResponse.json({ error: "Could not duplicate project" }, { status: 500 });
  }
}
