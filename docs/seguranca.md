# Segurança do repositório e das versões

Este guia explica três ajustes que só a pessoa dona do repositório no GitHub pode fazer. O código já está pronto
para eles. Sem esses ajustes, o GitHub não aplica as proteções.

## 1. Aprovar cada versão antes de publicar (environment `publicar`)

O job `publish` de `.github/workflows/publicar-versao.yml` usa o environment `publicar`. É esse job que cria o
release no GitHub, e as cópias do Goma no Windows baixam e instalam o que sai dali. Quando o environment tem
revisores obrigatórios, o GitHub pausa o job e só cria o release depois que alguém aprova.

Se o environment ainda não existir, o GitHub cria um sem nenhuma proteção na primeira execução. Por isso vale
configurá-lo antes:

1. No repositório, abra **Settings → Environments**.
2. Clique em **New environment**, digite `publicar` (exatamente assim, em minúsculas) e confirme. Se ele já
   aparecer na lista, clique no nome dele.
3. Marque **Required reviewers** e adicione você mesmo (e quem mais puder aprovar versões). São até 6 pessoas ou
   times, e basta uma aprovação.
4. Opcional: marque **Prevent self-review** para que quem disparou a publicação não aprove a própria versão. Isso
   só faz sentido se houver outra pessoa entre os revisores.
5. Em **Deployment branches and tags**, escolha **Selected branches and tags** e adicione a regra `main`, para que
   só o `main` possa publicar.
6. Clique em **Save protection rules**.

A partir daí, cada execução de "Publicar versão" compila o Mac e o Windows normalmente e para em "Waiting for
review" antes do `publish`. Para seguir, abra a execução em **Actions** e clique em **Review deployments →
publicar → Approve and deploy**. Se ninguém aprovar em 30 dias, a execução é cancelada.

Para guardar segredos usados só na publicação, cadastre-os em **Settings → Environments → publicar →
Environment secrets**. Assim só o job aprovado consegue lê-los.

## 2. Proteger a branch `main`

Um push no `main` que muda a versão em `app/package.json` dispara uma publicação. Por isso, mudanças no `main` só
devem entrar por pull request revisado.

1. Abra **Settings → Rules → Rulesets → New ruleset → New branch ruleset**. Em repositórios antigos, o caminho
   equivalente é **Settings → Branches → Add branch protection rule**.
2. Dê um nome (por exemplo "main protegida"), deixe **Enforcement status** em **Active** e, em **Target
   branches**, use **Add target → Include default branch**.
3. Ative estas regras:
   - **Restrict deletions** (ninguém apaga o `main`).
   - **Block force pushes** (ninguém reescreve o histórico).
   - **Require a pull request before merging**, com pelo menos 1 aprovação. Ative também **Dismiss stale pull
     request approvals when new commits are pushed**.
   - **Require status checks to pass** e escolha os checks do `ci.yml` que precisam passar.
   - Opcional: **Require signed commits**.
4. Em **Bypass list**, não coloque ninguém. Se você trabalha sozinho e precisa fazer merge sem um segundo revisor,
   adicione só o seu usuário, com o modo **For pull requests only**.
5. Clique em **Create**.

## 3. Ativar a verificação em duas etapas (2FA)

Quem tem acesso de escrita ao repositório pode publicar uma versão, então essa conta precisa estar protegida.

1. No GitHub, abra a foto do perfil → **Settings → Password and authentication**.
2. Em **Two-factor authentication**, clique em **Enable two-factor authentication**.
3. Prefira uma **passkey** ou uma **chave de segurança** (como uma YubiKey), ou então um app autenticador (1Password,
   Authy, Google Authenticator). Evite SMS.
4. Baixe os **recovery codes** e guarde-os fora do computador, num gerenciador de senhas por exemplo.

Se o repositório passar para uma organização, você também pode exigir 2FA de todos os membros em **Organization
settings → Authentication security → Require two-factor authentication**.

## O que o código já faz

- As GitHub Actions estão fixadas por SHA completo do commit, com a versão num comentário (`# v4.4.0`). Assim,
  ninguém consegue mudar uma action trocando a tag dela. Para atualizar, troque o SHA e o comentário juntos.
- O workflow começa com `permissions: contents: read`. Só o `publish` recebe `contents: write`.

## Sincronização entre computadores: o que um arquivo do Drive pode fazer

Os arquivos da pasta do Goma no Drive são lacrados com a chave da conta (XChaCha20-Poly1305, `cloud/envelope.ts`), e
o lacre inclui o nome do arquivo. Quem só tem a conta Google (ou o próprio Google) não consegue ler, alterar nem
trocar um arquivo por outro: o Goma confere o lacre antes de usar qualquer byte. Mesmo assim, o que chega é tratado
como não confiável, porque outro computador da mesma conta pode estar com defeito ou comprometido
(`cloud/syncData.ts`, `cleanMeeting` e `cleanFolder`; testes em `app/test/cloudSyncHardening.test.ts`):

- Um arquivo só muda a reunião (ou pasta) do próprio nome. O id que vem dentro dele é ignorado.
- Ids precisam ser UUIDs. Gravações só entram com trilha `me` ou `them`, formato `ogg` ou `m4a`, o nome exato
  `gs1-a-<id>-<trilha>.<formato>` e o hash que o pacote declara. Nada é escrito fora da pasta da reunião.
- Há limites de tamanho: 32 MB por pacote lacrado, 128 MB depois de descompactado, 200 MB por gravação (conferido
  pelo tamanho que o Drive informa, antes de baixar, e de novo durante o download). Também há limite de linhas,
  pastas e tarefas por pacote.
- Um pacote fora do formato é recusado inteiro e o resto da sincronização continua.
- As colunas que só valem neste computador (fila de transcrição, sugestões) nunca vêm de fora. O mesmo vale para a
  captura de tela de uma tarefa.
- Uma exclusão vinda de outro computador só manda a reunião para a Lixeira, e os 30 dias contam a partir da chegada
  aqui. A data que o pacote traz não é usada, então nada de fora faz a Lixeira apagar algo na hora.
- Mudanças datadas mais de 24 horas no futuro são recusadas.

Limites conhecidos, que são decisões de produto e não foram mudados:

- Quem tem a chave da conta pode substituir o conteúdo de uma reunião (a mudança mais nova vence). O resumo e as
  notas que perdem ficam nas versões anteriores, mas a transcrição substituída não é guardada.
- A exclusão de uma pasta em outro computador apaga a pasta e as tarefas dela aqui. As reuniões ficam. Não existe
  Lixeira de pastas.
- Se um arquivo não abre com a chave, a sincronização pausa com o aviso de chave. Quem tem acesso de escrita ao Drive
  consegue, portanto, pausar a sincronização (mas não ler nem alterar dados).
- Quem controla a pasta do Drive pode devolver uma versão antiga de um arquivo. Computadores que já viram a versão
  nova ignoram a antiga. Um computador recém-conectado não tem como saber.

## Rascunhos em Gmail, e-mail e WhatsApp

O link é montado no processo principal a partir da reunião (`shared/draftSend.ts`). A janela informa só o tipo, a
reunião e o texto. Antes de abrir, o link passa por `isAllowedDraftUrl`, que aceita apenas
`https://mail.google.com/mail/?view=cm…`, `https://wa.me/?text=…` e `mailto:` com destinatários que são endereços
simples e somente os campos `subject` e `body`. Um link com `cc`, `bcc`, `attach` ou campo repetido é recusado. O
assunto é sempre uma linha só, sem caracteres de controle.

## Dependências com aviso de segurança adiado

Resultado de `pnpm audit --prod` em 2026-12-01: dois avisos, ambos dentro do `node-llama-cpp` 3.22.1.

| Pacote | Aviso | Versão corrigida | Publicada em |
| --- | --- | --- | --- |
| `cross-spawn` 7.0.6 | GHSA-ghv9-86vm-4v8m (crítico): injeção de comando no Windows ao executar arquivos `.bat`/`.cmd` | 7.1.0 ou mais nova | 7.1.1 em 2026-11-28, 7.1.2 em 2026-11-29 |
| `tar` 7.5.22 (via `cmake-js`) | GHSA-25mm-r35j-6hgm (alto): extração síncrona que não termina depois de uma entrada com erro | 8.0.0 ou mais nova | 8.0.0 em 2026-11-28, 8.0.4 em 2026-11-30 |

Não forçamos essas versões com `overrides` agora. As correções têm poucos dias, e uma versão recém-publicada de um
pacote tão usado é justamente o que um ataque à cadeia de dependências troca. O `tar` 8 é ainda uma versão maior, e o
`cmake-js` pede `^7.5.6`.

O adiamento é aceitável porque, no aplicativo, esse código não roda. Conferido no código do `node-llama-cpp` 3.22.1:

- O `cross-spawn` só é importado por `dist/utils/spawnCommand.js`. Quem chama `spawnCommand` é a compilação do
  llama.cpp a partir do código-fonte (`bindings/utils/compileLLamaCpp.js`, `utils/cmake.js`) e a linha de comando do
  pacote (`cli/utils/isRunningUnderRosetta.js`, usado no `postinstall` e no `inspect gpu`).
- O `tar` entra pelo `cmake-js`, usado só nessa mesma compilação.
- Dentro do Electron a compilação fica desligada: `dist/bindings/getLlama.js` define
  `defaultBuildOption = runningInElectron ? "never" : "auto"`, e o Goma chama `getLlama` sem a opção `build`
  (`app/src/engine/llm.ts`). O aplicativo empacotado usa só os binários prontos.

O caminho continua existindo em máquinas de desenvolvimento e no CI: `pnpm install` (postinstall) e testes do motor
fora do Electron, onde o padrão é `auto`. Ali os argumentos são fixos ou caminhos da própria máquina.

Quando rever: assim que as versões corrigidas tiverem ao menos duas semanas, ou quando o `node-llama-cpp` publicar uma
versão que já dependa delas. Na hora, rode `pnpm audit --prod`, e prefira atualizar o `node-llama-cpp` (refazendo o
patch em `patches/`) a acrescentar `overrides`.
