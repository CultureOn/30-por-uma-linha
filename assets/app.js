const { createClient } = window.supabase;

const C = window.LINHA_CONFIG;
const $ = (id) => document.getElementById(id);
const MAX_BYTES = 8 * 1024 * 1024;
const OK_TYPES = ["image/jpeg", "image/png", "image/webp"];

const MSG = {
  inscricoes_fechadas: "As inscrições já estão encerradas.",
  consentimento_em_falta: "Falta aceitar a utilização dos dados.",
  nome_invalido: "Escreve o teu nome completo.",
  nome_passaporte_invalido: "Escreve o nome a imprimir no passaporte (até 40 caracteres).",
  presencas_em_falta: "Responde sim ou não à viagem, ao almoço e ao jantar.",
  restricoes_longas: "As restrições alimentares têm de ter até 300 caracteres.",
  demasiados_pedidos: "Demasiadas inscrições seguidas a partir desta ligação. Tenta daqui a 10 minutos.",
  limite_atingido: "Foi atingido o limite de inscrições. Fala com o João.",
  ficheiro_grande: "A foto tem mais de 8 MB. Escolhe uma mais pequena.",
  tipo_invalido: "Esse ficheiro não é JPG, PNG nem WebP.",
  token_invalido: "A ligação pessoal não é válida.",
  inscricao_nao_encontrada: "Não encontrámos a tua inscrição. Confirma a ligação pessoal.",
};
const human = (e) => {
  const m = String(e?.message || e?.error || e || "");
  for (const k of Object.keys(MSG)) if (m.includes(k)) return MSG[k];
  return "Algo correu mal e nada foi guardado. Tenta outra vez.";
};

// ── horários
const sched = $("sched");
for (const r of C.SCHEDULE) {
  const tr = document.createElement("tr");
  for (const v of [r.time, r.place, r.what]) { const td = document.createElement("td"); td.textContent = v; tr.appendChild(td); }
  sched.appendChild(tr);
}
$("sched-flag").innerHTML = C.SCHEDULE_CONFIRMED
  ? '<span class="badge">Horários confirmados</span>'
  : '<span class="badge">Horário CP de 19/07/2026</span> Confirma na app da CP no próprio dia. Pode haver alterações.';
$("retention").textContent = C.RETENTION_TEXT || "";

const configured = C.SUPABASE_URL && !C.SUPABASE_URL.includes("SEU-PROJETO") && C.SUPABASE_ANON_KEY && !C.SUPABASE_ANON_KEY.startsWith("COLAR");
if (!configured) { $("loading").hidden = true; $("config-missing").hidden = false; throw new Error("config"); }

const sb = createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const FN_URL = `${C.SUPABASE_URL}/functions/v1/upload-photo`;

let token = new URLSearchParams(location.hash.slice(1)).get("t") || "";
let isOpen = false;

function fmtDeadline(iso) {
  try {
    return "até " + new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" }).format(new Date(iso));
  } catch { return ""; }
}

async function init() {
  const { data, error } = await sb.rpc("registration_status");
  $("loading").hidden = true;
  if (error) { $("config-missing").textContent = "Não foi possível ligar à base de dados. Tenta mais tarde."; $("config-missing").hidden = false; return; }
  isOpen = !!data.open;
  if (data.closes_at) $("deadline").textContent = fmtDeadline(data.closes_at);

  if (token) {
    const { data: me } = await sb.rpc("my_registration", { p_token: token });
    if (me) { showStep2(me.passenger_no, me.passport_name, me.has_photo, me.open); return; }
    $("form-err").textContent = MSG.inscricao_nao_encontrada; $("form-err").hidden = false;
  }
  if (!isOpen) { $("closed").hidden = false; $("cta").textContent = "Inscrições encerradas"; return; }
  $("form").hidden = false;
}

function radio(name) { const el = document.querySelector(`input[name=${name}]:checked`); return el ? el.value === "true" : null; }

$("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const err = $("form-err"); err.hidden = true;
  const payload = {
    p_full_name: $("full_name").value.trim(),
    p_passport_name: $("passport_name").value.trim(),
    p_trip: radio("trip"), p_lunch: radio("lunch"), p_dinner: radio("dinner"),
    p_dietary: $("dietary").value.trim(),
    p_consent: $("consent").checked,
    p_hp: $("website").value,
  };
  let problem = null;
  if (payload.p_full_name.length < 2) problem = MSG.nome_invalido;
  else if (!payload.p_passport_name) problem = MSG.nome_passaporte_invalido;
  else if ([payload.p_trip, payload.p_lunch, payload.p_dinner].includes(null)) problem = MSG.presencas_em_falta;
  else if (!payload.p_consent) problem = MSG.consentimento_em_falta;
  if (problem) { err.textContent = problem; err.hidden = false; err.focus?.(); return; }

  const btn = $("submit"); btn.disabled = true; btn.textContent = "A guardar…";
  const { data, error } = await sb.rpc("register", payload);
  btn.disabled = false; btn.textContent = "Inscrever-me";
  if (error || !data?.token) { err.textContent = human(error); err.hidden = false; return; }

  token = data.token;
  history.replaceState(null, "", `#t=${token}`);
  $("form").hidden = true;
  showStep2(data.passenger_no, data.passport_name, false, true);
});

function showStep2(no, name, hasPhoto, open) {
  $("form").hidden = true; $("closed").hidden = true;
  $("step2").hidden = false;
  $("t-no").textContent = no; $("t-name").textContent = name;
  $("mylink").value = `${location.origin}${location.pathname}#t=${token}`;
  setPhotoStatus(hasPhoto);
  if (!open) {
    $("photo").disabled = true; $("upload").disabled = true;
    $("photo-err").textContent = "As inscrições fecharam: já não é possível alterar a fotografia."; $("photo-err").hidden = false;
  }
  $("step2").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function setPhotoStatus(has) {
  const s = $("photo-status");
  s.className = "status " + (has ? "done" : "missing");
  s.textContent = has ? "Fotografia recebida: inscrição completa" : "Fotografia em falta: inscrição incompleta";
  $("ok-msg").textContent = has ? "Inscrição completa. Vemo-nos na estação." : "Inscrição guardada. Falta só a fotografia.";
}

let chosen = null;
$("photo").addEventListener("change", () => {
  const f = $("photo").files[0]; const pe = $("photo-err"); pe.hidden = true; chosen = null; $("upload").disabled = true;
  if (!f) return;
  if (!OK_TYPES.includes(f.type)) { pe.textContent = MSG.tipo_invalido; pe.hidden = false; return; }
  if (f.size > MAX_BYTES) { pe.textContent = MSG.ficheiro_grande; pe.hidden = false; return; }
  chosen = f;
  const url = URL.createObjectURL(f);
  const img = new Image(); img.alt = "Pré-visualização da fotografia"; img.src = url;
  $("preview").replaceChildren(img);
  $("upload").disabled = false;
});

$("upload").addEventListener("click", () => {
  if (!chosen || !token) return;
  const pe = $("photo-err"); pe.hidden = true;
  const fd = new FormData(); fd.append("token", token); fd.append("photo", chosen);
  const xhr = new XMLHttpRequest();
  const prog = $("prog"); prog.hidden = false; prog.value = 0;
  $("upload").disabled = true; $("upload").textContent = "A enviar…";
  xhr.upload.onprogress = (e) => { if (e.lengthComputable) prog.value = Math.round((e.loaded / e.total) * 100); };
  xhr.onload = () => {
    $("upload").textContent = "Enviar foto"; prog.hidden = true;
    let res = {}; try { res = JSON.parse(xhr.responseText); } catch {}
    if (xhr.status === 200 && res.ok) { setPhotoStatus(true); $("upload").disabled = true; chosen = null; $("photo-status").focus?.(); }
    else { pe.textContent = human(res.error || ""); pe.hidden = false; $("upload").disabled = false; }
  };
  xhr.onerror = () => { $("upload").textContent = "Enviar foto"; prog.hidden = true; pe.textContent = "Falhou a ligação. A foto não foi enviada; tenta outra vez."; pe.hidden = false; $("upload").disabled = false; };
  xhr.open("POST", FN_URL);
  xhr.setRequestHeader("apikey", C.SUPABASE_ANON_KEY);
  xhr.setRequestHeader("Authorization", `Bearer ${C.SUPABASE_ANON_KEY}`);
  xhr.send(fd);
});

$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("mylink").value); $("copy").textContent = "Copiado"; }
  catch { $("mylink").select(); }
});

init();
