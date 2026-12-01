# Goma 0.5: direção de design

Leia junto com `goma-redesign-brief.md` (regras de engenharia, tokens, formato de commit). Onde este documento diverge, vale este.

## Para quem e para quê
O dono de uma agência passa o dia em chamadas com clientes. Ele abre o Goma para três coisas: **entrar e gravar** a próxima reunião, **confiar** que a gravação está boa, e **recuperar** o que foi decidido e o que ficou pendente com cada cliente. A ação principal de cada tela vem dessas três.

## A ideia: a reunião é uma fita
O Granola trata a reunião como um documento. O Goma trata como **tempo gravado**: uma fita que dá para ver, percorrer e ouvir. Esse é o único gesto ousado do design; todo o resto fica quieto e disciplinado em volta dele.

A fita aparece em três lugares, sempre com a mesma gramática visual (faixa fina, segmentos arredondados, cor por quem fala, marcador de "agora"):

1. **Fita da reunião (na nota).** Faixa horizontal no topo da reunião, da largura do texto: o tempo todo da gravação, com um trecho colorido para cada fala (uma cor estável por pessoa; "você" na cor primária). Passar o ponteiro mostra quem fala e o horário; clicar toca dali e rola a transcrição até a linha. Resultados da busca na transcrição aparecem como marcas na fita. Enquanto grava, a fita cresce ao vivo. Sem transcrição ainda: faixa neutra com a duração. Sem áudio: a fita some (nada de enfeite vazio).
2. **Linha do dia (no Início).** Em vez de "cartões + lista", o dia é uma linha vertical do tempo: reuniões passadas de hoje (com o que saiu delas: nº de decisões e tarefas, estado do processamento), o marcador **agora**, e as próximas (com Entrar e gravar na primeira). Dias anteriores continuam abaixo como histórico agrupado por dia, mais compacto. Sem agenda conectada: a linha mostra só o que foi gravado e um convite discreto para conectar.
3. **Barra de gravação.** Já usa a onda ao vivo; alinhar cores e forma com a fita.

## Sistema visual (mantém a marca, corrige a mão)
- **Cores:** ameixa `#553986` segue como primária, superfícies do kit. Novas cores só para **vozes** (6 tons de mesma luminosidade e croma, distintos também para daltônicos, com par claro/escuro): definir como tokens `--voz-1..6` em `goma-v5.css`. "Você" = primária.
- **Menos caixas.** Hoje quase tudo é cartão com borda. Regra nova: borda **ou** fundo, nunca os dois; listas são linhas com divisor fino, não cartões; cartão só para o que é um objeto destacável (próxima reunião, receita, aviso). Raio por hierarquia: 8 (controles), 12 (cartões), 20 (diálogos), pílula (chips e barras flutuantes).
- **Tipografia:** Noto Serif 700 só em título de página e título da nota. Interface na fonte de interface atual. Escala: 12 / 13 / 14 / 16 / 22 / 30. Números de tempo sempre `tabular-nums`. Rótulos de seção em caixa normal (nada de CAIXA ALTA espaçada).
- **Espaço:** ritmo de 4 px; 24 entre grupos, 12 dentro do grupo, 8 entre irmãos. Largura de leitura da nota 680–720 px.
- **Movimento:** só em resposta a ação (abrir, trocar aba, tocar um trecho) e no marcador de gravação. Respeitar `prefers-reduced-motion`.
- **Texto da interface:** verbo claro e a mesma palavra do começo ao fim ("Gravar" → "Gravando" → "Gravação salva"). Vazio é convite com uma ação; erro diz o que houve e o que fazer. Sem "·" encadeando metadados quando uma frase resolve.

## Critérios de aceite (toda frente)
- Dados reais longos: título de 90 caracteres, 12 participantes, reunião de 2 h com 400 falas, pasta com nome longo, lista vazia e lista com 200 itens.
- Larguras 900, 1100, 1280 e 1600 px, claro e escuro. Sem texto cortado, sem rolagem horizontal.
- Teclado: tudo alcançável, foco visível, a fita navegável por setas (com `role="slider"` ou lista de botões, o que couber).
- Contraste AA em texto; cores de voz nunca são o único sinal (nome no tooltip/legenda).
- Preservar funções, IPC e `data-testid`. Strings novas em tabelas `{ en, 'pt-BR' }`, sem `t()`.
- Olhar screenshots reais antes de dizer que ficou bom. Relatar o que foi verificado e o que não foi.
