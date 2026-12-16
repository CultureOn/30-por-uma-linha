const { createClient } = window.supabase;
const JSZip = window.JSZip;

const C = window.LINHA_CONFIG;
const $ = (id) => document.getElementById(id);
const sb = createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
const TZ = "Europe/Lisbon";

let regs = [], diets = {}, settings = null, editing = null;

// ── auth
$("login").addEventListener("submit", async (e) => {
  e.preventDefault(); $("login-err").hidden = true;
  const { error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("pw").value });
  if (error) { $("login-err").textContent = "Email ou palavra-passe errados."; $("login-err").hidden = false; return; }
  boot();
});
$("logout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;
  const { data: isAdmin } = await sb.rpc("is_admin");
  if (!isAdmin) {
    $("login-err").textContent = "Esta conta não é administradora."; $("login-err").hidden = false;
    await sb.auth.signOut(); return;
  }
  $("login").hidden = true; $("app").hidden = false; $("logout").hidden = false;
  await load();
}

// ── data
async function load() {
  const [r, d, s] = await Promise.all([
    sb.from("registrations").select("id,passenger_no,full_name,passport_name,trip,lunch,dinner,photo_path,photo_uploaded_at,created_at").order("passenger_no"),
    sb.from("dietary").select("registration_id,restrictions"),
    sb.from("settings").select("*").eq("id", 1).single(),
  ]);
  if (r.error || d.error || s.error) { alert("Erro a carregar dados."); return; }
  regs = r.data; diets = Object.fromEntries(d.data.map((x) => [x.registration_id, x.restrictions])); settings = s.data;
  renderSettings(); renderStats(); renderRows();
}

const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function renderStats() {
  const n = regs.length, trip = regs.filter((r) => r.trip).length;
  const photos = regs.filter((r) => r.photo_path).length;
  const items = [
    ["Inscritos", n], ["Na viagem", trip], ["Almoço", regs.filter((r) => r.lunch).length],
    ["Jantar", regs.filter((r) => r.dinner).length], ["Fotos recebidas", photos], ["Fotos em falta", n - photos],
    ["Passaportes a produzir", Math.max(0, trip + (settings?.print_adjust || 0))],
  ];
  $("stats").replaceChildren(...items.map(([k, v]) => {
    const d = document.createElement("div"); d.className = "stat";
    const b = document.createElement("b"); b.textContent = v; const s = document.createElement("span"); s.textContent = k;
    d.append(b, s); return d;
  }));
}

function pill(v) { const s = document.createElement("span"); s.className = "pill " + (v ? "yes" : "no"); s.textContent = v ? "Sim" : "Não"; return s; }

function renderRows() {
  const q = norm($("q").value || "");
  const counts = {}; regs.forEach((r) => { const k = norm(r.full_name); counts[k] = (counts[k] || 0) + 1; });
  const tb = $("rows"); tb.replaceChildren();
  for (const r of regs) {
    if (q && !norm(`${r.full_name} ${r.passport_name} ${r.passenger_no}`).includes(q)) continue;
    const tr = document.createElement("tr");
    if (counts[norm(r.full_name)] > 1) tr.className = "dup";
    const cells = [r.passenger_no, r.passport_name, r.full_name, pill(r.trip), pill(r.lunch), pill(r.dinner),
      pill(!!r.photo_path), new Date(r.created_at).toLocaleString("pt-PT", { timeZone: TZ, dateStyle: "short", timeStyle: "short" })];
    for (const c of cells) { const td = document.createElement("td"); typeof c === "string" ? (td.textContent = c) : td.append(c); tr.append(td); }
    const td = document.createElement("td"); const b = document.createElement("button");
    b.className = "btn small alt"; b.textContent = "Abrir"; b.onclick = () => openEdit(r); td.append(b); tr.append(td);
    tb.append(tr);
  }
}
$("q").addEventListener("input", renderRows);
$("reload").addEventListener("click", load);

// ── edit
async function openEdit(r) {
  editing = r; $("e-err").hidden = true;
  $("e-title").textContent = `${r.passenger_no} · ${r.passport_name}`;
  $("e-full").value = r.full_name; $("e-pass").value = r.passport_name;
  $("e-trip").checked = r.trip; $("e-lunch").checked = r.lunch; $("e-dinner").checked = r.dinner;
  $("e-diet").value = diets[r.id] || "";
  const box = $("e-photo"); box.textContent = r.photo_path ? "A carregar fotografia…" : "Sem fotografia";
  $("dlg").showModal();
  if (r.photo_path) {
    const { data } = await sb.storage.from("photos").createSignedUrl(r.photo_path, 300);
    if (data?.signedUrl) { const img = new Image(); img.alt = `Fotografia de ${r.passport_name}`; img.src = data.signedUrl; box.replaceChildren(img); }
  }
}
$("edit").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "save") return;
  e.preventDefault();
  const full = $("e-full").value.trim(), pass = $("e-pass").value.trim(), diet = $("e-diet").value.trim();
  if (full.length < 2 || !pass || pass.length > 40) { $("e-err").textContent = "Nomes inválidos."; $("e-err").hidden = false; return; }
  const { error } = await sb.from("registrations").update({
    full_name: full, passport_name: pass, trip: $("e-trip").checked, lunch: $("e-lunch").checked, dinner: $("e-dinner").checked,
    updated_at: new Date().toISOString(),
  }).eq("id", editing.id);
  const d = diet ? await sb.from("dietary").upsert({ registration_id: editing.id, restrictions: diet })
                 : await sb.from("dietary").delete().eq("registration_id", editing.id);
  if (error || d.error) { $("e-err").textContent = "Não foi guardado."; $("e-err").hidden = false; return; }
  $("dlg").close(); load();
});
$("e-del").addEventListener("click", async () => {
  if (!editing || !confirm(`Eliminar ${editing.passenger_no} (${editing.full_name}) e a fotografia? Não pode ser desfeito.`)) return;
  if (editing.photo_path) await sb.storage.from("photos").remove([editing.photo_path]);
  const { error } = await sb.from("registrations").delete().eq("id", editing.id);
  if (error) { $("e-err").textContent = "Não foi eliminado."; $("e-err").hidden = false; return; }
  $("dlg").close(); load();
});

// ── settings (hora de Lisboa)
function toLocalInput(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function fromLisbon(local) {
  const guess = new Date(local + ":59Z");
  const back = toLocalInput(guess.toISOString());
  const diff = (new Date(back + ":59Z") - guess);
  return new Date(guess.getTime() - diff).toISOString();
}
function renderSettings() {
  $("state").value = settings.manual_state; $("closes").value = toLocalInput(settings.closes_at); $("adjust").value = settings.print_adjust;
  sb.rpc("is_open").then(({ data }) => { $("state-now").textContent = data ? "Neste momento: ABERTAS" : "Neste momento: FECHADAS"; });
}
$("save-settings").addEventListener("click", async () => {
  const { error } = await sb.from("settings").update({
    manual_state: $("state").value, closes_at: fromLisbon($("closes").value),
    print_adjust: parseInt($("adjust").value || "0", 10), updated_at: new Date().toISOString(),
  }).eq("id", 1);
  if (error) alert("Não foi guardado."); else load();
});

// ── exports
const safe = (v) => { let s = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "passageiro";
const photoName = (r) => r.photo_path ? `${r.passenger_no}_${slug(r.passport_name)}.${r.photo_path.split(".").pop()}` : "";
const sn = (b) => (b ? "sim" : "nao");
function download(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const csvBlob = (rows) => new Blob(["\uFEFF" + rows.map((r) => r.map(safe).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });

function passengersCsv() {
  return [["numero", "nome_completo", "nome_passaporte", "viagem", "almoco", "jantar", "fotografia", "inscrito_em"],
    ...regs.map((r) => [r.passenger_no, r.full_name, r.passport_name, sn(r.trip), sn(r.lunch), sn(r.dinner), photoName(r), r.created_at])];
}
$("csv").addEventListener("click", () => download("passageiros-031.csv", csvBlob(passengersCsv())));
$("csv-diet").addEventListener("click", () => {
  const rows = [["numero", "nome_passaporte", "almoco", "restricoes"],
    ...regs.filter((r) => diets[r.id]).map((r) => [r.passenger_no, r.passport_name, sn(r.lunch), diets[r.id]])];
  download("restricoes-alimentares-031.csv", csvBlob(rows));
});
$("zip").addEventListener("click", async () => {
  const st = $("zip-status"); const withPhoto = regs.filter((r) => r.photo_path);
  if (!withPhoto.length) { st.textContent = "Ainda não há fotografias."; return; }
  const zip = new JSZip(); let done = 0, failed = [];
  for (const r of withPhoto) {
    st.textContent = `A preparar fotografias: ${done}/${withPhoto.length}`;
    const { data, error } = await sb.storage.from("photos").download(r.photo_path);
    if (error || !data) failed.push(r.passenger_no); else zip.file(`fotos/${photoName(r)}`, data);
    done++;
  }
  zip.file("manifesto.csv", "\uFEFF" + passengersCsv().map((r) => r.map(safe).join(",")).join("\r\n"));
  const blob = await zip.generateAsync({ type: "blob" });
  download("fotografias-031.zip", blob);
  st.textContent = failed.length ? `ZIP criado. Falharam: ${failed.join(", ")}` : `ZIP criado com ${done} fotografias.`;
});

// ── purge
$("purge").addEventListener("click", async () => {
  if (prompt('Para apagar TUDO, escreve APAGAR') !== "APAGAR") return;
  const paths = regs.map((r) => r.photo_path).filter(Boolean);
  for (let i = 0; i < paths.length; i += 100) await sb.storage.from("photos").remove(paths.slice(i, i + 100));
  const { error } = await sb.from("registrations").delete().not("id", "is", null);
  alert(error ? "Erro ao apagar." : "Dados apagados."); load();
});

boot();
