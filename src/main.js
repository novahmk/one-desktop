// App de computador do One: uma janela própria que abre https://onedashboard.app.
// As telas e os dados continuam no servidor (o app precisa de internet e se atualiza sozinho
// a cada publicação). O app só dá ícone, janela, menus e o login com Google pelo navegador.
"use strict";

const { app, BrowserWindow, Menu, session, shell } = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// Para testar contra outro endereço: ONE_ENDERECO=http://localhost:3000 npm start
// (só fora do app empacotado; o instalador sempre abre o endereço oficial).
const ENDERECO = (!app.isPackaged && process.env.ONE_ENDERECO) || "https://onedashboard.app";
const ORIGEM = new URL(ENDERECO).origin;
const PROTOCOLO = "one";
const LOGIN_VALE_MS = 10 * 60_000;

/** @type {BrowserWindow | null} */
let janela = null;
/** Login com Google em andamento no navegador: só o app sabe o verificador. */
let loginPendente = null;
/** Link one:// que chegou antes de a janela existir. */
let linkGuardado = null;

function doNossoSite(url) {
  try {
    return new URL(url).origin === ORIGEM;
  } catch {
    return false;
  }
}

/** Links de outros sites abrem no navegador padrão, nunca dentro do app. */
function abrirNoNavegador(url) {
  try {
    const u = new URL(url);
    if (["https:", "http:", "mailto:", "tel:"].includes(u.protocol))
      void shell.openExternal(u.href);
  } catch {
    // endereço inválido: ignora
  }
}

// As páginas locais (sem conexão, continue no navegador) vão como data:, não como file://:
// a trava grantFileProtocolExtraPrivileges desliga o file:// dentro do pacote, de propósito.
function paginaLocal(nome) {
  const html = fs.readFileSync(path.join(__dirname, nome), "utf8");
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

// ---------------------------------------------------------------------------------------------
// Login com Google: o Google não deixa entrar dentro de apps, então o app abre o navegador.
// O app sorteia um verificador e manda só o "desafio" (o hash dele). Depois do login, o
// navegador chama one://entrar?c=CÓDIGO; o app abre /api/sessao/app-entrar com o código e o
// verificador, e a sessão nasce aqui dentro. Um código sem o verificador não serve para nada.

function comecarLoginGoogle(urlDoBotao) {
  const verificador = crypto.randomBytes(32).toString("base64url");
  const desafio = crypto.createHash("sha256").update(verificador).digest("base64url");
  // No app, "/" é o site de apresentação: depois do login, a pessoa vai para o painel.
  const pedida = new URL(urlDoBotao).searchParams.get("volta");
  const volta = pedida && pedida !== "/" ? pedida : "/painel";
  loginPendente = { verificador, volta, criadoEm: Date.now() };
  const destino = new URL("/api/sessao/google", ORIGEM);
  destino.searchParams.set("volta", volta);
  destino.searchParams.set("app", desafio);
  void shell.openExternal(destino.href);
  if (janela) void janela.loadURL(paginaLocal("aguardando.html"));
}

function receberLink(link) {
  let u;
  try {
    u = new URL(link);
  } catch {
    return;
  }
  if (u.protocol !== `${PROTOCOLO}:`) return;
  if (!janela) {
    linkGuardado = link;
    return;
  }
  mostrarJanela();
  const acao = u.hostname || u.pathname.replace(/^\/+/, "");
  const codigo = u.searchParams.get("c") || "";
  const pendente = loginPendente;
  loginPendente = null;
  // Só aceita o código de um login que este app começou há pouco. Qualquer outro link one://
  // (de um site, de um e-mail) apenas traz o app para a frente.
  if (
    acao !== "entrar" ||
    !pendente ||
    Date.now() - pendente.criadoEm > LOGIN_VALE_MS ||
    !/^[A-Za-z0-9_-]{20,100}$/.test(codigo)
  ) {
    if (pendente) void janela.loadURL(`${ORIGEM}/auth`);
    return;
  }
  const destino = new URL("/api/sessao/app-entrar", ORIGEM);
  destino.search = new URLSearchParams({
    c: codigo,
    v: pendente.verificador,
    volta: pendente.volta,
  }).toString();
  void janela.loadURL(destino.href);
}

// ---------------------------------------------------------------------------------------------
// Janela

function tratarNavegacao(evento, url) {
  if (doNossoSite(url)) {
    if (new URL(url).pathname === "/api/sessao/google") {
      evento.preventDefault();
      comecarLoginGoogle(url);
    }
    return;
  }
  evento.preventDefault();
  abrirNoNavegador(url);
}

function menuDeContexto(conteudo, params) {
  const itens = [];
  if (params.isEditable) {
    itens.push(
      { label: "Recortar", role: "cut", enabled: params.editFlags.canCut },
      { label: "Copiar", role: "copy", enabled: params.editFlags.canCopy },
      { label: "Colar", role: "paste", enabled: params.editFlags.canPaste },
      { type: "separator" },
      { label: "Selecionar tudo", role: "selectAll" },
    );
  } else if (params.selectionText) {
    itens.push({ label: "Copiar", role: "copy" });
  }
  if (params.linkURL && !doNossoSite(params.linkURL)) {
    if (itens.length) itens.push({ type: "separator" });
    itens.push({ label: "Abrir link no navegador", click: () => abrirNoNavegador(params.linkURL) });
  }
  if (itens.length)
    Menu.buildFromTemplate(itens).popup({ window: BrowserWindow.fromWebContents(conteudo) });
}

function protegerConteudo(conteudo) {
  conteudo.on("will-navigate", tratarNavegacao);
  conteudo.on("will-redirect", (evento, url) => {
    if (!doNossoSite(url)) {
      evento.preventDefault();
      abrirNoNavegador(url);
    }
  });
  conteudo.setWindowOpenHandler(({ url }) => {
    // PDFs e relatórios gerados na própria página.
    if (url === "about:blank" || url.startsWith("blob:")) return { action: "allow" };
    if (doNossoSite(url)) {
      if (new URL(url).pathname === "/api/sessao/google") {
        comecarLoginGoogle(url);
        return { action: "deny" };
      }
      return {
        action: "allow",
        overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: "#ffffff" },
      };
    }
    abrirNoNavegador(url);
    return { action: "deny" };
  });
  conteudo.on("context-menu", (_evento, params) => menuDeContexto(conteudo, params));
}

function mostrarJanela() {
  if (!janela) return;
  if (janela.isMinimized()) janela.restore();
  janela.show();
  janela.focus();
}

function criarJanela() {
  janela = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    title: "One",
    backgroundColor: "#0B102A",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: true,
    },
  });
  janela.once("ready-to-show", () => janela && janela.show());
  janela.on("closed", () => {
    janela = null;
  });

  const conteudo = janela.webContents;
  conteudo.on("did-fail-load", (_evento, codigo, _descricao, url, principal) => {
    // -3 é "cancelado" (ex.: uma navegação substituiu outra): não é falta de internet.
    if (!principal || codigo === -3 || !doNossoSite(url)) return;
    void janela.loadURL(paginaLocal("offline.html"));
  });

  void janela.loadURL(`${ORIGEM}/painel`);
  if (linkGuardado) {
    const link = linkGuardado;
    linkGuardado = null;
    conteudo.once("did-finish-load", () => receberLink(link));
  }
}

function montarMenu() {
  const mac = process.platform === "darwin";
  const modelo = [
    ...(mac
      ? [
          {
            label: "One",
            submenu: [
              { label: "Sobre o One", role: "about" },
              { type: "separator" },
              { label: "Ocultar o One", role: "hide" },
              { label: "Ocultar os outros", role: "hideOthers" },
              { label: "Mostrar tudo", role: "unhide" },
              { type: "separator" },
              { label: "Sair do One", role: "quit" },
            ],
          },
        ]
      : [{ label: "Arquivo", submenu: [{ label: "Sair", role: "quit" }] }]),
    {
      label: "Editar",
      submenu: [
        { label: "Desfazer", role: "undo" },
        { label: "Refazer", role: "redo" },
        { type: "separator" },
        { label: "Recortar", role: "cut" },
        { label: "Copiar", role: "copy" },
        { label: "Colar", role: "paste" },
        { label: "Selecionar tudo", role: "selectAll" },
      ],
    },
    {
      label: "Exibir",
      submenu: [
        { label: "Recarregar", role: "reload" },
        {
          label: "Ir para o início",
          accelerator: "CmdOrCtrl+Shift+H",
          click: () => janela && void janela.loadURL(`${ORIGEM}/painel`),
        },
        { type: "separator" },
        { label: "Tamanho normal", role: "resetZoom" },
        { label: "Aumentar", role: "zoomIn" },
        { label: "Diminuir", role: "zoomOut" },
        { type: "separator" },
        { label: "Tela cheia", role: "togglefullscreen" },
        ...(app.isPackaged
          ? []
          : [{ label: "Ferramentas de desenvolvedor", role: "toggleDevTools" }]),
      ],
    },
    {
      label: "Janela",
      submenu: [
        { label: "Minimizar", role: "minimize" },
        { label: "Fechar", role: "close" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(modelo));
}

// Microfone (áudios dos processos) e avisos, só para o One. Câmera, localização e o resto: não.
function configurarPermissoes() {
  const ses = session.defaultSession;
  const permitida = (permissao, origem, tipos) => {
    if (!doNossoSite(origem)) return false;
    if (permissao === "media") return !tipos || tipos.every((t) => t === "audio");
    return ["notifications", "clipboard-sanitized-write", "fullscreen"].includes(permissao);
  };
  ses.setPermissionRequestHandler((conteudo, permissao, responder, detalhes) => {
    responder(
      permitida(permissao, detalhes.requestingUrl || conteudo.getURL(), detalhes.mediaTypes),
    );
  });
  ses.setPermissionCheckHandler((_conteudo, permissao, origem, detalhes) =>
    permitida(permissao, origem, detalhes && detalhes.mediaType ? [detalhes.mediaType] : undefined),
  );
  // Arquivos baixados vão para Downloads, com a janela de "Salvar como".
  ses.on("will-download", (_evento, item) => {
    item.setSaveDialogOptions({
      defaultPath: path.join(app.getPath("downloads"), item.getFilename()),
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Início

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Windows: o link one:// chega como argumento, na primeira abertura ou numa segunda.
  const linkNoArgumento = (argv) => argv.find((a) => a.startsWith(`${PROTOCOLO}://`));
  app.on("second-instance", (_evento, argv) => {
    const link = linkNoArgumento(argv);
    if (link) receberLink(link);
    else mostrarJanela();
  });
  // Mac: o link one:// chega por este evento, às vezes antes de o app estar pronto.
  app.on("open-url", (evento, link) => {
    evento.preventDefault();
    if (app.isReady() && janela) {
      receberLink(link);
    } else {
      linkGuardado = link;
      // App aberto, mas com a janela fechada (comum no Mac): abre uma nova para receber o link.
      if (app.isReady()) criarJanela();
    }
  });

  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOLO, process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient(PROTOCOLO);
  }

  app.on("web-contents-created", (_evento, conteudo) => {
    conteudo.on("will-attach-webview", (e) => e.preventDefault());
    protegerConteudo(conteudo);
  });

  app.whenReady().then(() => {
    app.setAboutPanelOptions({
      applicationName: "One",
      copyright: "Gestão e performance do seu time",
    });
    montarMenu();
    configurarPermissoes();
    const link = linkNoArgumento(process.argv);
    if (link) linkGuardado = link;
    criarJanela();
    app.on("activate", () => {
      if (!janela) criarJanela();
      else mostrarJanela();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
