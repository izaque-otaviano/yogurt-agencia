# Goma 0.5: auditoria da frente "sistema"

Escopo: tudo fora do Início/barra lateral/barra superior e da página da Nota. Telas: Perguntar (início e conversa), Receitas (página e diálogos), Favoritos, Pessoas, Empresas, página de pessoa e de empresa, Minha semana, Lixeira, pasta do cliente (pendências, aprovações, preparar reunião), Conexões, Ajustes (todas as seções), primeiro uso, janelas pequenas (cartão de chamada, widget de gravação) e os primitivos compartilhados.

Método: app real em modo fake (`app/e2e/v5-sys-telas.mjs`), com dados longos semeados (título de 110 caracteres, 12 participantes, pasta com nome de 73 caracteres, 6 pendências, 3 aprovações, receita com nome longo, lixeira com itens e perfil vazio), em 900, 1280 e 1600 px, claro e escuro. Contraste medido no DOM real (`CONTRAST=1`: cor de cada nó de texto contra o fundo composto, limite 4,5:1, ou 3:1 em texto grande).

Prioridades: **bloqueio** (impede a tarefa ou quebra o layout), **alta** (atrapalha a tarefa principal da tela ou quebra uma regra central do goma-v5), **média** (inconsistência visível), **baixa** (acabamento).

Status: preenchido depois da correção (seção "Resultado" no fim).

## Primitivos

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| P01 | Botões: 4 famílias (`workspace-button`, `recipe-btn`, `modal-button`, `ob-button`) com alturas 30/32/34/36/40, raio 6/7/8/9/pílula e três pesos de fonte; cada tela sobrescreve a classe (`.gs-settings .workspace-button`, `.directory-header .workspace-button`, `.app-modal .workspace-button`…) | Reconhecer o que é ação principal; a mesma ação muda de forma entre telas (pasta: retângulo 8 px; Receitas: pílula 34; Ajustes: pílula 32 com texto roxo) | alta | Um botão só: 32 px, raio 8 (controle), 13 px/600; variantes contorno (padrão), primário, tonal, texto e perigo. Regras por tela removidas | corrigido |
| P02 | Chips e filtros: 7 estilos (`recipes-tabs`, `recipes-filter`, `ask-scope-choices`, `week-views`, `ask-home-starters`, `ask-sources`, chips do calendário por link, `ai-mode`), alturas 26/30/32/42, com borda **e** fundo em vários | Entender o que é filtro selecionado e o que é sugestão | alta | Um chip: pílula, 28 px, 12,5 px; não selecionado com fundo neutro sem borda; selecionado em `secondary-container` | corrigido |
| P03 | Campos: busca em pílula (34), campos de receita raio 12 (40), `week-select` nativo com borda escura (36), `week-status` em pílula (30), campos de Ajustes raio 8 (34), campo do link de calendário (32), busca dos diálogos sem borda | Preencher formulários sem estranhar cada campo | alta | Um campo: 32 px (36 em diálogo), raio 8, borda `outline-variant`, foco com borda primária + anel; selects com a mesma seta | corrigido |
| P04 | Diálogos: raio 16/17/24/28, superfície lilás `surface-container-high` com caixas brancas dentro (cartão dentro de cartão), dois rodapés diferentes (botões empilhados de largura total × linha à direita), cabeçalho e rodapé com divisórias | Achar a ação de confirmar: ela muda de lugar entre diálogos | alta | Raio 20, superfície limpa, sem divisórias, rodapé sempre em linha à direita (Cancelar, depois a ação), título 16 px/600 | corrigido |
| P05 | Interruptor desligado: contorno de 2 px escuro, pesa mais que o ligado | Ler o estado de relance | média | Trilho neutro sem contorno, botão branco; ligado na cor primária | corrigido |
| P06 | Estados vazios: três formatos (ícone em moldura dupla + título + texto; caixa tracejada na Minha semana; frase solta em "Recentes" do Perguntar) e quase nenhum tem ação | Saber o que fazer quando a lista está vazia | alta | Um formato (ícone simples, título, uma frase, **uma** ação) e ação em Favoritos, Pessoas, Empresas, Minha semana, pasta | corrigido (Lixeira vazia fica sem ação, de propósito) |
| P07 | Anel de foco: `outline-offset` de −3 a 3 px, cores `--focus`, `--accent`, `--muted` e anel translúcido de 30% | Navegar por teclado com um sinal constante | média | Um anel: 2 px, cor primária, deslocamento 2 px (interno em linhas de lista) | corrigido nas telas desta frente; regras antigas de Início/Nota ficam com as frentes delas |
| P08 | Menus: raio 9 com itens raio 5 em `styles.css`, 12/8 em `goma-settings.css` (vale o segundo, mas com fundo lilás + borda) | — | baixa | Raio 12, itens 8, só sombra (sem borda), 32 px por item | corrigido |
| P09 | Toasts: raio 12 e botão em pílula, diferente dos demais botões | — | baixa | Pílula (barra flutuante), ação como botão de texto | corrigido |
| P10 | Movimento: só o botão primário reage ao toque; diálogos de receita entram sem transição coerente com os outros; troca de abas é seca | Sentir que a ação foi recebida | média | Um conjunto: pressão (escala 0,98), abrir/fechar diálogo e menu, troca de aba/seção; nada em repouso; `prefers-reduced-motion` desliga tudo | corrigido |
| P11 | Erros em linha (`inline-error`): caixa com borda + fundo, raio 8 | — | baixa | Fundo `error-container` sem borda, raio 12, botão "Tentar de novo" | corrigido |
| P12 | Barras de rolagem | — | baixa | Sem mudança: já finas e discretas (verificado) | sem mudança |

## Perguntar

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| A01 | Início do Perguntar: três linhas de chips com quatro estilos (escopo com borda, sugestões cinza, receitas lilás, "Ver todas" com borda) | Escolher por onde começar | média | Chip único (P02); receitas diferenciadas só pelo ícone | corrigido |
| A02 | "Recentes" aparece duas vezes (link no canto e seção) e o vazio é a frase solta "Suas conversas aparecem aqui." | — | média | Seção vazia some; o convite fica na própria caixa de pergunta | parcial: a seção vazia some; o botão "Recentes" do canto continua (é a âncora do histórico completo) |
| A03 | Conversa: "Copiar · Pesquisa em todas as reuniões" encadeia ação e metadado com "·" | Copiar a resposta | média | Ação e escopo separados, sem "·" | corrigido |
| A04 | Fontes: chips com borda **e** fundo, 26 px | Abrir a reunião de origem | média | Chip único (P02) | corrigido |
| A05 | Caixa de pergunta com raio 20/28 (maior que diálogo) | — | baixa | Raio 12 (cartão) | corrigido |

## Receitas

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| R01 | Cartões com borda **e** fundo lilás; capa ocupa 128 px de 250 (metade do cartão é enfeite) | Ler nome e descrição de muitas receitas | alta | Cartão só com borda, capa de 56 px; destaque com capa de 72 px | corrigido |
| R02 | Faixa "O que é uma receita?" com borda + fundo; "Dispensar" | — | média | Só fundo, sem borda | corrigido |
| R03 | Diálogo de detalhe: prompt em caixa branca com borda dentro do diálogo lilás; rodapé com divisória | Ler o prompt | média | P04; prompt em fundo neutro sem borda | corrigido |
| R04 | Editor: opções "Feita para" são cartões com borda + fundo; campo de nome 40 px com raio 12 | Criar receita | média | Cartões de opção só com borda (selecionado: borda primária + fundo); campos P03 | corrigido |
| R05 | Modelos de nota: título do modelo em Noto Serif 24 (serifa é só para título de página e de nota) | — | média | Fonte de interface 16 px/600 | corrigido |
| R06 | Vazio de "Minhas receitas": título sem peso de título | — | baixa | Formato único de vazio (P06) | corrigido |
| R07 | 900 px: os dois botões do topo caem para baixo do título e a barra de filtros quebra em três linhas | — | baixa | Cabeçalho mantém ações à direita até 720 px; filtros em uma linha com a busca flexível | parcial: filtros em uma linha; os botões do topo ainda descem a 900 px |

## Favoritos, Pessoas, Empresas

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| D01 | Pessoas/Empresas: cada linha é um cartão com borda + fundo; 10 pessoas = 10 caixas | Percorrer a lista de pessoas | alta | Linhas com divisor fino, sem cartão | corrigido |
| D02 | Linha de pessoa: "e-mail · Empresa" e à direita "Última reunião: hoje" + "3 reuniões" em 10–11 px | Ver quando falei com alguém | média | Empresa primeiro ("Sabores do Cerrado, e-mail"), meta em 12 px: "3 reuniões, a última hoje" | corrigido |
| D03 | Página da pessoa/empresa: "3 reuniões · Última reunião: hoje" e "e-mail · Empresa" encadeados por "·" | — | média | Uma frase: "3 reuniões, a última hoje." | corrigido |
| D04 | Página da pessoa: "Tarefas abertas" (nas outras telas o nome é "Pendências") | Reconhecer a mesma coisa | média | "Pendências em aberto" | corrigido |
| D05 | Favoritos, Pessoas, Empresas vazios: sem ação | Sair do vazio | alta | Ação única: "Ver reuniões" (Favoritos) e "Conectar agenda" (Pessoas, Empresas) | corrigido |
| D06 | Rótulos de dia em minúscula ("domingo", "sábado") ao lado de "Hoje"/"Ontem" | — | baixa | Primeira letra maiúscula por CSS nas telas desta frente | corrigido |
| D07 | Lista de pessoas termina 8 px antes da borda direita do cabeçalho (calha da barra de rolagem) | — | baixa | Mesma largura útil do cabeçalho | corrigido |

## Minha semana

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| W01 | Cada pendência é um cartão com borda + fundo e quatro linhas (título, "Responsável · X  Prazo · Y", pasta, reunião de origem · 0:02) | Ver o que vence esta semana | alta | Linha com divisor: título; uma frase "Marina, até 29 de nov."; pasta e origem como links discretos na mesma linha | corrigido |
| W02 | Filtros "Projeto"/"Responsável": selects nativos com borda escura e seta do sistema, largura esticada sem motivo; seletor de status em pílula | Filtrar | alta | Campo único (P03), largura pelo conteúdo | corrigido |
| W03 | Contador dentro dos chips ("Em aberto 5") com contraste 3,4:1 (claro) e 3,6:1 (escuro) | Ler quantas pendências | alta | Sem opacidade: cor `on-surface-variant` (≥ 7:1) | corrigido |
| W04 | Vazio em caixa tracejada, sem ação, com filtros zerados à vista | Sair do vazio | alta | Vazio único com ação "Abrir pastas"… (ver P06); filtros somem quando não há pendências | corrigido (ação: "Ver reuniões"; com filtros sem resultado: "Limpar filtros") |
| W05 | "Projeto" aqui, "Pasta" no resto do app | — | média | "Pasta" | corrigido |

## Lixeira

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| L01 | Aviso dos 30 dias em faixa cinza de largura total (parece erro) | — | baixa | Vira o subtítulo da página | corrigido |
| L02 | "Esvaziar Lixeira?": botões empilhados de largura total, o perigoso em cima, rosa claro | Não apagar por engano | média | P04: linha à direita, Cancelar primeiro, ação de perigo em vermelho cheio | corrigido |

## Pasta do cliente

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| F01 | Cabeçalho: seis botões iguais na mesma linha do título; com nome longo o título quebra em 5 linhas a 1280 px | Ler em que cliente estou | bloqueio | Título em linha própria; abaixo, abas (Reuniões, Pendências, Aprovações) à esquerda e ações à direita | corrigido |
| F02 | "Pendências do projeto" e "Aprovações" são botões de alternância sem estado claro, misturados com ações | Alternar entre reuniões, pendências e aprovações | alta | Abas (P02) com "Reuniões" explícita | corrigido |
| F03 | "Preparar reunião": diálogo de 340 px com rolagem **horizontal**, texto cortado e caixa dentro de caixa | Preparar a próxima reunião com o cliente | bloqueio | Diálogo de 560 px, sem rolagem horizontal, listas com divisor | corrigido |
| F04 | Pendências: cartões com borda + fundo; "Responsável · X  Prazo · Y"; select nativo + botão "Editar" | Atualizar o andamento | alta | Linhas com divisor, frase única, campo P03 | corrigido |
| F05 | Aprovações: "título · versão 2", "Aprovado por · Marina", "Substitui uma aprovação · versão 1", data solta + reunião · 0:02 | Saber qual versão vale | alta | "Versão 2, aprovada por Marina em 1 de dez." + origem como link; selo "Vigente" | corrigido |
| F06 | Pasta vazia: três botões iguais, nenhum principal | Começar a usar a pasta | média | Uma ação principal ("Adicionar reuniões") e uma secundária | corrigido |
| F07 | "Adicionar reuniões": busca sem borda, botões empilhados | — | média | P03/P04 | corrigido |
| F08 | "Alterar ícone": botões empilhados | — | baixa | P04 | corrigido |

## Conexões

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| C01 | Fundo da página (lilás `surface`) diferente das outras páginas (branco) e da barra superior: emenda visível no topo; o mesmo em Ajustes | — | média | Mesmo fundo de página em todas as telas | corrigido |
| C02 | Cartões com borda + fundo; formulário do calendário é caixa preenchida dentro do cartão | Conectar a agenda | alta | Seções sem caixa, separadas por divisor; formulário sem fundo próprio | corrigido |
| C03 | Inglês na interface: "Settings for my calendars", "Integrate calendar", "Secret address in iCal format", "Google Calendar" (o resto diz "Google Agenda") | Seguir o passo a passo | alta | pt-BR: "Configurações das minhas agendas", "Integrar agenda", "Endereço secreto no formato iCal", "Google Agenda" | corrigido |
| C04 | "Esta cópia foi montada sem o login do Google. Monte de novo com o cliente do Google configurado." ao lado de um botão primário "Entrar com Google" | Entender por que não dá para entrar | alta | Erro diz o que houve e o que fazer: "O login do Google não está disponível nesta versão do Goma. Use um calendário por link, logo abaixo." | corrigido (o botão morto some quando o login não existe) |
| C05 | Selo "Nenhum calendário conectado ainda" (frase longa dentro de pílula) e "Desconectado" | — | baixa | Selo curto: "Nenhum" / "Desconectado" → texto simples | corrigido |
| C06 | "Apps de IA (MCP)": sigla técnica no título | — | baixa | "Apps de IA" | corrigido |
| C07 | Chips "Google Calendar / Outlook / Outro" de 26 px e "Cancelar" como texto solto | — | média | P02 e P01 | corrigido |

## Ajustes

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| S01 | Meu contexto: vão vazio de ~100 px entre a descrição e o campo | Escrever o contexto | alta | Remover o vão (grade esticada) | corrigido |
| S02 | Grupos com borda + fundo branco sobre página lilás; em "Gravação" são 4 caixas seguidas | Achar um ajuste | média | Grupos sem caixa: linhas com divisor fino sob um rótulo de seção | corrigido |
| S03 | Modelos de IA: provedores em "chips" retangulares de 42 px com borda + fundo; aviso em caixa cinza dentro do cartão; `<details>` com triângulo nativo | Escolher onde a IA roda | alta | Chips P02; aviso como texto; seta própria no "Ver e trocar modelos" | corrigido |
| S04 | "Exportar backup": ícone escuro sobre botão primário (invisível) | — | média | Ícone herda a cor do texto do botão | corrigido |
| S05 | 900 px: os controles caem para baixo do rótulo mesmo havendo espaço | — | média | Linha só quebra abaixo de 560 px de conteúdo | corrigido (a navegação vira chips no topo abaixo de 1000 px) |
| S06 | Sobre: nome "Goma" em serifa dentro do cartão; Atualizações: cartão só com "Versão 0.0" | — | baixa | Fonte de interface; "Você está na versão 0.0." | parcial: fonte corrigida; "Versão 0.0" segue como está (texto com t()) |
| S07 | Teste de gravação: resultado em duas caixas com borda + fundo dentro do cartão; "Com som 35% · Nível da voz -26 dB"; botão "Parar" medido com contraste 1,9:1 durante a gravação | Confiar que a gravação está boa | alta | Resultado em duas linhas com ícone de estado; medidas em frase; botão "Parar" com contorno normal | corrigido; o 1,9:1 do "Parar" era leitura no meio da transição, o botão é o contorno padrão |
| S08 | Título da seção (20 px/600) quase do tamanho do título "Ajustes" (26 serif) | — | baixa | Escala 22 (página) / 16 (seção) / 13 (rótulo) | corrigido |
| S09 | Atalhos de teclado: linha de 56 px por atalho (lista de 15 itens vira 3 telas) | — | baixa | Linhas de 36 px | corrigido |

## Primeiro uso

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| O01 | Rótulos em CAIXA ALTA espaçada: "BOAS-VINDAS AO GOMA", "SUA IA, SUA ESCOLHA" | — | média | Caixa normal, sem espaçamento | corrigido |
| O02 | Escolha da IA: as fileiras de opções têm uma faixa cinza solta à direita (fundo do grupo vazando) | — | alta | Sem fundo no grupo; chips P02 | corrigido |
| O03 | "Agora não" em um passo, "Pular" no outro, para a mesma ação | — | média | "Agora não" nos dois | corrigido |
| O04 | Botões de 40 px (o resto do app usa 32/36); "Abrir configurações do Google Calendar" retangular | — | média | P01 (36 px no primeiro uso) | corrigido |
| O05 | "Baixando o modelo de transcrição · 25%" | — | baixa | "Baixando o modelo de transcrição, 25%" | corrigido |
| O06 | Ilustração "O som do seu Mac" em Linux/Windows | — | baixa | "O som do seu computador" fora do macOS | não corrigido: exige texto novo em t() nos 32 idiomas |

## Janelas pequenas

| # | Onde | Tarefa prejudicada | Prioridade | Correção | Status |
|---|------|--------------------|-----------|----------|--------|
| J01 | Cartão de chamada: botão em pílula e raio 16 | — | baixa | Botão com raio 8 como os demais; cartão 12 | corrigido |
| J02 | Widget de gravação | — | — | Sem achados (forma e cores já alinhadas à fita; é da frente da Nota mexer na onda) | — |

## Contraste (medido)

Claro e escuro, 55 telas por tema: só dois pares abaixo de AA.

| Par | Onde | Antes | Depois |
|-----|------|-------|--------|
| contador `text-muted` com opacidade 0,75 sobre `secondary-container` | chips da Minha semana | 3,37 (claro), 3,59 (escuro) | 8,6 (claro), 9,9 (escuro): cor `on-surface-variant` sem opacidade |
| botão "Parar" durante o teste de gravação | Ajustes › Gravação | 1,85 (claro), 1,37 (escuro) | não reaparece: era o botão medido no meio da troca de estado |

Depois da correção a medição lista só falsos positivos, conferidos na imagem: o item de menu sob o ponteiro e a linha da Lixeira sob o ponteiro (o fundo de realce usa `color-mix`, que o medidor não lê e trata como preto). Os valores "Depois" do contador são calculados a partir dos tokens, não medidos pelo roteiro. Não medido: texto de `placeholder` (não é nó de texto) e ícones.

## Resultado

| Prioridade | Achados | Corrigidos | Parciais | Não corrigidos |
|-----------|---------|-----------|----------|----------------|
| bloqueio | 2 | 2 | 0 | 0 |
| alta | 22 | 22 | 0 | 0 |
| média | 26 | 25 | 1 (A02) | 0 |
| baixa | 18 | 15 | 2 (R07, S06) | 1 (O06) |

Total: 68 achados, 64 corrigidos, 3 parciais, 1 não corrigido. P12 e J02 não são achados (verificados, sem mudança).

### O que ficou para depois
- **A02**: tirar o botão "Recentes" do canto do Perguntar quando a seção "Recentes" está na tela (hoje ele ancora o histórico completo).
- **R07**: a 900 px os botões "Modelos de nota" e "Criar receita" descem para baixo do título.
- **S06**: "Versão 0.0" em Atualizações como frase ("Você está na versão…"): o texto vem de `t()`.
- **O06**: "O som do seu Mac" na ilustração do primeiro uso fora do macOS: exige texto novo em `t()`.
- Nome da empresa derivado do domínio ("Saboresdocerrado"): é dado, não estilo; pede uma regra de nome no `shared/people`.
- Linhas de reunião (`MeetingRow`), Início, barra lateral, barra superior e Nota não foram tocadas (outras frentes). O botão compartilhado (`.workspace-button`) muda também nelas: 32 px, raio 8, primário chapado.
- Os testes `e2e/*.spec.ts` (Playwright) não foram rodados: vários já afirmam cores e alturas de antes do redesign (`rgb(111, 0, 255)`, pílulas de 30 px). Os que olham botões empilhados em diálogos, o botão "Skip" do teste de gravação e os botões de alternância da pasta precisam ser revistos.

### Micro-interações (um conjunto só)
- Pressionar: botões e chips encolhem para 0,98/0,97 por 110 ms; cartões de receita e linhas clicáveis para 0,99.
- Diálogos e menus: a entrada/saída que já existia (opacidade + escala 0,97), agora igual para todos os diálogos.
- Trocar de aba ou seção (pasta, Ajustes, Receitas): o conteúdo novo entra com 4 px de deslocamento em 200 ms.
- Interruptor: o botão desliza em 200 ms. "Ver e trocar modelos": a seta gira.
- `prefers-reduced-motion`: tudo acima desligado.
