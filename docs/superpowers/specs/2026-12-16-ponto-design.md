# Ponto de funcionários — desenho aprovado (16/12/2026)

## Para que serve
Registro simples de jornada dos funcionários da loja (hoje: Raquel, Rose, Elisangela, Natalia, Marcio, Italo, Weverton, Paloma, Rayssa), com 4 marcações por turno: entrada, início do intervalo, fim do intervalo, saída. Daniel acompanha horas e adicional noturno; Raquel e Daniel cuidam dos PINs, do cadastro e das correções.

## Objetivos
- Batida rápida no celular, sem login, com nome + PIN de 4 dígitos.
- Hora sempre do servidor.
- Painel de controle com horas somadas, adicional noturno, pendências, edição com motivo e exportação Excel.

## Não-objetivos (agora)
- Escala prevista e alerta de atraso.
- Banco de horas formal, folha de pagamento, assinatura do espelho.

## Anti-objetivos
- Alguém conseguir escolher o horário da própria batida.
- A página sem login conseguir ler PINs, Financeiro, Estoque ou qualquer outro dado da Central.
- Correção de horário sem deixar rastro.
- Batida feita de casa.

## 1. Página da operação (isolada, sem login)
- `ponto.html` no mesmo site, responsiva, instalável na tela inicial (manifest + service worker mínimo).
- Usuário (menu com os ativos) + PIN de 4 dígitos → mostra as marcações do turno e o botão da próxima marcação (entrada → início intervalo → fim intervalo → saída). Depois da entrada também pode registrar "Saída" direto (turno sem intervalo).
- Turno que passa da meia-noite pertence ao dia da entrada (turno aberto = entrada sem saída nas últimas 16h).
- **Cada funcionário usa o próprio celular.** A batida exige localização ligada e o celular dentro do raio da loja (padrão 150 m). Sem localização, com sinal impreciso (> 200 m de precisão) ou fora do raio, a batida é recusada com mensagem clara. A verificação é feita no servidor.
- Serviço externo / batida fora da loja: o gestor inclui ou corrige a marcação no painel, com motivo.
- Limite conhecido: apps de "GPS falso" conseguem enganar qualquer ponto por navegador; o local e a distância de cada batida ficam guardados para conferência.
- PIN errado 5 vezes em 15 min bloqueia aquele funcionário por 15 min.

## 2. Painel "Ponto" na Central (login)
- Acesso: quem tiver `ponto` em `profiles.access` (Daniel e Raquel). Painel restrito: ser master não basta (mesma regra do Financeiro).
- Abas: **Hoje** (quem está em turno, intervalo ou saiu), **Horas** (por pessoa e dia no período; totais de horas, adicional noturno, pendências; editar/incluir/excluir marcação com motivo obrigatório; histórico de edições; localização como link de mapa; exportar Excel), **Equipe** (incluir, renomear, ativar/desativar funcionário; definir/trocar PIN; **local da loja**: botão "usar minha localização atual" estando na loja, e raio em metros).
- Adicional noturno CLT: minutos trabalhados entre 22h e 5h (horário de Brasília, UTC−3 fixo); hora noturna reduzida = minutos reais × 60/52,5.

## Como é construído
- Mesmo repositório e mesmo Supabase (`yankee-transferencias`), tabelas `ponto_*`.
- Página sem login só usa funções do banco (`ponto_lista`, `ponto_status`, `ponto_bater`); tabelas sem acesso direto para anon.
- PIN com hash (pgcrypto/bcrypt) em tabela sem leitura para ninguém.
- Nomes dos funcionários entram por carga não versionada (repositório público).

## Alternativas consideradas
- Planilha Google + formulário: mais lenta, fora do ecossistema, pior no celular.
- Página hospedada pelo Claude: link pouco prático para a equipe.
- Página como app separado (outro repositório): duplicaria build/deploy sem ganho; `ponto.html` no mesmo site já é isolada para o usuário.
