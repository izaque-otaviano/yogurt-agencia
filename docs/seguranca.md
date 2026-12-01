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
