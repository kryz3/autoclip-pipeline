// Abstraction LLM : Groq (OpenAI-compatible) par défaut, Gemini en secours.
// Tout passe par fetch (pas de SDK lourd). Free tier suffisant.

import { config, has } from "../config";
import { logger } from "../log";

const log = logger("llm");

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  json?: boolean; // demande une sortie JSON
}

/**
 * Appel chat unifié. Retourne le texte de la réponse, ou `null` si aucun LLM
 * n'est configuré (le pipeline bascule alors sur des heuristiques).
 */
export async function chat(
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<string | null> {
  if (!has.llm()) {
    log.warn("Aucune clé LLM configurée → fallback heuristique");
    return null;
  }
  try {
    if (config.llm.provider === "gemini") return await chatGemini(messages, opts);
    return await chatGroq(messages, opts);
  } catch (err) {
    log.error("Appel LLM échoué", err);
    return null;
  }
}

async function chatGroq(messages: ChatMessage[], opts: ChatOptions): Promise<string> {
  const res = await fetch(`${config.llm.groq.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.llm.groq.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.groq.model,
      messages,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 1024,
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as {
    choices: { message: { content: string } }[];
  };
  return data.choices[0]?.message?.content ?? "";
}

async function chatGemini(messages: ChatMessage[], opts: ChatOptions): Promise<string> {
  // Conversion messages -> format Gemini (system séparé).
  const system = messages.find((m) => m.role === "system")?.content;
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.llm.gemini.model}:generateContent?key=${config.llm.gemini.apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents,
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      generationConfig: {
        temperature: opts.temperature ?? 0.7,
        maxOutputTokens: opts.maxTokens ?? 1024,
        ...(opts.json ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

/** Parse une réponse JSON LLM tolérante (retire les ```json fences). */
export function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Tente d'extraire le premier objet/array JSON présent.
    const match = cleaned.match(/[{[][\s\S]*[}\]]/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}
