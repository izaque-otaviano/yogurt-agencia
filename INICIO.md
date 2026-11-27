# Yogurt para reuniões de design · V8

## Rodar no iMac

Use um Mac com Apple Silicon, Node.js 24, pnpm 10.7.0, CMake e as
ferramentas de linha de comando do Xcode. Feche a versão anterior se estiver aberta.
Extraia este ZIP e abra o Terminal na pasta `yogurt-agencia-v8`.

```sh
pnpm install --frozen-lockfile
pnpm -C app native
YOGURT_USER_DATA="$HOME/Library/Application Support/Yogurt Agencia" pnpm dev
```

Esse comando usa o mesmo perfil indicado nas versões anteriores. Se você usou outro
caminho para seus dados, passe esse caminho em `YOGURT_USER_DATA`. Na primeira
execução em um perfil vazio, o Yogurt baixa os modelos de IA. O guia original
de compilação está em `docs/building.md`.

## Preparar uma atualização para o cliente

1. Abra a pasta do projeto e clique em **Gerar atualização**.
2. Revise a mensagem. O Yogurt reúne as aprovações vigentes e as tarefas
   concluídas, em andamento, por fazer ou que aguardam o cliente.
3. Edite o que precisar e clique em **Copiar para o WhatsApp**. Cole a
   mensagem na conversa com o cliente.

A atualização é montada localmente com os registros da pasta. Os prazos
aparecem quando foram cadastrados em tarefas que ainda estão abertas.
Use o mesmo perfil da V7 para manter as aprovações e as pendências.

## Registrar aprovações do projeto

1. Abra a nota de uma reunião finalizada e clique em **Registrar aprovação**.
2. Escolha a pasta do projeto e informe a **Tela ou entregável**, a **Versão**
   e quem aprovou. Ao salvar em outra pasta, a reunião também será adicionada.
3. Se a transcrição estiver disponível, busque e selecione a fala que confirma
   a aprovação. Você também pode vincular uma captura da mesma reunião.
4. Abra a pasta e clique em **Aprovações** para consultar o histórico.

Quando uma versão substituir outra, registre a decisão a partir da nota
correspondente e escolha o registro anterior no campo **Substitui uma
aprovação**. A nova versão aparece como **Vigente**. A antiga continua
consultável como **Substituída**, com a data da reunião e os links disponíveis.

O histórico entra no backup. Apagar uma reunião ou captura desativa o
respectivo link e mantém a aprovação registrada na pasta. Use o mesmo perfil
da V6 para manter reuniões e pendências.

## Acompanhar tarefas em Minha semana

Abra **Minha semana** no menu lateral. A tela reúne as pendências das pastas
do projeto em uma única lista. Você pode filtrar por projeto e responsável,
inclusive pelas tarefas sem responsável.

- **Atrasadas** mostra as tarefas em aberto com prazo anterior a hoje.
- **Hoje** reúne as que vencem no dia.
- **Até domingo** inclui o que vence hoje ou até o fim da semana atual.
- **Aguardando cliente** reúne as tarefas com esse status, mesmo se estiverem
  sem prazo. **Concluídas** serve para consultar ou reabrir tarefas.

Mude o status direto na lista. As alterações aparecem também na pasta do
projeto. Clique no nome da reunião para abrir o trecho de origem. Quando
a tarefa inclui uma imagem, use **Ver captura**.

Use o mesmo perfil da V5 para manter seu histórico e suas pendências.

## Revisar pendências sugeridas

Quando o resumo de uma reunião com transcrição termina, o Yogurt procura
compromissos na transcrição com a IA local. Abra **Sugestões de pendências**
na nota para revisar o resultado. Em uma reunião anterior, use **Sugerir
pendências** para iniciar a análise.

1. Confira a fala e o horário exibidos em cada sugestão.
2. Marque só as tarefas que devem ir para o projeto. Ao marcar, você pode
   corrigir o título, o responsável e o prazo.
3. Confira a pasta de destino e clique em **Salvar pendências selecionadas**.
   Se a reunião ainda não estiver nessa pasta, ela também será adicionada.
4. Abra **Pendências do projeto** na pasta. O link da tarefa vai até o trecho
   que originou a sugestão.

A data é preenchida quando o prazo dito pode ser convertido usando a data
da reunião. Com prazos ambíguos, o texto da fala aparece para você decidir.
As tarefas só são cadastradas após a revisão. Use o mesmo perfil da V4 para
manter modelos, ações, reuniões, pendências e capturas.

## Usar modelos e ações personalizáveis

- No menu da nota, abra **Gerar resumo** ou **Regenerar resumo**. Em **Modelo
  de resumo**, escolha **Briefing**, **Modelo de revisão de layout** ou
  **Entrega**. O campo de instrução permite acrescentar uma diretriz apenas
  para esse resumo. Confirme para gerar.
- Na nota, abra **Modelos e ações**. Em **Modelos de resumo**, clique em
  **Editar** para personalizar um modelo ou em **Novo modelo** para criar um.
- Em **Ações**, clique em **Nova ação**, dê um nome e escreva as instruções.
  Em uma nota com conteúdo, clique em **Executar** ao lado da ação para usar
  esse texto com as notas e a transcrição da reunião aberta.
- A V4 inclui **Rascunho de ticket**, **Materiais do cliente** e **Checklist
  de entrega**, além dos atalhos de Figma e WhatsApp. Você pode editar e
  copiar cada resultado na janela de rascunho.
- Recursos personalizados ficam no perfil local e entram no backup.
  **Restaurar padrão** repõe o nome e as instruções originais de um item nativo.

## Capturar a janela durante uma reunião

1. Na nota da reunião, com a gravação em andamento, clique em **Capturar janela**.
2. Escolha a janela que contém o layout apresentado. Se o macOS pedir permissão,
   permita a captura de tela para o Yogurt nos Ajustes do Sistema e tente de novo.
3. Confirme em **Capturar janela** para salvar a imagem e seu horário na reunião.
   Use **Capturas** para abrir as imagens. **Abrir na transcrição** vai até o
   momento da captura.
4. Em **Pendências do projeto**, abra ou crie uma pendência, escolha a **Reunião
   de origem** e use **Vincular captura**. Se quiser apontar para uma fala
   diferente do horário da imagem, selecione também o **Trecho da transcrição**.
5. Use **Ver captura** na pendência para conferir o layout referenciado.

As imagens ficam no perfil local do Yogurt e entram no backup do aplicativo.
Excluir uma imagem em **Capturas** remove o vínculo com as pendências e mantém
as tarefas cadastradas. A captura de novas imagens nesta versão é voltada para macOS.

## Acompanhar as pendências de um projeto

1. Crie uma pasta por projeto, por exemplo **Morifarma**, e adicione as
   reuniões desse projeto à pasta.
2. Abra **Pendências do projeto** na pasta e clique em **Nova pendência**.
3. Digite o ajuste. Se já estiverem definidos, preencha responsável e prazo.
4. Para ligar ao que foi dito, escolha a reunião de origem. Você pode buscar
   uma fala na transcrição e escolher seu trecho. O link no painel abre a
   nota ou vai direto para o tempo escolhido.
5. Atualize o status entre **Em aberto**, **Em andamento**, **Aguardando
   cliente** e **Concluída**. Clique em **Editar** para corrigir os detalhes.

As pendências são cadastradas manualmente e entram no backup do Yogurt.

## Preparar a próxima reunião

Abra um evento futuro na Agenda e clique em **Preparar reunião**. Se a nota
do evento já estiver em uma única pasta, ela vem selecionada. Caso contrário,
escolha a pasta do projeto. Você também pode abrir a preparação pela própria
pasta, sem precisar de um evento na Agenda.

A preparação mostra tarefas em aberto e reúne aprovações registradas nos
resumos das três reuniões anteriores mais recentes da pasta. Pendências com
status **Aguardando cliente** aparecem como pontos para confirmar na call.
Para registrar aprovações em uma reunião de design, use a seção **Aprovações**
do modelo da V1.

## Recursos mantidos da V1

- Use **Modelo de revisão de layout** para registrar aprovações, ajustes
  e pendências do cliente.
- Acima das abas da reunião, clique em **Checklist para o Figma** ou
  **Retorno para o WhatsApp**. Revise e copie o rascunho.
- Para reuniões em português, ative o modo multilíngue nas opções de idioma
  falado.

O pacote contém o código-fonte. A base é o commit `69510abe3a5b4abeac5402353b400965c060057e` de
[FrigadeHQ/yogurt](https://github.com/FrigadeHQ/yogurt). A licença está em
`LICENSE`.
