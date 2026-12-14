"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const configured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");

    try {
      const supabase = createClient();
      const result = mode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });

      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) {
        setError("Check your email to confirm your account, then sign in.");
      } else {
        router.replace("/");
        router.refresh();
      }
    } catch {
      setError("Unable to authenticate. Check your details and Supabase configuration.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-shell">
      <Link className="brand" href="/" aria-label="TestLens home">
        <span className="brand-mark">T</span> testlens<span className="brand-ai">.ai</span>
      </Link>
      <section className="login-card">
        <div className="eyebrow"><span className="status-dot" /> QUALITY, AT A GLANCE</div>
        <h1>{mode === "signin" ? "Welcome back." : "Create your workspace."}</h1>
        <p className="muted">Turn a plain-language idea into a reliable test plan.</p>
        {!configured && (
          <div className="notice" role="status">
            Add the Supabase values from <code>.env.example</code> to enable authentication.
          </div>
        )}
        {error && <div className="form-error" role="alert">{error}</div>}
        <form className="login-form" onSubmit={submit}>
          <label htmlFor="email">Work email</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
          <button className="button button-primary full-width" type="submit" disabled={!configured || pending}>
            {pending ? "Please wait…" : mode === "signin" ? "Sign in to TestLens" : "Create account"}
            <span aria-hidden="true">→</span>
          </button>
        </form>
        <p className="auth-switch">
          {mode === "signin" ? "New to TestLens?" : "Already have an account?"}{" "}
          <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(""); }}>
            {mode === "signin" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </section>
      <p className="login-footer">Thoughtful testing for teams that ship.</p>
    </main>
  );
}
