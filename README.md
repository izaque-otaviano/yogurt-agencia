# Goma

O Goma é um app de desktop para registrar reuniões de design com clientes. Ele grava o microfone e o áudio da chamada, transcreve e escreve o resumo no seu computador, sem bot na chamada e sem enviar o áudio para servidores. Também guarda aprovações, tarefas por cliente e monta atualizações para enviar pelo WhatsApp.

## Instalar

Baixe o instalador na página de [Releases](https://github.com/izaque-otaviano/yogurt-agencia/releases/latest).

**Windows (10 versão 2004 ou mais novo, 64 bits)**

1. Baixe `Goma-windows-x64.exe`.
2. Abra o arquivo. O instalador não é assinado, então o Windows pode mostrar um aviso: clique em **Mais informações** e depois em **Executar assim mesmo**.
3. Siga o instalador. Na primeira abertura, o Goma baixa os modelos de IA (alguns GB; é preciso internet só nessa etapa).

**Mac (Apple Silicon, macOS 14.4 ou mais novo)**

1. Baixe `Goma-mac-arm64.dmg`, abra e arraste o Goma para **Aplicativos**.
2. Na primeira vez, clique com o botão direito no app, escolha **Abrir** e confirme (o app não tem assinatura da Apple).
3. Permita o microfone e a gravação de áudio do sistema quando o Goma pedir.

Cada computador precisa de pelo menos 8 GB de memória.

## Atualizar

- **Windows:** em **Ajustes → Atualizações**, use **Procurar atualizações**. O Goma baixa a nova versão e instala ao reiniciar.
- **Mac:** o app avisa quando há versão nova. Baixe o `.dmg` novamente e substitua o app em Aplicativos. Seus dados são mantidos.

Reuniões, gravações e ajustes ficam em `%APPDATA%\Goma` (Windows) ou `~/Library/Application Support/Goma` (Mac) e não são apagados ao atualizar.

## Gerar o instalador pelo GitHub Actions

Não é preciso compilar nada no seu computador.

1. No GitHub, abra **Actions**.
2. Escolha **Publicar versão** e clique em **Run workflow**. Informe o número da versão (por exemplo `0.4.0`) e, se quiser, o que mudou.
3. Aguarde o fim. O fluxo compila o Mac e o Windows e cria a versão em **Releases** com o `.dmg` e o `.exe`.

Para só testar, rode **Windows: build de teste** ou **Mac: build de teste**; o instalador fica como artefato da execução. O fluxo também roda sozinho quando a versão em `app/package.json` muda no ramo `main`.

## Mais documentação

- [Ajuda e privacidade](docs/README.md)
- [Rodar e compilar localmente](docs/building.md)
- [Primeiros passos e rotina de trabalho](INICIO.md)

## Créditos e licença

Baseado no projeto de código aberto Yogurt, licença MIT, © Frigade. Veja a [licença](LICENSE) e os [avisos de terceiros](THIRD_PARTY_NOTICES.md).
