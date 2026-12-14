import { NextResponse } from "next/server";
import { z } from "zod";
import { generateWithFallback } from "@/lib/ai/gateway";
import { readJsonBody, RequestPayloadTooLargeError } from "@/lib/http/read-json-body";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({
  workspaceId: z.string().uuid(),
  prompt: z.string().trim().min(8).max(8_000),
  complexity: z.enum(["fast", "complex"]).default("fast"),
  projectId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, 64 * 1024);
  } catch (error) {
    if (error instanceof RequestPayloadTooLargeError) {
      return NextResponse.json({ error: "Request body exceeds 64 KB." }, { status: 413 });
    }
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsedInput = requestSchema.safeParse(body);
  if (!parsedInput.success) {
    return NextResponse.json({ error: "Enter a prompt between 8 and 8,000 characters." }, { status: 400 });
  }
  const input = parsedInput.data;

  const { data: allowed, error: limitError } = await supabase.rpc("consume_api_rate_limit");

  if (limitError) {
    return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
  }

  if (!allowed) {
    return NextResponse.json({ error: "Rate limit exceeded. Try again shortly." }, { status: 429 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("user_id", user.id)
    .eq("workspace_id", input.workspaceId)
    .in("role", ["owner", "admin", "editor"])
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return NextResponse.json({ error: "Workspace access could not be verified." }, { status: 503 });
  }
  if (!membership) {
    return NextResponse.json({ error: "An editor role is required to generate test plans." }, { status: 403 });
  }

  if (input.projectId) {
    const { data: project, error: projectError } = await supabase
      .from("projects")
      .select("id")
      .eq("id", input.projectId)
      .eq("workspace_id", input.workspaceId)
      .maybeSingle();

    if (projectError) {
      return NextResponse.json({ error: "Project access could not be verified." }, { status: 503 });
    }
    if (!project) {
      return NextResponse.json({ error: "Project was not found in this workspace." }, { status: 404 });
    }
  }

  const startedAt = Date.now();
  let result: Awaited<ReturnType<typeof generateWithFallback>>;
  try {
    result = await generateWithFallback(input.prompt, input.complexity);
  } catch {
    await supabase.from("ai_interactions").insert({
      user_id: user.id,
      workspace_id: membership.workspace_id,
      request_text: input.prompt,
      response_text: null,
      provider: "unavailable",
      model: null,
      status: "failed",
      latency_ms: Date.now() - startedAt,
    });

    return NextResponse.json(
      { error: "AI providers are unavailable. Please try again later." },
      { status: 502 },
    );
  }

  const { data: planId, error: saveError } = await supabase.rpc("save_generated_test_plan", {
    p_workspace_id: membership.workspace_id,
    p_project_id: input.projectId ?? null,
    p_title: input.prompt.split("\n")[0].slice(0, 200) || "Generated test plan",
    p_prompt: input.prompt,
    p_generated_content: result.text,
    p_provider: result.provider,
    p_model: result.model,
    p_latency_ms: Date.now() - startedAt,
  });

  if (saveError) {
    await supabase.from("ai_interactions").insert({
      user_id: user.id,
      workspace_id: membership.workspace_id,
      request_text: input.prompt,
      response_text: null,
      provider: result.provider,
      model: result.model,
      status: "failed",
      latency_ms: Date.now() - startedAt,
    });
    return NextResponse.json({ error: "The test plan could not be saved." }, { status: 503 });
  }

  return NextResponse.json({
    result: result.text,
    provider: result.provider,
    model: result.model,
    latencyMs: Date.now() - startedAt,
    planId,
  });
}
