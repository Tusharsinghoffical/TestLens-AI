type Complexity = "fast" | "complex";
type Provider = "gemini" | "groq" | "local";

type Model = {
  provider: Provider;
  model: string;
  endpoint: string;
  apiKey?: string;
};

type Generation = { text: string; provider: Provider; model: string };

const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
const GROQ_MODEL = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile";
const LOCAL_MODEL = process.env.LOCAL_LLM_MODEL ?? "llama3.2";

function configuredModels(complexity: Complexity): Model[] {
  const gemini: Model[] = process.env.GEMINI_API_KEY ? [{
    provider: "gemini",
    model: GEMINI_MODEL,
    endpoint: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`,
    apiKey: process.env.GEMINI_API_KEY,
  }] : [];
  const groq: Model[] = process.env.GROQ_API_KEY ? [{
    provider: "groq",
    model: GROQ_MODEL,
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: process.env.GROQ_API_KEY,
  }] : [];
  const local: Model[] = process.env.LOCAL_LLM_BASE_URL ? [{
    provider: "local",
    model: LOCAL_MODEL,
    endpoint: `${process.env.LOCAL_LLM_BASE_URL.replace(/\/+$/, "")}/v1/chat/completions`,
  }] : [];

  const preferred = complexity === "complex" ? [...gemini, ...groq] : [...groq, ...gemini];
  return [...preferred, ...local];
}

async function requestModel(model: Model, prompt: string): Promise<string> {
  const isGemini = model.provider === "gemini";
  const response = await fetch(model.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(model.apiKey && !isGemini ? { Authorization: "Bearer " + model.apiKey } : {}),
      ...(isGemini && model.apiKey ? { "x-goog-api-key": model.apiKey } : {}),
    },
    body: JSON.stringify(isGemini
      ? { contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 4096 } }
      : { model: model.model, messages: [{ role: "user", content: prompt }], temperature: 0.3, max_tokens: 4096 }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const transient = response.status === 408 || response.status === 429 || response.status >= 500;
    throw new Error(transient ? "provider_unavailable" : "provider_rejected_request");
  }

  const payload: unknown = await response.json();
  const text = isGemini
    ? (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
      .candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim()
    : (payload as { choices?: Array<{ message?: { content?: string } }> })
      .choices?.[0]?.message?.content?.trim();

  if (!text) throw new Error("provider_empty_response");
  return text;
}

export async function generateWithFallback(prompt: string, complexity: Complexity): Promise<Generation> {
  const models = configuredModels(complexity);
  if (models.length === 0) throw new Error("No AI provider configured.");

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return { text: await requestModel(model, prompt), provider: model.provider, model: model.model };
      } catch (error) {
        const transient = error instanceof Error && (
          error.name === "TimeoutError" ||
          error.name === "AbortError" ||
          error instanceof TypeError ||
          error.message === "provider_unavailable"
        );
        if (!transient || attempt === 1) break;
      }
    }
  }

  throw new Error("All configured AI providers failed.");
}
