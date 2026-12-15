// Speech to text with OpenAI, for voice billing.
// The OpenAI key stays here on the server (secret OPENAI_API_KEY); the app sends a short
// recording and gets back the text. Only signed-in workshop logins can use it.
// Without the secret it answers "not enabled" and the app uses the phone's own speech.
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** About two minutes of speech; bills are spoken in much less. */
const MAX_BYTES = 4 * 1024 * 1024;

// A hint in the style of what is said, so names, numbers and vehicle numbers come out right.
const HINTS: Record<string, string> = {
  ml: "വണ്ടി നമ്പർ KL 07 AB 1234, രാജേഷ്, 98765 43210, എഞ്ചിൻ ഓയിൽ 450, brake pad 1150, labour 500.",
  en: "Vehicle number KL 07 AB 1234, Rajesh, 98765 43210, engine oil 450, brake pad 1150, labour 500.",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in again." }, 401);
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await caller.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "Please sign in again." }, 401);
  const { data: shopId } = await caller.rpc("my_shop_id");
  if (!shopId) return json({ error: "Your login is not set up for a workshop." }, 403);

  const key = Deno.env.get("OPENAI_API_KEY");
  const type = req.headers.get("content-type") ?? "";

  // { check: true }: is OpenAI speech turned on?
  if (type.includes("application/json")) return json({ enabled: Boolean(key) });
  if (!key) return json({ error: "not-enabled" }, 503);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) return json({ error: "No recording." }, 400);
  if (audio.size > MAX_BYTES) return json({ error: "The recording is too long." }, 413);
  const lang = form.get("lang") === "ml" ? "ml" : "en";

  async function transcribe(withHint: boolean): Promise<Response> {
    const body = new FormData();
    body.append("file", audio as File, (audio as File).name || "speech.webm");
    body.append("model", Deno.env.get("OPENAI_TRANSCRIBE_MODEL") || "gpt-transcribe");
    body.append("response_format", "json");
    if (withHint) body.append("prompt", HINTS[lang]);
    return await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body,
    });
  }

  try {
    let res = await transcribe(true);
    // If the model doesn't take a hint, try once without it.
    if (res.status === 400) res = await transcribe(false);
    if (!res.ok) {
      // Never pass OpenAI's error text on: it can mention the account.
      return json({ error: res.status === 429 ? "busy" : "failed" }, 502);
    }
    const data = (await res.json()) as { text?: string };
    return json({ text: String(data.text ?? "").trim() });
  } catch {
    return json({ error: "failed" }, 502);
  }
});
