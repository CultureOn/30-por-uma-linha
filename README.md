# 30 POR UMA LINHA — bilheteira de inscrição

Site de inscrição para a viagem de anos do João (Linha do Algarve, 20/12/2026).

- **Páginas** (estáticas): GitHub Pages, a partir deste repositório.
- **Dados**: Supabase gratuito, com base de dados Postgres, login de administrador e armazenamento **privado** das fotos.

```
index.html            página pública: hero, percurso, passe, formulário, envio da foto
admin.html            painel privado do organizador
config.js             URL + chave pública do Supabase, horários editáveis
assets/               CSS, JS e bibliotecas (supabase-js, JSZip) incluídas no repositório
supabase/schema.sql   tabelas, regras de acesso (RLS), funções e bucket privado
supabase/functions/upload-photo/index.ts   Edge Function que valida e guarda as fotos
.env.example          variáveis da Edge Function (sem segredos)
```

## Porque esta arquitetura

O GitHub Pages só serve ficheiros e não guarda nada. As inscrições passam pelas funções `register` e `my_registration` no Postgres, que validam tudo no servidor. Os visitantes não conseguem ler nem escrever nas tabelas diretamente: o RLS bloqueia. As fotos passam por uma Edge Function, que confirma o tipo real do ficheiro pelos primeiros bytes (JPG, PNG ou WebP), o tamanho (até 8 MB), o token pessoal e se as inscrições estão abertas. Depois guarda-as num bucket privado. Só o administrador autenticado vê os dados e descarrega as fotos.

A chave `anon`/`publishable` que está em `config.js` é pública por natureza. A `service_role` **nunca** entra no repositório: só existe dentro da Edge Function, que o Supabase fornece automaticamente.

## Configuração (cerca de 15 minutos)

### 1. Supabase
1. Cria uma conta em supabase.com e um projeto novo (região na Europa, p. ex. Frankfurt).
2. **SQL Editor**: cola o conteúdo de `supabase/schema.sql` e clica em *Run*.
3. **Authentication → Sign In / Providers**: desliga *Allow new users to sign up*.
4. **Authentication → Users → Add user**: o teu email e uma palavra-passe forte, com *Auto Confirm* ligado.
5. **SQL Editor** de novo, com o teu email:
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'O_TEU_EMAIL';
   ```
6. **Edge Functions → Deploy a new function → Via Editor**: nome `upload-photo`, cola `supabase/functions/upload-photo/index.ts` e faz *Deploy*.
   - Nos detalhes da função, **desliga "Verify JWT"**. A função faz a sua própria verificação com o token pessoal de cada inscrição.
   - **Edge Functions → Secrets**: adiciona `ALLOWED_ORIGINS` = `https://cultureon.github.io`.
7. **Project Settings → API**: copia o *Project URL* e a chave *anon* / *publishable*.

### 2. Site
1. Em `config.js`, cola o URL e a chave pública.
2. No GitHub: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
3. O site fica em `https://cultureon.github.io/30-por-uma-linha/` e o painel em `.../admin.html`.

### 3. Antes de partilhar o link
- Faz uma inscrição de teste no telemóvel, com foto, e apaga-a no painel.
- Confirma os horários na CP para 20/12/2026. Em `config.js`, corrige o `SCHEDULE` se for preciso e muda `SCHEDULE_CONFIRMED` para `true`.

## Painel do organizador
- Totais: inscritos, viagem, almoço, jantar, fotos recebidas e em falta, passaportes a produzir (os da viagem, mais o ajuste).
- Pesquisa, ficha de cada pessoa com foto, edição, eliminação. Os duplicados (mesmo nome completo) aparecem a vermelho.
- CSV de passageiros (UTF-8, abre no Excel) e um CSV separado só com as restrições alimentares.
- ZIP com as fotos originais, com o nome `031-007_Joaninha.jpg`, e um `manifesto.csv` para associar cada foto ao passageiro.
- Abrir e fechar as inscrições à mão, prazo automático (hora de Lisboa), ajuste do número de passaportes a imprimir.
- **Apagar todos os dados** depois do evento (proposta: até 30 dias depois).

## Limites conhecidos
- Limite contra abuso: no máximo 8 inscrições por IP em 10 minutos e 300 no total.
- Os números de passageiro são únicos mas podem saltar (por exemplo, se uma inscrição falhar a meio).
- A ligação pessoal (`#t=…`) é a única forma de trocar a foto. Quem a perder pede ao João, que apaga a inscrição no painel para a pessoa se voltar a inscrever.
