"use client";

import { useParams } from "next/navigation";
import { EditorShell } from "@/components/editor/EditorShell";

export default function EditorPage() {
  const params = useParams<{ id: string }>();
  return <EditorShell id={params.id} />;
}
