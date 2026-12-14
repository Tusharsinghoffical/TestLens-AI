import { NextResponse } from "next/server";
import { z } from "zod";
import { generateWithFallback } from "@/lib/ai/gateway";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({
  prompt: z.string().trim().min(8).max(8_000),
  complexity: z.enum(["fast", "complex"]).default("fast"),
});

async function readJsonBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("invalid_json");

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > 64 * 1024) {
      await reader.cancel();
      throw new Error("request_too_large");
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(body));
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    if (error instanceof Error && error.message === "request_too_large") {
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
    .in("role", ["owner", "admin", "editor"])
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return NextResponse.json({ error: "Workspace access could not be verified." }, { status: 503 });
  }
  if (!membership) {
    return NextResponse.json({ error: "An editor role is required to generate test plans." }, { status: 403 });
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
