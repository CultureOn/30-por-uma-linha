// Edge Function: upload-photo
// Recebe a foto + token pessoal, valida tipo REAL (bytes), tamanho e estado das inscrições,
// guarda no bucket privado "photos" e associa à inscrição.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são fornecidos automaticamente pelo Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const MAX_BYTES = 8 * 1024 * 1024;

function cors(origin: string | null) {
  const allow = origin && (ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin)) ? origin : "null";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  return null;
}

async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get("origin"));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "metodo" }, 405);

  try {
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > MAX_BYTES + 64 * 1024) return json({ error: "ficheiro_grande" }, 413);

    const form = await req.formData();
    const token = String(form.get("token") ?? "");
    const file = form.get("photo");
    if (!/^[a-f0-9]{48}$/.test(token)) return json({ error: "token_invalido" }, 400);
    if (!(file instanceof File)) return json({ error: "foto_em_falta" }, 400);
    if (file.size === 0 || file.size > MAX_BYTES) return json({ error: "ficheiro_grande" }, 413);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniff(bytes);
    if (!type) return json({ error: "tipo_invalido" }, 415);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    const { data: open } = await db.rpc("is_open");
    if (open !== true) return json({ error: "inscricoes_fechadas" }, 403);

    const hash = await sha256Hex(token);
    const { data: reg, error: regErr } = await db
      .from("registrations").select("id, passenger_no, photo_path").eq("edit_token_hash", hash).maybeSingle();
    if (regErr || !reg) return json({ error: "inscricao_nao_encontrada" }, 404);

    const path = `${reg.id}/${crypto.randomUUID()}.${type.ext}`;
    const up = await db.storage.from("photos").upload(path, bytes, { contentType: type.mime, upsert: false });
    if (up.error) return json({ error: "falha_upload" }, 500);

    const { error: updErr } = await db.from("registrations")
      .update({ photo_path: path, photo_uploaded_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", reg.id);
    if (updErr) {
      await db.storage.from("photos").remove([path]);
      return json({ error: "falha_registo" }, 500);
    }
    if (reg.photo_path) await db.storage.from("photos").remove([reg.photo_path]); // substituição: apaga a antiga

    return json({ ok: true, passenger_no: reg.passenger_no });
  } catch (_e) {
    return json({ error: "erro_interno" }, 500);
  }
});
