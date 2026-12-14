import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody, RequestPayloadTooLargeError } from "@/lib/http/read-json-body";
import { createClient } from "@/lib/supabase/server";

const projectSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2_000).default(""),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let body: unknown;
  try {
    body = await readJsonBody(request, 8 * 1024);
  } catch (error) {
    if (error instanceof RequestPayloadTooLargeError) {
      return NextResponse.json({ error: "Request body exceeds 8 KB." }, { status: 413 });
    }
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Project name must be 1–160 characters and description no more than 2,000." }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .eq("workspace_id", parsed.data.workspaceId)
    .in("role", ["owner", "admin", "editor"])
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return NextResponse.json({ error: "Workspace access could not be verified." }, { status: 503 });
  }
  if (!membership) {
    return NextResponse.json({ error: "An editor role is required to create projects." }, { status: 403 });
  }

  const { data: project, error } = await supabase.from("projects").insert({
    workspace_id: membership.workspace_id,
    name: parsed.data.name,
    description: parsed.data.description,
    created_by: user.id,
  }).select("id,name,updated_at").single();

  if (error) {
    return NextResponse.json({ error: "Project could not be created." }, { status: 503 });
  }

  return NextResponse.json({ project }, { status: 201 });
}
