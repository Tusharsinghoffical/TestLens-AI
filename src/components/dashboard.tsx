"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Project = { id: string; name: string; updatedAt: string; testPlans: number };
type TestPlan = { id: string; title: string; status: string; createdAt: string };
type Activity = { id: string; provider: string; status: string; createdAt: string };
type Workspace = { id: string; name: string };
type DashboardProps = {
  email: string;
  workspaceId: string;
  workspaceName: string;
  workspaces: Workspace[];
  canEdit: boolean;
  projects: Project[];
  recentPlans: TestPlan[];
  activity: Activity[];
  metrics: { projects: number; plans: number; generations: number; members: number };
};
type NavItem = { label: string; icon: string };

const navigation: NavItem[] = [
  { label: "Overview", icon: "◫" },
  { label: "Test plans", icon: "▤" },
  { label: "AI studio", icon: "✳" },
  { label: "Activity", icon: "◷" },
];

export function Dashboard({ email, workspaceId, workspaceName, workspaces, canEdit, projects, recentPlans, activity, metrics }: DashboardProps) {
  const router = useRouter();
  const [active, setActive] = useState("Overview");
  const [showStudio, setShowStudio] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [complexity, setComplexity] = useState<"fast" | "complex">("fast");
  const [selectedProject, setSelectedProject] = useState("");
  const [result, setResult] = useState("");
  const [provider, setProvider] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectError, setProjectError] = useState("");
  const [projectPending, setProjectPending] = useState(false);

  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult("");
    setError("");

    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, prompt, complexity, projectId: selectedProject || undefined }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Unable to generate a test plan.");
      setResult(payload.result);
      setProvider(`${payload.provider} · ${payload.model}`);
      router.refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to generate a test plan.");
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  async function createProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProjectPending(true);
    setProjectError("");

    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, name: projectName, description: projectDescription }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Unable to create project.");
      setProjectName("");
      setProjectDescription("");
      setShowProjectForm(false);
      router.refresh();
    } catch (requestError) {
      setProjectError(requestError instanceof Error ? requestError.message : "Unable to create project.");
    } finally {
      setProjectPending(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand sidebar-brand" href="/">
          <span className="brand-mark">T</span> testlens<span className="brand-ai">.ai</span>
        </Link>
        <div className="workspace-switcher">
          <span className="workspace-avatar">{workspaceName.slice(0, 1).toUpperCase()}</span>
          <label className="workspace-name" htmlFor="workspace-picker">{workspaceName}<small>Workspace</small></label>
          <select id="workspace-picker" className="workspace-picker" aria-label="Select workspace" value={workspaceId} onChange={(event) => router.push(`/?workspaceId=${encodeURIComponent(event.target.value)}`)}>
            {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
          </select>
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Workspace navigation">
          {navigation.filter((item) => canEdit || item.label !== "AI studio").map((item) => (
            <button key={item.label} className={`nav-item ${active === item.label ? "selected" : ""}`} onClick={() => { setActive(item.label); if (item.label === "AI studio") setShowStudio(true); }}>
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.label}
              {item.label === "Activity" && <span className="nav-count">{metrics.generations}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="usage-card">
            <div className="usage-heading"><span>Saved AI plans</span><span>{metrics.plans}</span></div>
            <div className="usage-bar"><span style={{ width: `${Math.min(metrics.plans * 10, 100)}%` }} /></div>
            <p>Generated in this workspace</p>
            {canEdit && <button onClick={() => setShowStudio(true)}>Explore plans <span>↗</span></button>}
          </div>
          <button className="profile-button" onClick={signOut}>
            <span className="profile-avatar">{email.slice(0, 1).toUpperCase() || "U"}</span>
            <span className="profile-details">{email}<small>Signed in</small></span>
            <span className="switch-chevron">···</span>
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-divider">/</span><strong>{active}</strong></div>
          <div className="topbar-actions"><span className="live-indicator"><span className="status-dot" /> Workspace active</span><button className="icon-button" aria-label="View activity" onClick={() => setActive("Activity")}>♧</button><span className="top-avatar">{email.slice(0, 1).toUpperCase() || "U"}</span></div>
        </header>

        <div className="dashboard-content">
          <section className="welcome-row">
            <div><p className="eyebrow">YOUR WORKSPACE · OVERVIEW</p><h1>Good morning, {email.split("@")[0]} <span className="wave">✦</span></h1><p className="muted">Here&apos;s what&apos;s happening across your quality workspace.</p></div>
            {canEdit ? <button className="button button-primary" onClick={() => setShowStudio(true)}><span>✳</span> Generate test plan <span className="button-arrow">↗</span></button> : <span className="readonly-note">Read-only workspace</span>}
          </section>

          <section className="metric-grid" aria-label="Workspace metrics">
            <MetricCard label="Projects" value={String(metrics.projects)} detail="in this workspace" icon="▤" tone="blue" />
            <MetricCard label="Saved test plans" value={String(metrics.plans)} detail="drafts and reviewed plans" icon="◉" tone="green" />
            <MetricCard label="AI generations" value={String(metrics.generations)} detail="your recent activity" icon="✳" tone="purple" />
            <MetricCard label="Workspace members" value={String(metrics.members)} detail="with access to this workspace" icon="◷" tone="orange" />
          </section>

          <section className="content-grid">
            <div className="panel projects-panel">
              <div className="panel-heading"><div><h2>{active === "Test plans" ? "Recent test plans" : "Your projects"}</h2><p>{active === "Test plans" ? "Review drafts generated for this workspace." : "Keep quality work organized and moving."}</p></div>{canEdit && <button className="text-button" onClick={() => active === "Test plans" ? setShowStudio(true) : setShowProjectForm(true)}>{active === "Test plans" ? "＋ Generate plan" : "＋ New project"}</button>}</div>
              <div className="table-wrap">
                <table>
                  {active === "Test plans" ? <>
                    <thead><tr><th>TEST PLAN</th><th>STATUS</th><th>CREATED</th></tr></thead>
                    <tbody>{recentPlans.length ? recentPlans.map((plan) => <tr key={plan.id}>
                      <td><div className="project-cell"><span className="project-avatar lavender">AI</span><strong>{plan.title}</strong></div></td>
                      <td><span className={`status-pill ${plan.status === "approved" ? "healthy" : "review"}`}><span />{plan.status}</span></td>
                      <td className="updated-cell">{plan.createdAt.slice(0, 10)}</td>
                    </tr>) : <tr><td colSpan={3} className="empty-table">No test plans yet. Generate one from a feature description.</td></tr>}</tbody>
                  </> : <>
                    <thead><tr><th>PROJECT</th><th>TEST PLANS</th><th>LAST UPDATED</th></tr></thead>
                    <tbody>{projects.length ? projects.map((project, index) => <tr key={project.id}>
                      <td><div className="project-cell"><span className={`project-avatar ${["lavender", "mint", "peach"][index % 3]}`}>{project.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><strong>{project.name}</strong></div></td>
                      <td>{project.testPlans}</td>
                      <td className="updated-cell">{project.updatedAt.slice(0, 10)}</td>
                    </tr>) : <tr><td colSpan={3} className="empty-table">No projects yet. Create one to organize your test plans.</td></tr>}</tbody>
                  </>}
                </table>
              </div>
              {canEdit && <button className="add-project" onClick={() => active === "Test plans" ? setShowStudio(true) : setShowProjectForm(true)}><span>＋</span> {active === "Test plans" ? "Generate a test plan" : "Create a project"}</button>}
            </div>

            <aside className="panel activity-panel">
              <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your team.</p></div><button className="icon-button subtle" aria-label="Activity options">···</button></div>
              <div className="activity-list">{activity.length ? activity.map((item) => (
                <ActivityItem
                  key={item.id}
                  icon={item.status === "succeeded" ? "✳" : "!"}
                  tone={item.status === "succeeded" ? "purple" : "orange"}
                  title={item.status === "succeeded" ? "Test plan generated" : "Generation failed"}
                  detail={`${item.provider} · ${item.createdAt.slice(0, 10)}`}
                  time={item.createdAt.slice(11, 16)}
                />
              )) : <p className="empty-activity">Your AI activity will appear here.</p>}</div>
              <button className="activity-link" onClick={() => setActive("Activity")}>View activity <span>→</span></button>
            </aside>
          </section>

          <section className="bottom-grid">
            <div className="panel insight-panel"><span className="insight-icon">✳</span><div><h2>Start with a clear scenario</h2><p>Describe the user, action, and expected outcome. Review each AI-generated draft before using it in a release.</p></div></div>
            <div className="panel tip-panel"><span className="tip-star">✦</span><div><span className="eyebrow">TESTING TIP</span><p>Try describing an edge case in plain language. TestLens turns it into a structured scenario.</p></div>{canEdit && <button onClick={() => setShowStudio(true)} aria-label="Try AI test generation">↗</button>}</div>
          </section>
        </div>
      </main>

      {showStudio && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowStudio(false); }}>
        <section className="studio-modal" role="dialog" aria-modal="true" aria-labelledby="studio-title">
          <div className="modal-heading"><div><span className="eyebrow">AI TEST STUDIO</span><h2 id="studio-title">What should we test?</h2></div><button className="close-button" onClick={() => setShowStudio(false)} aria-label="Close">×</button></div>
          <p className="muted">Describe a user flow or feature. We&apos;ll turn it into actionable test scenarios.</p>
          <form onSubmit={generate}>
            <label htmlFor="test-prompt">Feature or user story</label>
            <textarea id="test-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} minLength={8} maxLength={8000} required placeholder="Example: A customer adds an item to their cart, applies a valid discount code, and completes checkout with a saved card." />
            <label htmlFor="project">Save to project</label>
            <select id="project" value={selectedProject} onChange={(event) => setSelectedProject(event.target.value)}><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
            <div className="prompt-footer"><span>{prompt.length}/8,000 characters</span><label htmlFor="complexity">Reasoning</label><select id="complexity" value={complexity} onChange={(event) => setComplexity(event.target.value as "fast" | "complex")}><option value="fast">Fast · Groq preferred</option><option value="complex">Deep · Gemini preferred</option></select></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary full-width" disabled={pending || prompt.trim().length < 8}>{pending ? "Creating your test plan…" : "Generate test scenarios"} <span>✳</span></button>
          </form>
          {result && <div className="generated-result"><div className="result-heading"><strong>Generated scenarios</strong><span>{provider}</span></div><pre>{result}</pre></div>}
          <p className="privacy-note">✦ Your prompts are private to your workspace and used only to generate and audit this result.</p>
        </section>
      </div>}

      {showProjectForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProjectForm(false); }}>
        <section className="studio-modal" role="dialog" aria-modal="true" aria-labelledby="project-title">
          <div className="modal-heading"><div><span className="eyebrow">WORKSPACE</span><h2 id="project-title">Create a project</h2></div><button className="close-button" onClick={() => setShowProjectForm(false)} aria-label="Close">×</button></div>
          <p className="muted">Organize test plans around a feature, release, or product area.</p>
          {projectError && <p className="form-error" role="alert">{projectError}</p>}
          <form className="login-form" onSubmit={createProject}>
            <label htmlFor="project-name">Project name</label>
            <input id="project-name" value={projectName} onChange={(event) => setProjectName(event.target.value)} maxLength={160} required />
            <label htmlFor="project-description">Description (optional)</label>
            <textarea id="project-description" value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} maxLength={2000} />
            <button className="button button-primary full-width" type="submit" disabled={projectPending || !projectName.trim()}>{projectPending ? "Creating…" : "Create project"}</button>
          </form>
        </section>
      </div>}
    </div>
  );
}

function MetricCard({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: string; tone: string }) {
  return <article className="panel metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><div className="metric-value">{value}</div><div className="metric-foot"><span>{detail}</span></div></article>;
}

function ActivityItem({ icon, tone, title, detail, time }: { icon: string; tone: string; title: string; detail: string; time: string }) {
  return <div className="activity-item"><span className={`activity-icon ${tone}`}>{icon}</span><div className="activity-copy"><strong>{title}</strong><span>{detail}</span><small>{time}</small></div></div>;
}
