# Goma: briefing do redesign

Objetivo: redesenhar o app inteiro, da primeira tela em diante, com a **estrutura e os fluxos do Granola** (referência: `granola-gallery/prints`) e a **linguagem visual do UI kit Material 3** (referência: `ui-kit/`). Interface em português do Brasil. O app se chama **Goma** (nunca "Yogurt" em texto visível).

## Referências (somente leitura, fora do repositório)
- Prints do Granola: `/tmp/claude-0/-home-user-yogurt-agencia/81f01053-4ec9-50c5-bc1f-76bf8c5bc4d5/scratchpad/gran2/prints/*.png` e `.../gran2/LEIA-ME.txt` (37 telas, descrição de cada uma). Use para hierarquia, estrutura e comportamento. **Não copie marca, imagens promocionais nem nomes de modelos de IA.**
- UI kit: `/tmp/claude-0/-home-user-yogurt-agencia/81f01053-4ec9-50c5-bc1f-76bf8c5bc4d5/scratchpad/kit2/` (`tokens.css` já está no app em `app/src/renderer/src/goma-tokens.css`; `controles-base.css`, `componentes-avancados.css`, `padroes-produto.css` e os `.html`/`.md` mostram botões, campos, cartões, tabelas, diálogos, abas, toasts, estados vazios, skeletons, switch, select com busca, etc.). Reproduza esses componentes com as classes/variáveis do app, não copie o HTML do kit.

## Sistema visual
- Tokens: variáveis `--md-sys-*` (cor, forma, espaço, elevação, tipografia, movimento). As variáveis antigas do app (`--accent`, `--bg`, `--card`, `--line`, `--muted`, `--ink`, `--control`, `--selected`…) continuam existindo em `agency-theme.css` e valem o mesmo; use `--md-sys-*` nos estilos novos.
- Tipografia: títulos de página e de nota em Noto Serif (700); todo o resto em Open Sans. Densidade de **software desktop** (como o Granola): corpo 13–14px, sidebar 13px, alvos de clique 28–36px (nunca os 48px do kit mobile).
- Forma: cartões e campos 12px, botões e chips em pílula (999px) ou 8px, diálogos 16–28px. Sem sombras pesadas; elevação 1–2 só em menus, diálogos e barras flutuantes.
- Ícones: Material Symbols **preenchidos** via `components/ui/material-symbol.tsx` (acrescente os ícones que faltarem extraindo os paths de `@material-symbols/svg-400@0.49.0`, como já foi feito). Avatares de pessoas: DiceBear micah (já usados). Avatar de cliente: redondo, inicial em Open Sans.
- Claro e escuro (segue o sistema). Respeite `prefers-reduced-motion`. Foco visível sempre.
- Estados: vazio, carregando (skeleton), erro com tentar de novo, offline e permissão negada, em toda tela nova ou refeita.

## Estrutura (inspirada no Granola)
- Barra lateral estreita: botão de recolher + busca (Ctrl+K) no topo; navegação **Início, Perguntar, Minha semana, Favoritos, Pessoas, Empresas, Receitas, Conexões**; seção **Pastas** (clientes) com avatar redondo; no rodapé o cartão de IA em uso, atualização e o menu do canto.
- **Início**: "Próximas reuniões" (cartões com horário, participantes e botão Entrar/Gravar) e, abaixo, notas agrupadas por dia ("Hoje", "Ontem", dia da semana…), com um campo flutuante "Pergunte sobre suas reuniões" ao pé da tela.
- **Nota**: título em serif, linha de chips (data, participantes, pasta, link da chamada), abas Resumo / Minhas notas / Transcrição, e uma **barra flutuante inferior** com Gravar/Pausar/Retomar, "Entrar no Meet" quando houver link, campo "Pergunte sobre esta reunião" e chips de receitas.
- **Receitas** (nova página `/recipes`): abas Descobrir / Minhas receitas, cartões de destaque, grade, busca, criar receita, e diálogo de modelos (lista à esquerda, detalhe à direita).
- **Conexões** (nova página `/connections`): só o que é real (Google Agenda e Drive, calendários por link, apps de IA via MCP, importação de áudio), com estado e erro reais. Nada de botões que não fazem nada.
- **Ajustes**: página com navegação interna à esquerda (Geral, Conta, Calendários, Gravação, Modelos de IA, Meu contexto, Notificações, Dados e privacidade, Atualizações, Sobre) e seções em cartões com switches e selects do kit.

## Regras de engenharia
- Preserve todas as funções, IPC, `data-testid` e a arquitetura existentes. Redesenhe por cima; se um teste verifica uma classe ou texto que você mudou, atualize o teste.
- Textos novos: **não use `t()`** (exigiria os 32 idiomas). Use o padrão das tabelas `{ en, 'pt-BR' }` em arquivos como `workflowLabels.ts` / `directoryLabels.ts`, escolhendo por `language() === 'pt-BR'`.
- Cada frente tem o seu próprio CSS novo (`goma-<frente>.css`, importado em `main.tsx`), para não haver conflito entre frentes. Mexa nos CSS existentes só o mínimo necessário.
- Antes de commitar: `cd app && npx tsc --noEmit -p tsconfig.json` e `npx vitest run` (o teste `systemCerts` falha neste servidor por motivo de ambiente; ignore-o). Para ver o app: `npx electron-vite build` e `xvfb-run -a node e2e/agencia-telas.mjs <pasta>` (ou escreva um script parecido) para tirar screenshots reais, e **olhe os screenshots** (Read) antes de dizer que ficou bom. Ajuste até ficar limpo, alinhado e sem texto cortado, em claro e em escuro.
- Mensagens de commit em português, terminando com as duas linhas:
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_019fS8qDM7rKc8ygDRTUdB7s`
- Não faça push. Commit no seu ramo.
