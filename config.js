// ─────────────────────────────────────────────────────────────
// 30 POR UMA LINHA — configuração pública do site
// Estes valores são PÚBLICOS por natureza (a chave "anon" do Supabase
// é feita para estar no browser; a segurança está nas políticas RLS).
// NUNCA colocar aqui a service_role key.
// ─────────────────────────────────────────────────────────────
window.LINHA_CONFIG = {
  SUPABASE_URL: "https://xptrhzvlhdommalrlcjw.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwdHJoenZsaGRvbW1hbHJsY2p3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5MzM0NzYsImV4cCI6MjExMzUwOTQ3Nn0.Wm2eETWc_nJ04d78N5j9Zz8sF6jc7TzzyWtXp7ieZwc",

  // Horários: false = mostra "a confirmar" no site. Pôr true só depois de validar na CP para 26/12/2026.
  SCHEDULE_CONFIRMED: false,
  SCHEDULE: [
    { time: "10:00", place: "Portimão",           what: "Encontro, café junto à estação, check-in e passaportes" },
    { time: "10:50", place: "Portimão",           what: "Partida · InterRegional 881" },
    { time: "12:14", place: "Fuseta-A",           what: "Chegada · almoço no À do Rui (cozinha das 12h às 14h30)" },
    { time: "15:13", place: "Fuseta-A",           what: "Partida · Regional 5905" },
    { time: "15:29", place: "Tavira",             what: "Café, passeio e desafios. Na estação às 16h44" },
    { time: "16:59", place: "Tavira",             what: "Partida · Regional 5712" },
    { time: "17:35", place: "Faro",               what: "Chegada · transbordo de 12 minutos, todos juntos" },
    { time: "17:47", place: "Faro",               what: "Partida · Regional 5802" },
    { time: "18:20", place: "Albufeira–Ferreiras", what: "Chegada · Snack-Bar Vidaul, convívio e bingo" },
    { time: "20:17", place: "Albufeira–Ferreiras", what: "Partida · Regional 5804. Na estação às 20h02" },
    { time: "20:59", place: "Portimão",           what: "Chegada" },
    { time: "21:15", place: "Portimão",           what: "Jantar no McDonald's (unidade a confirmar)" }
  ],
  // Nomes dos cafés/bares confirmados (deixar "" até confirmar)
  CAFES: { portimao: "", tavira: "Veneza Caffe", ferreiras: "Snack-Bar Vidaul" },
  RETENTION_TEXT: "Os dados e fotografias são apagados até 30 dias depois do evento."
};
