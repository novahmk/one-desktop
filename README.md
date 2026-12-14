# One para computador

App do [One](https://onedashboard.app) para Windows e Mac: o One numa janela própria, com ícone
e atalho, que abre com um clique.

**Para baixar, use o site: https://onedashboard.app/baixar**

## O que é

O app abre `https://onedashboard.app` numa janela só dele. As telas e os dados ficam no
servidor do One, então o app precisa de internet e recebe sozinho cada melhoria do One, sem
baixar de novo. Ele não guarda dados da sua empresa no computador além do login.

- Só abre o One. Links de outros sites abrem no seu navegador.
- Entrar com e-mail e senha funciona dentro do app. Entrar com Google abre o navegador (o
  Google não permite login dentro de apps) e volta para o app já com a conta aberta.
- Pode usar o microfone (áudios dos processos) e mostrar avisos. Câmera, localização e o
  resto ficam bloqueados.

## Instalar

**Windows 10 ou 11:** abra `One-Windows.exe`. Ele instala só para você (não pede
administrador), cria o atalho na área de trabalho e abre o One. Na primeira vez, o Windows
pode mostrar "O Windows protegeu o computador": clique em **Mais informações** e depois em
**Executar assim mesmo**.

**Mac (macOS 13 ou mais novo, chip Apple ou Intel):** abra `One-Mac.dmg` e arraste o One para
**Aplicativos**. Na primeira vez que abrir o One, o Mac avisa que não pôde verificar o app:
feche o aviso, abra **Ajustes do Sistema > Privacidade e Segurança**, clique em **Abrir Mesmo
Assim** no fim da página e confirme com a senha do Mac.

Esses avisos aparecem porque o app ainda não tem assinatura digital da Apple e da Microsoft.

## Para quem mantém o app

```bash
npm ci
npm start           # abre o app sem instalar
npm run dist:mac    # dist/One-Mac.dmg
npm run dist:win    # dist/One-Windows.exe (precisa de Windows)
```

Nova versão: suba `version` no `package.json`, faça o commit e envie a etiqueta `vX.Y.Z`
igual à versão. O GitHub gera os dois instaladores e publica em Releases; o site passa a
baixar a nova versão sozinho.

© One. Todos os direitos reservados.
