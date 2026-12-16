// ─────────────────────────────────────────────────────────────
// 30 POR UMA LINHA — configuração pública do site
// Estes valores são PÚBLICOS por natureza (a chave "anon" do Supabase
// é feita para estar no browser; a segurança está nas políticas RLS).
// NUNCA colocar aqui a service_role key.
// ─────────────────────────────────────────────────────────────
window.LINHA_CONFIG = {
  SUPABASE_URL: "https://SEU-PROJETO.supabase.co",
  SUPABASE_ANON_KEY: "COLAR_AQUI_A_ANON_KEY",

  // Horários: false = mostra "a confirmar" no site. Pôr true só depois de validar na CP para 20/12/2026.
  SCHEDULE_CONFIRMED: false,
  SCHEDULE: [
    { time: "10:00", place: "Portimão",  what: "Check-in, primeiro café, entrega de passaportes" },
    { time: "10:50", place: "Portimão",  what: "Partida para a Fuseta" },
    { time: "12:14", place: "Fuseta-A",  what: "Almoço no A do Rui" },
    { time: "15:13", place: "Fuseta-A",  what: "Partida para Tavira" },
    { time: "15:29", place: "Tavira",    what: "Café/bar e passeio pelo centro" },
    { time: "17:59", place: "Tavira",    what: "Partida para Faro" },
    { time: "18:35", place: "Faro",      what: "Último café / brinde perto da estação" },
    { time: "19:36", place: "Faro",      what: "Partida para Portimão" },
    { time: "20:59", place: "Portimão",  what: "Chegada e jantar no McDonald's de Portimão" }
  ],
  // Nomes dos cafés/bares confirmados (deixar "" até confirmar)
  CAFES: { portimao: "", tavira: "", faro: "" },
  RETENTION_TEXT: "Os dados e fotografias são apagados até 30 dias depois do evento."
};
