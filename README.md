# Yankee Burger · Central de gestão

Página inicial com os **painéis** da Yankee. Cada painel tem um responsável e só aparece para quem tem acesso; os masters veem todos.

| Painel | Responsável | O que faz |
|---|---|---|
| **Transferências** | Raquel · Administrativo | Envios da Yankee para os HubFood (detalhes abaixo) |
| **Financeiro** | Daniel · Direção | Contas a pagar do dia (3LM + manuais + custos fixos) com marcar como pago, vendas e meta do mês com quanto falta, DRE gerencial com legado e BV abaixo do EBITDA, custos fixos recorrentes. Só aparece para quem for liberado nele (ser master não basta) |
| **Ponto** | Raquel · Administrativo | Dias (quem está na loja, por data, com ficha dia a dia de cada funcionário e botão Justificar), Análise (atrasos, saídas antecipadas, horas extras, intervalo fora e faltas contra a escala da loja), horas por pessoa, adicional noturno (22h–5h, hora de 52min30s), pendências, correção de marcações com motivo e histórico, exportação Excel, PINs, equipe e local da loja. Só quem tiver `ponto` liberado (hoje Daniel e Raquel); ser master não basta |
| **Nutrição** | Rebeca · Nutricionista | Relatórios das visitas técnicas (texto + fotos), pontos positivos/negativos por funcionário, ações com resposta e prazo, relatório semanal para a equipe (WhatsApp/PDF), ranking e meta de bônus |

### Painel Transferências

Sistema web para registrar e acompanhar as transferências de produtos da **Yankee Burger** para as unidades de delivery **HubFood ZN** e **HubFood BV** — substitui a planilha "Controle Yankee Hub".

- **Transferências** — lançamento (vários itens de uma vez), filtros por período, produto, unidade e status, ordenação por qualquer coluna, seleção múltipla com **"Selecionar tudo"** e **marcar pago em lote**, exportação **CSV** e **PDF**, importação da planilha.
- **Dashboard** — pago × em aberto por mês, saldo por unidade, idade do valor em aberto, evolução semanal, ranking de produtos por valor e quantidade, tabela-resumo. Blocos podem ser escondidos, reordenados e redimensionados (fica salvo por usuário).
- **Cadastros** — produtos com preço (incluir, editar, desativar, excluir), unidades e liberação de acesso da equipe.

**Tecnologia:** React + Vite, banco e login no **Supabase**, publicado no **GitHub Pages**. Custo zero nos planos gratuitos.

---

## Perfis de acesso

| Perfil | Quem | O que pode |
|---|---|---|
| **Administrativo** | Raquel | Só o painel Transferências: vê e edita tudo, marca pago/em aberto, cadastra produtos, unidades e libera usuários |
| **Equipe de delivery** | HubFood ZN / HubFood BV | Vê só as transferências da própria unidade, lança transferências, marca como pago o que **recebeu**, corrige/exclui o que lançou enquanto não estiver pago |
| **Nutricionista** | Rebeca | Só o painel Nutrição: lança relatórios, cadastra funcionários, gera relatórios para a equipe |
| **Master** | Daniel, Henrique | Todos os painéis; no Nutrição responde ações, define prazo, marca resolvida e configura a meta |
| **Sem acesso** | Conta recém-criada | Fica aguardando liberação |

As regras são aplicadas no próprio banco (Row Level Security), não só na tela.

---

### Página de ponto da equipe

- **Endereço:** https://dkiemle-svg.github.io/yankee-transferencias/ponto.html — cada funcionário abre no próprio celular e adiciona à tela inicial.
- Sem login: escolhe o nome e digita o PIN de 4 números. A hora é a do servidor.
- Só registra com a **localização ligada e dentro do raio da loja** (padrão 150 m). Sem localização, com sinal fraco (>200 m de precisão) ou longe, a batida é recusada. Serviço externo: o gestor inclui a marcação no painel, com motivo.
- 5 PINs errados em 15 min bloqueiam aquele funcionário por 15 min; trocar o PIN desbloqueia.
- Antes de usar: no painel Ponto → Equipe, definir o PIN de cada um e, pelo celular dentro da loja, tocar em "Usar minha localização atual".
- Escala da loja, tolerância, "contar faltas a partir de" e folgas fixas de cada um ficam em Ponto → Equipe. Sem folga cadastrada, a pessoa não recebe alerta de falta.
- Fechamento (aba Fechamento): horas, adicional noturno, HE 50% (excedente da jornada da escala) e HE 100% (feriado do calendário de Recife ou folga), com exportação Excel para a contabilidade.
- Banco: `supabase/painel_ponto.sql`, `supabase/ponto_escala.sql` e `supabase/ponto_feriados.sql`; testes locais com `bash scripts/test_ponto_sql.sh` (Postgres 16) e `npm test`.

## Onde está publicado

- **Site:** https://dkiemle-svg.github.io/yankee-transferencias/
- **Banco e login:** projeto Supabase `yankee-transferencias` (São Paulo), na conta dkiemle-svg.
- A conexão com o Supabase fica em `src/config.js` (a chave publicável é pública por natureza; os dados são protegidos pelas regras de acesso do banco).
- Cada `push` na branch `main` publica o site de novo automaticamente (GitHub Actions).

## Acessos

- O login é por **usuário e senha** (sem e-mail). Por baixo, o Supabase guarda `usuario@yankeeburger.com.br`.
- **Toda conta nova nasce sem acesso a nada.** Só um master (Daniel, Henrique) libera, em **Cadastros → Usuários** ou direto no Supabase (tabela `profiles`: `role` = admin / hub / nutri, `unit_id` para o delivery).
- Quem não foi liberado não lê nenhum dado: unidades, produtos, transferências e Nutrição ficam bloqueados no próprio banco.
- Esqueceu a senha? Um master usa **Cadastros → Usuários → Redefinir senha**. Cada pessoa troca a própria senha pelo ícone de chave no topo.

## Montar do zero em outro projeto (se precisar)

1. Supabase → SQL Editor: rode `supabase/schema.sql`, `supabase/painel_nutricao.sql`, `supabase/seguranca_acessos.sql`, `supabase/painel_financeiro.sql` (e os demais painel_*.sql, terminando em `supabase/painel_ponto.sql`) e depois `supabase/seed.sql` (a carga da planilha não fica no GitHub).
2. Supabase → Authentication → Sign In / Providers: desligue **Confirm email**.
3. Troque URL e chave em `src/config.js`.
4. GitHub → Settings → Pages → Source: **GitHub Actions**.

## Uso no dia a dia

- **Lançar:** *Nova transferência* → origem, destino, data → produto (busca digitando), quantidade. O valor unitário vem do cadastro e o total é calculado. Dá para lançar vários itens no mesmo envio.
- **Pagar em lote:** filtre (ex.: *Semana passada* + *Em aberto* + unidade) → **Selecionar tudo** → **Marcar pago**.
- **Relatórios:** CSV/PDF exportam o que está filtrado — ou só as linhas selecionadas, se houver seleção.
- **Preços:** mudar o preço de um produto vale para os próximos lançamentos; os antigos mantêm o valor gravado.

## Rodar no computador (opcional)

```bash
npm install
cp .env.example .env.local   # preencha com URL e anon key
npm run dev
```

Sem o `.env.local`, o sistema abre em **modo demonstração** com os dados da planilha guardados só no navegador (`npm run build:demo` gera um único `index.html`).

## Atualizar a carga da planilha

```bash
pip install openpyxl
python3 scripts/extrair_planilha.py "Controle Yankee Hub.xlsx"
```

Gera de novo `supabase/seed.sql` e `src/lib/seed.json`. Para lançamentos novos depois que o sistema estiver no ar, prefira o botão **Importar planilha** (ignora linhas que já existem).

## Estrutura

```
supabase/schema.sql        tabelas, regras de acesso (RLS), função de pagamento em lote
supabase/seed.sql          carga da planilha (não versionado)
scripts/extrair_planilha.py  conversor planilha → seed
src/lib/api.js             acesso ao Supabase / modo demo
src/pages/                 Transferências, Dashboard, Cadastros, Login
.github/workflows/deploy.yml  publicação automática no GitHub Pages
```
