"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type DashboardProps = { email: string };
type NavItem = { label: string; icon: string };

const navigation: NavItem[] = [
  { label: "Overview", icon: "◫" },
  { label: "Test plans", icon: "▤" },
  { label: "AI studio", icon: "✳" },
  { label: "Activity", icon: "◷" },
];

const projects = [
  { name: "Checkout experience", initials: "CE", color: "lavender", tests: 28, coverage: 92, status: "Healthy", updated: "12 min ago" },
  { name: "Authentication flow", initials: "AF", color: "mint", tests: 16, coverage: 84, status: "Needs review", updated: "1 hour ago" },
  { name: "Workspace settings", initials: "WS", color: "peach", tests: 12, coverage: 76, status: "Healthy", updated: "Yesterday" },
];

export function Dashboard({ email }: DashboardProps) {
  const router = useRouter();
  const [active, setActive] = useState("Overview");
  const [showStudio, setShowStudio] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [complexity, setComplexity] = useState<"fast" | "complex">("fast");
  const [result, setResult] = useState("");
  const [provider, setProvider] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult("");
    setError("");

    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, complexity }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Unable to generate a test plan.");
      setResult(payload.result);
      setProvider(`${payload.provider} · ${payload.model}`);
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

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand sidebar-brand" href="/">
          <span className="brand-mark">T</span> testlens<span className="brand-ai">.ai</span>
        </Link>
        <div className="workspace-switcher">
          <span className="workspace-avatar">N</span>
          <span className="workspace-name">Northstar Labs<small>Free workspace</small></span>
          <span className="switch-chevron">⌄</span>
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Workspace navigation">
          {navigation.map((item) => (
            <button key={item.label} className={`nav-item ${active === item.label ? "selected" : ""}`} onClick={() => { setActive(item.label); if (item.label === "AI studio") setShowStudio(true); }}>
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.label}
              {item.label === "Activity" && <span className="nav-count">4</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="usage-card">
            <div className="usage-heading"><span>AI credits</span><span>68%</span></div>
            <div className="usage-bar"><span /></div>
            <p>68 of 100 credits used</p>
            <button onClick={() => setShowStudio(true)}>Explore plans <span>↗</span></button>
          </div>
          <button className="profile-button" onClick={signOut}>
            <span className="profile-avatar">{email.slice(0, 1).toUpperCase() || "U"}</span>
            <span className="profile-details">{email}<small>Personal workspace</small></span>
            <span className="switch-chevron">···</span>
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-divider">/</span><strong>{active}</strong></div>
          <div className="topbar-actions"><span className="live-indicator"><span className="status-dot" /> All systems operational</span><button className="icon-button" aria-label="Notifications">♧<span className="notification-dot" /></button><span className="top-avatar">{email.slice(0, 1).toUpperCase() || "U"}</span></div>
        </header>

        <div className="dashboard-content">
          <section className="welcome-row">
            <div><p className="eyebrow">YOUR WORKSPACE · OVERVIEW</p><h1>Good morning, {email.split("@")[0]} <span className="wave">✦</span></h1><p className="muted">Here&apos;s what&apos;s happening across your quality workspace.</p></div>
            <button className="button button-primary" onClick={() => setShowStudio(true)}><span>✳</span> Generate test plan <span className="button-arrow">↗</span></button>
          </section>

          <section className="metric-grid" aria-label="Workspace metrics">
            <MetricCard label="Total test cases" value="56" change="+12.8%" detail="vs. last month" icon="▤" tone="blue" />
            <MetricCard label="Coverage score" value="84.6%" change="+4.2%" detail="vs. last month" icon="◉" tone="green" />
            <MetricCard label="AI generations" value="128" change="+23.1%" detail="vs. last month" icon="✳" tone="purple" />
            <MetricCard label="Time saved" value="12.4h" change="+18.6%" detail="vs. last month" icon="◷" tone="orange" />
          </section>

          <section className="content-grid">
            <div className="panel projects-panel">
              <div className="panel-heading"><div><h2>Your projects</h2><p>Keep quality work organized and moving.</p></div><button className="text-button" onClick={() => setActive("Test plans")}>View all <span>→</span></button></div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>PROJECT</th><th>TEST CASES</th><th>COVERAGE</th><th>STATUS</th><th>UPDATED</th><th aria-label="Actions" /></tr></thead>
                  <tbody>{projects.map((project) => <tr key={project.name}>
                    <td><div className="project-cell"><span className={`project-avatar ${project.color}`}>{project.initials}</span><strong>{project.name}</strong></div></td>
                    <td>{project.tests}</td>
                    <td><div className="coverage-cell"><div className="mini-bar"><span style={{ width: `${project.coverage}%` }} /></div><span>{project.coverage}%</span></div></td>
                    <td><span className={`status-pill ${project.status === "Healthy" ? "healthy" : "review"}`}><span />{project.status}</span></td>
                    <td className="updated-cell">{project.updated}</td>
                    <td><button className="row-menu" aria-label={`More actions for ${project.name}`}>···</button></td>
                  </tr>)}</tbody>
                </table>
              </div>
              <button className="add-project" onClick={() => setShowStudio(true)}><span>＋</span> Create a test plan</button>
            </div>

            <aside className="panel activity-panel">
              <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your team.</p></div><button className="icon-button subtle" aria-label="Activity options">···</button></div>
              <div className="activity-list">
                <ActivityItem icon="✳" tone="purple" title="Test plan generated" detail="Checkout · 8 new test cases" time="12 min ago" />
                <ActivityItem icon="✓" tone="green" title="Coverage improved" detail="Authentication · +6% coverage" time="1 hour ago" />
                <ActivityItem icon="↻" tone="blue" title="Test cases updated" detail="Workspace settings · 3 changes" time="3 hours ago" />
                <ActivityItem icon="＋" tone="orange" title="New project created" detail="Billing & subscriptions" time="Yesterday" />
              </div>
              <button className="activity-link" onClick={() => setActive("Activity")}>View activity <span>→</span></button>
            </aside>
          </section>

          <section className="bottom-grid">
            <div className="panel insight-panel"><span className="insight-icon">✳</span><div><h2>Your quality momentum is growing</h2><p>You&apos;re covering <strong>4.2% more</strong> of your product this month. Keep it up — consistency is your superpower.</p></div><span className="sparkline" aria-label="Quality score trend">▁▂▃▂▄▅▆▅▇█</span></div>
            <div className="panel tip-panel"><span className="tip-star">✦</span><div><span className="eyebrow">TESTING TIP</span><p>Try describing an edge case in plain language. TestLens turns it into a structured scenario.</p></div><button onClick={() => setShowStudio(true)} aria-label="Try AI test generation">↗</button></div>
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
            <div className="prompt-footer"><span>{prompt.length}/8,000 characters</span><label htmlFor="complexity">Reasoning</label><select id="complexity" value={complexity} onChange={(event) => setComplexity(event.target.value as "fast" | "complex")}><option value="fast">Fast · Groq preferred</option><option value="complex">Deep · Gemini preferred</option></select></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary full-width" disabled={pending || prompt.trim().length < 8}>{pending ? "Creating your test plan…" : "Generate test scenarios"} <span>✳</span></button>
          </form>
          {result && <div className="generated-result"><div className="result-heading"><strong>Generated scenarios</strong><span>{provider}</span></div><pre>{result}</pre></div>}
          <p className="privacy-note">✦ Your prompts are private to your workspace and used only to generate and audit this result.</p>
        </section>
      </div>}
    </div>
  );
}

function MetricCard({ label, value, change, detail, icon, tone }: { label: string; value: string; change: string; detail: string; icon: string; tone: string }) {
  return <article className="panel metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><div className="metric-value">{value}</div><div className="metric-foot"><span className="metric-change">↗ {change}</span><span>{detail}</span></div></article>;
}

function ActivityItem({ icon, tone, title, detail, time }: { icon: string; tone: string; title: string; detail: string; time: string }) {
  return <div className="activity-item"><span className={`activity-icon ${tone}`}>{icon}</span><div className="activity-copy"><strong>{title}</strong><span>{detail}</span><small>{time}</small></div></div>;
}
