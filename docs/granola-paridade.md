# Yogurt Agência: comparação com o Granola

Auditoria feita a partir de 37 telas do Granola (Windows, 28/11/2026), cruzadas com o código do Yogurt Agência.

## Já existia antes desta rodada
- Home com próximas reuniões e histórico; entrar no Meet/Zoom pelo evento.
- Captura do microfone e do áudio da chamada sem extensão e sem bot (helpers nativos em `app/native`).
- Detecção de chamada com convite para gravar; indicador flutuante; pausar, retomar, encerrar; parar quando a chamada acaba.
- Uma nota por evento (sem duplicar); editor com salvamento automático, participantes, pastas e link da chamada.
- Transcrição com horários e falantes (nomes vindos do Meet, Zoom e Teams).
- Resumo que junta a transcrição e as anotações; recuperação após travamento; aviso de microfone desconectado.
- Modelos locais com download e progresso; Groq e APIs compatíveis com OpenAI, separados por transcrição e resumo; chaves no cofre do sistema.
- Idioma da fala separado do idioma do resumo; vocabulário personalizado.
- Templates (Briefing, Revisão de layout, Entrega); chat por reunião, pasta e histórico, com fontes; Ctrl+K; lixeira.
- Brief antes da reunião; MCP local com acesso controlado; importação de áudio; backup.

## Novo nesta rodada
| Recurso | Onde |
|---|---|
| Versões anteriores do resumo (até 20 por reunião), com restaurar | Nota → menu "…" → Versões anteriores do resumo |
| Exportar em TXT e JSON | Nota → Compartilhar |
| Favoritos | Estrela na nota e no menu da reunião; página Favoritos |
| Pessoas e Empresas com histórico de reuniões e tarefas | Barra lateral → Pessoas / Empresas |
| Perguntar restrito a uma pessoa ou empresa | Botão nas páginas de pessoa e empresa |
| Receitas com descrição, escopo (uma ou várias reuniões) e "Testar receita" | Nota → Gerar texto → Modelos e receitas |
| Receitas prontas: briefing, ajustes, decisões, tarefas, mudanças de escopo, follow-up, WhatsApp, resumo da semana, pendências | idem |
| Templates Kickoff e Reunião com cliente | idem |
| Meu contexto (usado nos resumos e no Perguntar, nunca citado como fonte) | Ajustes → Meu contexto |
| Aviso antes das reuniões (desligado, 1, 5 ou 10 min) | Ajustes → Geral |
| Escolher quais agendas do Google aparecem | Ajustes → Calendários |
| xAI (Grok) para resumo e chat | Ajustes → Modelos de IA |

## Bloqueado ou não feito (e por quê)
- **Gmail, Notion, Slack, criar eventos:** cada um precisa de um app registrado no serviço, e o Gmail exige revisão do Google para criar rascunhos. Não há botões de enfeite.
- **Compartilhados comigo, espaços, membros:** precisam de um servidor com contas e permissões; o app só tem o Google Drive do usuário.
- **Digitação por voz:** possível com a IA local; fica para a próxima rodada.
- **Captura de tela compartilhada:** só no Mac (já existia).
- **xAI para transcrição:** a xAI não oferece transcrição compatível; usar Local ou Groq.
- **"Entrar e gravar" na notificação:** só no Mac; no Windows o clique abre a nota.
- **Analytics, planos, indicações:** não se aplicam a um app de uso próprio.

## Não testado
Os testes automáticos (vitest) e uma abertura real do app em modo de teste (`app/e2e/agencia-telas.mjs`) cobrem as telas. Não foram testados de ponta a ponta: notificações reais do sistema, a lista de agendas de uma conta Google real e chamadas reais à xAI.

## Como rodar
```bash
pnpm install
pnpm -C app exec electron-vite build
xvfb-run -a node app/e2e/agencia-telas.mjs /tmp/telas   # prints das telas novas (Linux)
pnpm -C app exec vitest run                             # testes
```
