import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Dashboard } from "@/components/dashboard";

export const instant = false;

export default async function Home({ searchParams }: { searchParams: Promise<{ workspaceId?: string }> }) {
  await connection();
  const { workspaceId: requestedWorkspaceId } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: memberships } = await supabase
    .from("workspace_members")
    .select("workspace_id,role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(100);

  const workspaceIds = (memberships ?? []).map((membership) => membership.workspace_id);
  if (workspaceIds.length === 0) {
    return <Dashboard email={user.email ?? ""} workspaceId="" workspaceName="My workspace" workspaces={[]} canEdit={false} projects={[]} recentPlans={[]} activity={[]} metrics={{ projects: 0, plans: 0, generations: 0, members: 0 }} />;
  }

  const workspaceId = requestedWorkspaceId && workspaceIds.includes(requestedWorkspaceId)
    ? requestedWorkspaceId
    : workspaceIds[0];
  const [workspacesResult, projectsResult, projectCount, plansResult, generationCount, memberCount, activityResult] = await Promise.all([
    supabase.from("workspaces").select("id,name").in("id", workspaceIds),
    supabase.from("projects").select("id,name,updated_at,test_plans(count)").eq("workspace_id", workspaceId).order("updated_at", { ascending: false }).limit(8),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    supabase.from("test_plans").select("id,title,status,created_at", { count: "exact" }).eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(8),
    supabase.from("ai_interactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("user_id", user.id),
    supabase.from("workspace_members").select("user_id", { count: "exact", head: true }).eq("workspace_id", workspaceId),
    supabase.from("ai_interactions").select("id,provider,status,created_at").eq("workspace_id", workspaceId).eq("user_id", user.id).order("created_at", { ascending: false }).limit(4),
  ]);

  const projects = (projectsResult.data ?? []).map((project) => ({
    id: project.id,
    name: project.name,
    updatedAt: project.updated_at,
    testPlans: project.test_plans?.[0]?.count ?? 0,
  }));
  const activity = (activityResult.data ?? []).map((item) => ({
    id: item.id,
    provider: item.provider,
    status: item.status,
    createdAt: item.created_at,
  }));
  const recentPlans = (plansResult.data ?? []).map((plan) => ({
    id: plan.id,
    title: plan.title,
    status: plan.status,
    createdAt: plan.created_at,
  }));

  return (
    <Dashboard
      key={workspaceId}
      email={user.email ?? ""}
      workspaceId={workspaceId}
      workspaceName={workspacesResult.data?.find((workspace) => workspace.id === workspaceId)?.name ?? "My workspace"}
      workspaces={workspacesResult.data ?? []}
      canEdit={memberships?.some((membership) => membership.workspace_id === workspaceId && membership.role !== "viewer") ?? false}
      projects={projects}
      recentPlans={recentPlans}
      activity={activity}
      metrics={{
        projects: projectCount.count ?? 0,
        plans: plansResult.count ?? 0,
        generations: generationCount.count ?? 0,
        members: memberCount.count ?? 0,
      }}
    />
  );
}
