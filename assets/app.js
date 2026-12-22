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
  foto_ja_enviada: "A tua fotografia já foi enviada. Para a trocar, fala com o João.",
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
  if (hasPhoto) { showPass(); }
  else if (!open) {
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
    if (xhr.status === 200 && res.ok) { setPhotoStatus(true); showPass(); chosen = null; showDone(); }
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

// ───────────── Janela de confirmação depois da foto ─────────────
function showDone() {
  if (!document.getElementById("done-css")) {
    const st = document.createElement("style"); st.id = "done-css";
    st.textContent = `
dialog.done{border:0;padding:0;max-width:440px;width:calc(100% - 32px);background:transparent;color:var(--black)}
dialog.done::backdrop{background:rgba(20,19,18,.82)}
.done .card{background:var(--cream);border-radius:20px;overflow:hidden}
.done .top{background:var(--pink);padding:18px 20px 14px}
.done .top small{font:800 12px Archivo,sans-serif;letter-spacing:1.5px;text-transform:uppercase}
.done h2{font:400 clamp(44px,13vw,64px)/.92 Anton,"Arial Narrow",sans-serif;text-transform:uppercase;margin:6px 0 0;color:var(--black)}
.done .body{padding:18px 20px 20px;display:grid;gap:14px}
.done .pass{display:flex;gap:14px;align-items:center;border-bottom:3px dashed var(--black);padding-bottom:14px}
.done .pass .ph{width:72px;height:90px;border-radius:10px;overflow:hidden;background:#ddd8cc;flex-shrink:0}
.done .pass .ph img{width:100%;height:100%;object-fit:cover;filter:grayscale(1) contrast(1.2)}
.done .pass b{display:block;font:400 26px/1.05 Anton,"Arial Narrow",sans-serif;text-transform:uppercase}
.done .pass span{font:800 12px Archivo,sans-serif;text-transform:uppercase;letter-spacing:.5px}
.done p{margin:0;font:600 15px/1.45 Archivo,sans-serif}
.done strong{color:var(--black);font-weight:900}
.done .row{display:flex;gap:10px;flex-wrap:wrap}
.done .btn.alt{color:var(--black);border-color:var(--black)}
.done .btn.alt:hover{background:var(--black);color:var(--cream)}`;
    document.head.appendChild(st);
  }
  let d = document.getElementById("done");
  if (!d) {
    d = document.createElement("dialog"); d.id = "done"; d.className = "done";
    d.setAttribute("aria-labelledby", "done-title");
    d.innerHTML = `<div class="card">
  <div class="top"><small>Próxima paragem: 31</small><h2 id="done-title">Estás<br>dentro</h2></div>
  <div class="body">
    <div class="pass"><div class="ph" id="done-ph"></div><div><span>Passageiro</span><b id="done-name"></b><span>Nº <span id="done-no"></span></span></div></div>
    <p>Fotografia recebida. O teu passaporte vai ser impresso e entregue no check-in.</p>
    <p><strong>Sábado, 26.12.2026 · 10h00</strong><br>Junto à estação de Portimão. Traz o Passe Ferroviário Verde.</p>
    <div class="row"><button class="btn" type="button" id="done-plan">Ver o plano</button><button class="btn alt" type="button" id="done-close">Fechar</button></div>
  </div></div>`;
    document.body.appendChild(d);
    d.querySelector("#done-close").addEventListener("click", () => d.close());
    d.querySelector("#done-plan").addEventListener("click", () => { d.close(); document.getElementById("plano")?.scrollIntoView({ behavior: "smooth" }); });
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  }
  d.querySelector("#done-name").textContent = $("t-name").textContent;
  d.querySelector("#done-no").textContent = $("t-no").textContent;
  const prev = $("preview").querySelector("img");
  d.querySelector("#done-ph").replaceChildren(...(prev ? [Object.assign(new Image(), { src: prev.src, alt: "" })] : []));
  if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
  d.querySelector("#done-close").focus();
}

// ───────────── Vista do passe (depois de a foto ser enviada) ─────────────
function showPass() {
  if (!document.getElementById("pass-css")) {
    const st = document.createElement("style"); st.id = "pass-css";
    st.textContent = `
.passview{width:100%;max-width:340px;aspect-ratio:105/148;background:var(--black);color:var(--cream);border:3px solid var(--cream);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box;position:relative;overflow:hidden}
.passview .hd{display:flex;justify-content:space-between;font:800 10px Archivo,sans-serif;letter-spacing:1.2px;text-transform:uppercase}
.passview .ttl{font:400 52px/.9 Anton,"Arial Narrow",sans-serif;text-transform:uppercase;letter-spacing:.5px}
.passview .rule{height:3px;background:var(--cream);border-radius:2px}
.passview .mid{display:flex;gap:12px;flex:1;min-height:0}
.passview .ph{width:44%;border-radius:10px;overflow:hidden;background:var(--cream);color:var(--black);display:flex;align-items:center;justify-content:center;text-align:center;font:800 10px Archivo,sans-serif;text-transform:uppercase;padding:4px}
.passview .ph img{width:100%;height:100%;object-fit:cover;filter:grayscale(1) contrast(1.25)}
.passview .ph:has(img){padding:0}
.passview .f{display:flex;flex-direction:column;justify-content:space-between;flex:1}
.passview .f small{display:block;font:800 9px Archivo,sans-serif;letter-spacing:1px;text-transform:uppercase;color:var(--pink)}
.passview .f b{display:block;font:400 22px/1 Anton,"Arial Narrow",sans-serif;text-transform:uppercase}
.passview .nm small{display:block;font:800 9px Archivo,sans-serif;letter-spacing:1px;text-transform:uppercase;color:var(--pink);margin-bottom:3px}
.passview .nm b{display:block;font:400 26px/1 Anton,"Arial Narrow",sans-serif;text-transform:uppercase;overflow-wrap:anywhere}
.passview .ft{display:flex;justify-content:space-between;font:800 9px Archivo,sans-serif;text-transform:uppercase;letter-spacing:.6px}
.passview .ft span:last-child{color:var(--pink)}
.passview .stamp{position:absolute;right:14px;top:64px;transform:rotate(-12deg);border:3px solid var(--pink);color:var(--pink);border-radius:10px;padding:5px 9px;font:400 15px/1 Anton,"Arial Narrow",sans-serif;text-transform:uppercase;opacity:.92}`;
    document.head.appendChild(st);
  }
  const box = document.querySelector(".photo-box");
  if (!box || document.querySelector(".passview")) return;
  const prev = $("preview").querySelector("img");
  const v = document.createElement("div");
  v.className = "passview"; v.setAttribute("role", "img");
  v.setAttribute("aria-label", `Passaporte de ${$("t-name").textContent}, passageiro ${$("t-no").textContent}`);
  v.innerHTML = `<div class="hd"><span>30 por uma linha</span><span>Edição 031</span></div>
<div class="ttl">Passageiro</div><div class="rule"></div>
<div class="mid"><div class="ph"></div><div class="f">
  <div><small>Nº</small><b class="pv-no"></b></div>
  <div><small>Classe</small><b>Tibaria</b></div>
  <div><small>Validade</small><b>26.12.2026</b></div>
</div></div>
<div class="rule"></div>
<div class="nm"><small>Nome</small><b class="pv-name"></b></div>
<div class="ft"><span>Origem: Portimão</span><span>Destino: Os 31</span></div>
<div class="stamp">Embarque<br>garantido</div>`;
  v.querySelector(".pv-no").textContent = $("t-no").textContent;
  v.querySelector(".pv-name").textContent = $("t-name").textContent;
  const ph = v.querySelector(".ph");
  if (prev) ph.replaceChildren(Object.assign(new Image(), { src: prev.src, alt: "" }));
  else ph.textContent = "Fotografia recebida";
  box.hidden = true; box.after(v);
  const h = document.querySelector("#step2 h3"); if (h) h.textContent = "O teu passe";
  $("photo").disabled = true; $("upload").disabled = true;
}
