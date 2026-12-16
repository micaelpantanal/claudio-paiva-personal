/* Dados da gestão: planos, clientes, mensalidades e ajustes.

   Dois modos:
   - "firebase": dados no Cloud Firestore, com login Google (uso real)
   - "demo": dados de exemplo salvos só neste navegador (enquanto o Firebase não está configurado,
     ou abrindo o endereço com ?demo)

   Valores em centavos (número inteiro). Datas em texto "AAAA-MM-DD"; meses em "AAAA-MM". */

import { firebaseConfig } from "./firebase-config.js";
import * as U from "./util.js";

const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/12.6.0";
const COLECOES = ["planos", "clientes", "mensalidades"];
const CHAVE_DEMO = "cp-gestao-demo-v1";

export const FORMAS = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão" };
export const OBJETIVOS = ["Emagrecimento", "Hipertrofia", "Condicionamento", "Saúde e qualidade de vida", "Performance esportiva", "Reabilitação"];
export const ORIGENS = ["Site", "Instagram", "Indicação", "WhatsApp", "Academia", "Outro"];
export const MOTIVOS_SAIDA = ["Financeiro", "Falta de tempo", "Mudou de cidade", "Lesão ou saúde", "Atingiu o objetivo", "Foi para outro profissional", "Viagem"];

export const PLANOS_PADRAO = [
  { id: "presencial", nome: "Acompanhamento Presencial", tipo: "presencial", preco: null, precoVariavel: true, medalha: "azul", ativo: true, ordem: 1 },
  { id: "silver", nome: "Silver Starter", tipo: "online", preco: 14000, precoVariavel: false, medalha: "prata", ativo: true, ordem: 2 },
  { id: "gold", nome: "Gold Premium", tipo: "online", preco: 30000, precoVariavel: false, medalha: "ouro", ativo: true, ordem: 3 },
];

export const CONFIG_PADRAO = {
  assinatura: "Claudio Paiva",
  chavePix: "",
  cidadePix: "Rio de Janeiro",
  ultimoBackupEm: null,
  msgLembrete:
    "Olá, {nome}! Tudo bem?\n" +
    "Passando para lembrar da mensalidade do plano {plano} referente a {mes}: {valor}, com vencimento em {vencimento}.\n" +
    "Chave Pix: {pix}\n" +
    "Qualquer dúvida, é só me chamar!\n" +
    "{assinatura}",
  msgAtraso:
    "Olá, {nome}! Tudo bem?\n" +
    "A mensalidade do plano {plano} referente a {mes} ({valor}), que venceu em {vencimento}, ainda está em aberto.\n" +
    "Chave Pix: {pix}\n" +
    "Se já pagou, me manda o comprovante, por favor. Obrigado!\n" +
    "{assinatura}",
};

export const state = {
  modo: null, // "firebase" | "demo"
  usuario: null, // { nome, email, foto }
  pronto: false, // primeira leitura dos dados terminou
  erro: null,
  configExiste: false,
  planos: new Map(),
  clientes: new Map(),
  mensalidades: new Map(),
  config: { ...CONFIG_PADRAO },
};

/* ---------- Avisos de mudança (a tela redesenha) ---------- */
const ouvintes = new Set();
let avisoPendente = false;
export const aoMudar = (fn) => ouvintes.add(fn);
function avisar() {
  if (avisoPendente) return;
  avisoPendente = true;
  queueMicrotask(() => {
    avisoPendente = false;
    ouvintes.forEach((fn) => fn());
  });
}

let aoErroGravar = (e) => console.error(e);
export const quandoErroGravar = (fn) => (aoErroGravar = fn);

let backend = null;
let sincronizado = false; // dados já vieram do servidor (não só do cache do aparelho)

export const modoDemo = () => !firebaseConfig?.apiKey || new URLSearchParams(location.search).has("demo");

function limparDados() {
  for (const col of COLECOES) state[col] = new Map();
  state.config = { ...CONFIG_PADRAO };
  state.configExiste = false;
  state.pronto = false;
  state.erro = null;
  sincronizado = false;
}

/** Tira campos `undefined` (o Firestore não aceita). */
const limpar = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

function gravar(col, id, dados) {
  try {
    return Promise.resolve(backend.put(col, id, limpar(dados))).catch((e) => {
      aoErroGravar(e);
      throw e;
    });
  } catch (e) {
    aoErroGravar(e);
    return Promise.reject(e);
  }
}
function apagar(col, id) {
  try {
    return Promise.resolve(backend.remover(col, id)).catch((e) => {
      aoErroGravar(e);
      throw e;
    });
  } catch (e) {
    aoErroGravar(e);
    return Promise.reject(e);
  }
}
function lote(ops) {
  if (!ops.length) return Promise.resolve();
  try {
    const limpos = ops.map((op) => (op.tipo === "delete" ? op : { ...op, dados: limpar(op.dados) }));
    return Promise.resolve(backend.executarLote(limpos)).catch((e) => {
      aoErroGravar(e);
      throw e;
    });
  } catch (e) {
    aoErroGravar(e);
    return Promise.reject(e);
  }
}

/* =========================================================
   Modo demonstração (localStorage)
   ========================================================= */
export function iniciarDemo() {
  state.modo = "demo";
  state.usuario = { nome: "Claudio Paiva", email: "demonstração" };
  let db = null;
  try {
    db = JSON.parse(localStorage.getItem(CHAVE_DEMO) || "null");
  } catch {
    db = null;
  }
  if (!db || !db.planos) db = dadosDeExemplo();

  const salvarLocal = () => {
    try {
      localStorage.setItem(CHAVE_DEMO, JSON.stringify(db));
    } catch {
      /* navegador sem armazenamento: segue só na memória */
    }
  };
  const publicar = () => {
    for (const col of COLECOES) state[col] = new Map(Object.entries(db[col] || {}).map(([id, d]) => [id, { ...d, id }]));
    state.configExiste = !!db.config;
    state.config = { ...CONFIG_PADRAO, ...(db.config || {}) };
    avisar();
  };

  backend = {
    put(col, id, dados) {
      if (col === "config") db.config = { ...(db.config || {}), ...dados };
      else {
        db[col] ??= {};
        db[col][id] = { ...(db[col][id] || {}), ...dados };
      }
      salvarLocal();
      publicar();
    },
    remover(col, id) {
      delete db[col]?.[id];
      salvarLocal();
      publicar();
    },
    criarSeNaoExiste(col, id, dados) {
      const existe = col === "config" ? !!db.config : !!db[col]?.[id];
      if (!existe) this.put(col, id, dados);
      return Promise.resolve(!existe);
    },
    substituirTudo(novo) {
      db = novo;
      salvarLocal();
      publicar();
    },
    executarLote(ops) {
      for (const op of ops) {
        if (op.tipo === "delete") {
          delete db[op.col]?.[op.id];
        } else if (op.col === "config") {
          db.config = op.merge ? { ...(db.config || {}), ...op.dados } : { ...op.dados };
        } else {
          db[op.col] ??= {};
          db[op.col][op.id] = op.merge ? { ...(db[op.col][op.id] || {}), ...op.dados } : { ...op.dados };
        }
      }
      salvarLocal();
      publicar();
    },
  };

  salvarLocal();
  publicar();
  state.pronto = true;
  sincronizado = true;
  return manutencao();
}

export function restaurarExemplo() {
  backend.substituirTudo?.(dadosDeExemplo());
  return manutencao();
}

export function comecarDoZero() {
  const planos = Object.fromEntries(PLANOS_PADRAO.map(({ id, ...p }) => [id, p]));
  backend.substituirTudo?.({ config: { ...CONFIG_PADRAO }, planos, clientes: {}, mensalidades: {} });
}

/* =========================================================
   Modo Firebase (Firestore + login Google)
   ========================================================= */
export async function iniciarFirebase(aoMudarLogin) {
  state.modo = "firebase";
  const [appSdk, authSdk, fs] = await Promise.all([
    import(`${FIREBASE_SDK}/firebase-app.js`),
    import(`${FIREBASE_SDK}/firebase-auth.js`),
    import(`${FIREBASE_SDK}/firebase-firestore.js`),
  ]);
  const app = appSdk.initializeApp(firebaseConfig);
  const auth = authSdk.getAuth(app);
  auth.languageCode = "pt-BR";
  let db;
  try {
    // Guarda uma cópia no aparelho: abre rápido e funciona com internet fraca.
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch {
    db = fs.getFirestore(app);
  }

  const provedor = new authSdk.GoogleAuthProvider();
  provedor.setCustomParameters({ prompt: "select_account" });
  let assinaturas = [];

  backend = {
    put: (col, id, dados) => fs.setDoc(fs.doc(db, col, id), dados, { merge: true }),
    remover: (col, id) => fs.deleteDoc(fs.doc(db, col, id)),
    criarSeNaoExiste: (col, id, dados) =>
      fs.runTransaction(db, async (tx) => {
        const ref = fs.doc(db, col, id);
        const snap = await tx.get(ref);
        if (snap.exists()) return false;
        tx.set(ref, dados);
        return true;
      }),
    // Executa várias gravações/exclusões de uma vez (lotes de até 400): ou entra o lote inteiro, ou nada.
    async executarLote(ops) {
      for (let i = 0; i < ops.length; i += 400) {
        const b = fs.writeBatch(db);
        for (const op of ops.slice(i, i + 400)) {
          const ref = fs.doc(db, op.col, op.id);
          if (op.tipo === "delete") b.delete(ref);
          else if (op.merge) b.set(ref, op.dados, { merge: true });
          else b.set(ref, op.dados);
        }
        await b.commit();
      }
    },
    async entrar() {
      try {
        await authSdk.signInWithPopup(auth, provedor);
      } catch (e) {
        if (e?.code === "auth/popup-blocked" || e?.code === "auth/operation-not-supported-in-this-environment") {
          return authSdk.signInWithRedirect(auth, provedor);
        }
        throw e;
      }
    },
    sair: () => authSdk.signOut(auth),
  };

  authSdk.getRedirectResult(auth).catch((e) => aoMudarLogin({ tipo: "saiu", erro: e }));

  authSdk.onAuthStateChanged(auth, (user) => {
    assinaturas.forEach((cancelar) => cancelar());
    assinaturas = [];
    limparDados();
    if (!user) {
      state.usuario = null;
      aoMudarLogin({ tipo: "saiu" });
      return;
    }
    state.usuario = { nome: user.displayName || "", email: user.email || "", foto: user.photoURL || "" };
    // Quem decide se a conta pode entrar são as regras do Firestore: conta fora da lista recebe "permission-denied".
    let negado = false;
    assinaturas = assinar(fs, db, () => {
      if (negado) return;
      negado = true;
      assinaturas.forEach((cancelar) => cancelar());
      assinaturas = [];
      limparDados();
      aoMudarLogin({ tipo: "negado", email: user.email });
    });
    aoMudarLogin({ tipo: "ok" });
  });
}

function assinar(fs, db, aoNegado) {
  const recebidos = new Set();
  const doServidor = new Set();
  const total = COLECOES.length + 1;
  const marcar = (nome, meta) => {
    recebidos.add(nome);
    if (!meta.fromCache) doServidor.add(nome);
    if (recebidos.size === total) state.pronto = true;
    if (!sincronizado && doServidor.size === total) {
      sincronizado = true;
      manutencao().catch(console.error);
    }
    avisar();
  };
  const falhou = (e) => {
    if (e?.code === "permission-denied") return aoNegado();
    console.error(e);
    state.erro = e?.message || String(e);
    avisar();
  };
  const opcoes = { includeMetadataChanges: true };
  const subs = COLECOES.map((col) =>
    fs.onSnapshot(
      fs.collection(db, col),
      opcoes,
      (snap) => {
        // Depois da sincronização inicial, ignora notificações só de metadados sem alteração real nos documentos.
        if (sincronizado && !snap.docChanges().length) return;
        state[col] = new Map(snap.docs.map((d) => [d.id, { ...d.data(), id: d.id }]));
        marcar(col, snap.metadata);
      },
      falhou
    )
  );
  subs.push(
    fs.onSnapshot(
      fs.doc(db, "config", "geral"),
      opcoes,
      (snap) => {
        state.configExiste = snap.exists();
        state.config = { ...CONFIG_PADRAO, ...(snap.data() || {}) };
        marcar("config", snap.metadata);
      },
      falhou
    )
  );
  return subs;
}

export const entrar = () => backend?.entrar?.();
export const sair = () => backend?.sair?.();

/* =========================================================
   Manutenção: primeiro uso e mensalidades do mês
   ========================================================= */
async function manutencao() {
  if (!state.configExiste) {
    const criou = await backend.criarSeNaoExiste("config", "geral", { ...CONFIG_PADRAO, criadoEm: new Date().toISOString() });
    if (criou && state.planos.size === 0) {
      await Promise.all(PLANOS_PADRAO.map(({ id, ...p }) => backend.criarSeNaoExiste("planos", id, p)));
    }
  }
  await gerarMensalidades();
}

/** Ao voltar para o app (ex.: virou o mês), confere se falta criar alguma mensalidade. */
export function reverificar() {
  if (sincronizado && backend) manutencao().catch(console.error);
}

/** Vencimento do mês para o cliente. Se cairia antes do início (ex.: começou dia 21 e vence dia 5),
    a primeira mensalidade vence no dia em que ele começou. */
function vencimentoPara(c, ym) {
  const venc = U.vencimentoDe(ym, c.diaVencimento);
  return c.inicio && venc < c.inicio ? c.inicio : venc;
}

function novaMensalidade(c, ym) {
  return {
    clienteId: c.id,
    competencia: ym,
    vencimento: vencimentoPara(c, ym),
    valor: c.valor ?? 0,
    planoId: c.planoId,
    status: "aberta",
    pagoEm: null,
    forma: null,
    valorPago: null,
    criadoEm: new Date().toISOString(),
  };
}

/** Cria a mensalidade de cada mês, de `cobrarDesde` até o mês atual, para cada cliente ativo.
    O id é cliente_mês, então nunca duplica. */
function gerarMensalidades(somente, { novo = false } = {}) {
  if (!sincronizado || !backend) return Promise.resolve();
  const ate = U.mesAtual();
  const lista = somente ? [somente] : [...state.clientes.values()];
  const tarefas = [];
  for (const c of lista) {
    if (c.status !== "ativo" || !c.cobrarDesde) continue;
    for (const ym of U.mesesEntre(c.cobrarDesde, ate, 24)) {
      const id = `${c.id}_${ym}`;
      if (state.mensalidades.has(id)) continue;
      const dados = novaMensalidade(c, ym);
      // Cliente recém-criado não tem nada no servidor: grava direto (funciona até sem internet).
      // Os outros passam por uma transação, que só grava se ainda não existir (sem internet, tenta na próxima abertura).
      tarefas.push(novo ? gravar("mensalidades", id, dados) : backend.criarSeNaoExiste("mensalidades", id, dados).catch(console.warn));
    }
  }
  return Promise.all(tarefas);
}

/* =========================================================
   Consultas
   ========================================================= */
export const plano = (id) => state.planos.get(id);
export const cliente = (id) => state.clientes.get(id);
export const mensalidade = (id) => state.mensalidades.get(id);

const porNome = (a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR");
export const planosOrdenados = () => [...state.planos.values()].sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99) || porNome(a, b));
export const clientesOrdenados = () => [...state.clientes.values()].sort(porNome);
export const clientesAtivos = () => clientesOrdenados().filter((c) => c.status === "ativo");

export function situacao(m, hj = U.hoje()) {
  if (m.status === "aberta" && m.vencimento < hj) return "atrasada";
  return m.status;
}
export const valorRecebido = (m) => m.valorPago ?? m.valor ?? 0;

const nomeCliente = (m) => cliente(m.clienteId)?.nome || "";
const porVencimento = (a, b) => a.vencimento.localeCompare(b.vencimento) || nomeCliente(a).localeCompare(nomeCliente(b), "pt-BR");
const todas = () => [...state.mensalidades.values()];

export const mensalidadesDoMes = (ym) => todas().filter((m) => m.competencia === ym).sort(porVencimento);
export const mensalidadesDoCliente = (id) =>
  todas()
    .filter((m) => m.clienteId === id)
    .sort((a, b) => b.competencia.localeCompare(a.competencia));
export const mensalidadeDoMes = (clienteId, ym) => state.mensalidades.get(`${clienteId}_${ym}`);
export const abertasDoCliente = (id) => mensalidadesDoCliente(id).filter((m) => m.status === "aberta").sort(porVencimento);

export const atrasadas = () => {
  const hj = U.hoje();
  return todas().filter((m) => situacao(m, hj) === "atrasada").sort(porVencimento);
};

export function vencendo(dias = 7) {
  const hj = U.hoje();
  const limite = U.somaDias(hj, dias);
  return todas()
    .filter((m) => m.status === "aberta" && m.vencimento >= hj && m.vencimento <= limite)
    .sort(porVencimento);
}

export function resumoMes(ym) {
  const hj = U.hoje();
  const r = { previsto: 0, recebido: 0, aReceber: 0, atrasado: 0, qtd: { total: 0, paga: 0, aberta: 0, atrasada: 0, cancelada: 0 } };
  for (const m of mensalidadesDoMes(ym)) {
    const s = situacao(m, hj);
    r.qtd[s]++;
    if (s === "cancelada") continue;
    r.qtd.total++;
    r.previsto += m.valor || 0;
    if (s === "paga") r.recebido += valorRecebido(m);
    else if (s === "atrasada") r.atrasado += m.valor || 0;
    else r.aReceber += m.valor || 0;
  }
  return r;
}

export const receitaRecorrente = () => clientesAtivos().reduce((s, c) => s + (c.valor || 0), 0);

export function resumoPlanos() {
  const ativos = clientesAtivos();
  return planosOrdenados().map((p) => {
    const doPlano = ativos.filter((c) => c.planoId === p.id);
    return {
      plano: p,
      ativos: doPlano.length,
      receita: doPlano.reduce((s, c) => s + (c.valor || 0), 0),
      total: [...state.clientes.values()].filter((c) => c.planoId === p.id).length,
    };
  });
}

export const novosNoMes = (ym) => clientesOrdenados().filter((c) => U.mesDe(c.inicio) === ym);
export const saidasNoMes = (ym) => clientesOrdenados().filter((c) => c.status === "cancelado" && U.mesDe(c.canceladoEm) === ym);

/** Resumo de recebido × previsto dos últimos `n` meses, terminando em `ate`. */
export function historicoMensal(ate, n = 6) {
  const resultado = [];
  for (let i = -(n - 1); i <= 0; i++) {
    const ym = U.somaMeses(ate, i);
    const r = resumoMes(ym);
    resultado.push({ mes: ym, recebido: r.recebido, previsto: r.previsto });
  }
  return resultado;
}

export function aniversariantesDoMes(ym = U.mesAtual()) {
  const mes = String(ym).slice(5, 7);
  const ano = Number(String(ym).slice(0, 4));
  const hjMmDd = U.hoje().slice(5, 10);
  return clientesAtivos()
    .filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.nascimento || "") && c.nascimento.slice(5, 7) === mes)
    .sort((a, b) => a.nascimento.slice(8, 10).localeCompare(b.nascimento.slice(8, 10)) || porNome(a, b))
    .map((c) => ({
      cliente: c,
      dia: Number(c.nascimento.slice(8, 10)),
      hoje: c.nascimento.slice(5, 10) === hjMmDd && ym === U.mesAtual(),
      idadeFaz: ano - Number(c.nascimento.slice(0, 4)),
    }));
}

export function diasSemBackup() {
  return state.config.ultimoBackupEm ? U.diffDias(state.config.ultimoBackupEm, U.hoje()) : null;
}

export function pixDaMensalidade(m) {
  if (!m || !state.config.chavePix) return "";
  return U.pixCopiaCola({
    chave: state.config.chavePix,
    nome: state.config.assinatura,
    cidade: state.config.cidadePix,
    valor: m.valor,
    txid: `CP${String(m.competencia || "").replace("-", "")}`,
  });
}

export function mensagemCobranca(m) {
  const c = cliente(m.clienteId);
  const p = plano(m.planoId) || plano(c?.planoId);
  const modelo = situacao(m) === "atrasada" ? state.config.msgAtraso : state.config.msgLembrete;
  return U.preencher(modelo, {
    nome: U.primeiroNome(c?.nome),
    plano: p?.nome || "",
    valor: U.brl(m.valor),
    vencimento: U.diaMes(m.vencimento),
    mes: U.nomeMes(m.competencia),
    pix: state.config.chavePix,
    pixCopiaCola: pixDaMensalidade(m),
    assinatura: state.config.assinatura,
  });
}

export function mensagemRecibo(m) {
  const c = cliente(m.clienteId);
  const p = plano(m.planoId) || plano(c?.planoId);
  const forma = m.forma ? FORMAS[m.forma] : "";
  return [
    `Olá, ${U.primeiroNome(c?.nome) || "aluno"}! Recebi o seu pagamento. Obrigado!`,
    "",
    `Recibo · ${p?.nome || "Mensalidade"}`,
    `Referência: ${U.capitalizar(U.mesExtenso(m.competencia))}`,
    `Valor: ${U.brl(valorRecebido(m))}`,
    `Data: ${U.dataBR(m.pagoEm)}${forma ? ` · ${forma}` : ""}`,
    state.config.assinatura ? `\n${state.config.assinatura}` : "",
  ]
    .join("\n")
    .trim();
}

export function mensagemAniversario(c) {
  return [
    `Olá, ${U.primeiroNome(c?.nome)}! Feliz aniversário!`,
    "Desejo muita saúde, disposição e grandes conquistas nesse novo ciclo. Conte comigo nos treinos!",
    state.config.assinatura || "",
  ]
    .filter(Boolean)
    .join("\n");
}

/* =========================================================
   Alterações
   ========================================================= */
const agora = () => new Date().toISOString();

/** Cadastra ou atualiza um cliente. Devolve o id. */
export async function salvarCliente(dados) {
  const id = dados.id || U.novoId();
  const anterior = state.clientes.get(id);
  const { id: _ignorar, ...campos } = dados;
  const doc = anterior ? { ...campos, atualizadoEm: agora() } : { status: "ativo", ...campos, criadoEm: agora() };
  await gravar("clientes", id, doc);
  const c = { ...(anterior || {}), ...doc, id };

  if (anterior) {
    // Mudou valor, plano ou dia: ajusta as mensalidades ainda em aberto deste mês em diante.
    const mudou =
      anterior.valor !== c.valor || anterior.planoId !== c.planoId || Number(anterior.diaVencimento) !== Number(c.diaVencimento) || anterior.inicio !== c.inicio;
    if (mudou) {
      const ajustes = mensalidadesDoCliente(id)
        .filter((m) => m.status === "aberta" && m.competencia >= U.mesAtual())
        .map((m) => ({
          tipo: "set",
          col: "mensalidades",
          id: m.id,
          dados: { valor: c.valor, planoId: c.planoId, vencimento: vencimentoPara(c, m.competencia), atualizadoEm: agora() },
          merge: true,
        }));
      await lote(ajustes);
    }
  }
  await gerarMensalidades(c, { novo: !anterior });
  return id;
}

export async function excluirCliente(id) {
  const ops = [
    ...mensalidadesDoCliente(id).map((m) => ({ tipo: "delete", col: "mensalidades", id: m.id })),
    { tipo: "delete", col: "clientes", id },
  ];
  await lote(ops);
}

async function cancelarAbertas(id) {
  const hj = U.hoje();
  const quando = agora();
  const ops = abertasDoCliente(id).map((m) => ({
    tipo: "set",
    col: "mensalidades",
    id: m.id,
    dados: { status: "cancelada", canceladaEm: hj, atualizadoEm: quando },
    merge: true,
  }));
  await lote(ops);
}

export async function pausarCliente(id, { motivo = "", cancelarCobrancas = false } = {}) {
  await gravar("clientes", id, { status: "pausado", pausadoEm: U.hoje(), motivoSaida: motivo || null, atualizadoEm: agora() });
  if (cancelarCobrancas) await cancelarAbertas(id);
}

export async function cancelarCliente(id, { motivo = "", cancelarCobrancas = false } = {}) {
  await gravar("clientes", id, { status: "cancelado", canceladoEm: U.hoje(), motivoSaida: motivo || null, atualizadoEm: agora() });
  if (cancelarCobrancas) await cancelarAbertas(id);
}

export async function reativarCliente(id, { cobrarDesde = U.mesAtual() } = {}) {
  const mudancas = { status: "ativo", cobrarDesde, pausadoEm: null, canceladoEm: null, motivoSaida: null, reativadoEm: U.hoje(), atualizadoEm: agora() };
  await gravar("clientes", id, mudancas);
  const c = state.clientes.get(id);
  if (c) await gerarMensalidades({ ...c, ...mudancas, id });
}

export const registrarPagamento = (id, { valorPago, pagoEm, forma }) =>
  gravar("mensalidades", id, { status: "paga", valorPago, pagoEm, forma, atualizadoEm: agora() });

export const desfazerPagamento = (id) =>
  gravar("mensalidades", id, { status: "aberta", valorPago: null, pagoEm: null, forma: null, atualizadoEm: agora() });

export const registrarCobrancaEnviada = (id) => gravar("mensalidades", id, { cobradoEm: U.hoje(), atualizadoEm: agora() });
export const cancelarCobranca = (id) => gravar("mensalidades", id, { status: "cancelada", canceladaEm: U.hoje(), atualizadoEm: agora() });
export const reabrirCobranca = (id) => gravar("mensalidades", id, { status: "aberta", canceladaEm: null, atualizadoEm: agora() });
export const editarCobranca = (id, { valor, vencimento }) => gravar("mensalidades", id, { valor, vencimento, atualizadoEm: agora() });

export async function salvarPlano(dados) {
  const id = dados.id || U.novoId();
  const { id: _ignorar, ...campos } = dados;
  if (!state.planos.has(id) && campos.ordem == null) {
    campos.ordem = Math.max(0, ...[...state.planos.values()].map((p) => p.ordem ?? 0)) + 1;
  }
  await gravar("planos", id, campos);
  return id;
}
export const excluirPlano = (id) => apagar("planos", id);

export const salvarConfig = (campos) => gravar("config", "geral", { ...campos, atualizadoEm: agora() });
export const registrarBackup = () => salvarConfig({ ultimoBackupEm: U.hoje() });

export function backup() {
  const lista = (col) => [...state[col].values()];
  return {
    sistema: "Gestão · Claudio Paiva",
    exportadoEm: agora(),
    config: state.config,
    planos: lista("planos"),
    clientes: lista("clientes"),
    mensalidades: lista("mensalidades"),
  };
}

/* =========================================================
   Importação: arquivo .json no formato do backup (clientes e mensalidades).
   Só acrescenta: o que já está no sistema não é apagado nem alterado.
   ========================================================= */
const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RE_MES = /^\d{4}-\d{2}$/;
const STATUS_CLIENTE = ["ativo", "pausado", "cancelado"];
const STATUS_MENSALIDADE = ["aberta", "paga", "cancelada"];
const ehCentavos = (v) => Number.isInteger(v) && v >= 0;
const idValido = (id) => typeof id === "string" && id.length > 0 && id.length <= 100 && !id.includes("/");
const avisoImportacao = (texto) => Object.assign(new Error(texto), { aviso: true });

function problemaCliente(id, c) {
  if (!idValido(id)) return "sem código válido";
  if (!String(c.nome ?? "").trim()) return "sem nome";
  if (!state.planos.has(c.planoId)) return `o plano “${c.planoId ?? ""}” não existe no sistema`;
  if (!ehCentavos(c.valor)) return "valor da mensalidade inválido";
  if (!Number.isInteger(c.diaVencimento) || c.diaVencimento < 1 || c.diaVencimento > 31) return "dia do vencimento inválido";
  if (!STATUS_CLIENTE.includes(c.status)) return "situação inválida";
  if (c.cobrarDesde != null && !RE_MES.test(c.cobrarDesde)) return "mês da primeira mensalidade inválido";
  if (c.inicio != null && !RE_DATA.test(c.inicio)) return "data de início inválida";
  return "";
}

function mensalidadeValida(m) {
  return (
    idValido(m.id) &&
    m.id === `${m.clienteId}_${m.competencia}` &&
    RE_MES.test(m.competencia) &&
    RE_DATA.test(m.vencimento) &&
    ehCentavos(m.valor) &&
    STATUS_MENSALIDADE.includes(m.status) &&
    (m.status !== "paga" || (RE_DATA.test(m.pagoEm) && (m.valorPago == null || ehCentavos(m.valorPago)) && (m.forma == null || m.forma in FORMAS)))
  );
}

/** Confere o arquivo e separa o que é novo do que já está no sistema. Não grava nada. */
export function analisarImportacao(dados) {
  if (!sincronizado) throw avisoImportacao("Os dados ainda estão carregando. Tente de novo em alguns segundos.");
  if (!dados || typeof dados !== "object" || !Array.isArray(dados.clientes)) {
    throw avisoImportacao("Este arquivo não é um backup nem uma importação da gestão.");
  }
  const nomesNoSistema = new Set([...state.clientes.values()].map((c) => U.normalizar(c.nome)));
  const clientes = [];
  const pulados = []; // { nome, motivo }
  for (const bruto of dados.clientes) {
    const { id, ...campos } = bruto && typeof bruto === "object" ? bruto : {};
    const nome = String(campos.nome ?? "").trim().replace(/\s+/g, " ");
    const problema = problemaCliente(id, campos);
    if (problema) pulados.push({ nome: nome || "(sem nome)", motivo: problema });
    else if (state.clientes.has(id)) pulados.push({ nome, motivo: "já está no sistema" });
    else if (clientes.some((c) => c.id === id)) pulados.push({ nome, motivo: "aparece duas vezes no arquivo" });
    else if (nomesNoSistema.has(U.normalizar(nome))) pulados.push({ nome, motivo: "já existe um cliente com este nome" });
    else {
      nomesNoSistema.add(U.normalizar(nome));
      clientes.push({ ...campos, id, nome, whatsapp: U.soDigitos(campos.whatsapp), inicio: campos.inicio || null, cobrarDesde: campos.cobrarDesde || null });
    }
  }
  const idsNovos = new Set(clientes.map((c) => c.id));
  const doArquivo = (Array.isArray(dados.mensalidades) ? dados.mensalidades : []).filter((m) => m && idsNovos.has(m.clienteId));
  const mensalidades = doArquivo.filter((m) => mensalidadeValida(m) && !state.mensalidades.has(m.id));
  return { clientes, mensalidades, pulados, ignoradas: doArquivo.length - mensalidades.length };
}

/** Grava o que `analisarImportacao` separou e cria as mensalidades que faltarem até o mês atual. */
export async function importar({ clientes, mensalidades }) {
  const quando = agora();
  const ops = [
    ...mensalidades.map(({ id, ...m }) => ({ tipo: "set", col: "mensalidades", id, dados: m })),
    ...clientes.map(({ id, ...c }) => ({ tipo: "set", col: "clientes", id, dados: { ...c, importadoEm: quando } })),
  ];
  try {
    await lote(ops);
  } catch {
    return false;
  }
  await Promise.all(clientes.map((c) => gerarMensalidades(c)));
  return true;
}

/* =========================================================
   Dados de exemplo (modo demonstração) — nomes e telefones fictícios
   ========================================================= */
function dadosDeExemplo() {
  const hj = U.hoje();
  const m0 = U.mesAtual();
  const mes = (n) => U.somaMeses(m0, n);
  const dia = (n, d) => U.vencimentoDe(mes(n), d);
  const menor = (a, b) => (a < b ? a : b);
  const maior = (a, b) => (a > b ? a : b);

  // [nome, plano, valor, dia do vencimento, [mês, dia] de início, extras]
  const lista = [
    ["Ana Beatriz Souza", "gold", 30000, 5, [-15, 11], { objetivo: "Hipertrofia", origem: "Instagram", nascimento: "1991-03-14" }],
    ["Bruno Carvalho", "silver", 14000, 10, [-7, 8], { objetivo: "Emagrecimento", origem: "Site", atrasos: [0] }],
    ["Carla Mendes", "presencial", 60000, 5, [-26, 2], { objetivo: "Saúde e qualidade de vida", origem: "Indicação", nascimento: "1968-09-30", obs: "Condromalácia patelar no joelho direito: evitar agachamento profundo." }],
    ["Diego Ramos", "silver", 14000, 15, [-4, 12], { objetivo: "Condicionamento", origem: "Site", atrasos: [-1, 0] }],
    ["Eduarda Lima", "gold", 30000, 20, [-10, 18], { objetivo: "Performance esportiva", origem: "Indicação", nascimento: "1999-12-02" }],
    ["Felipe Andrade", "presencial", 80000, 1, [-30, 1], { objetivo: "Hipertrofia", origem: "Academia", nascimento: "1985-07-21" }],
    ["Gabriela Rocha", "silver", 14000, 25, [-2, 24], { objetivo: "Emagrecimento", origem: "Instagram" }],
    ["Henrique Costa", "gold", 30000, 10, [-12, 9], { objetivo: "Hipertrofia", origem: "Site", obs: "Hipertenso, pressão controlada com medicação. Monitorar a intensidade." }],
    ["Isabela Martins", "silver", 14000, 28, [0, 3], { objetivo: "Saúde e qualidade de vida", origem: "Site" }],
    ["João Pedro Alves", "silver", 14000, 8, [-9, 6], { objetivo: "Hipertrofia", origem: "Instagram", status: "cancelado", saida: [0, 6], motivoSaida: "Mudou de cidade" }],
    ["Larissa Nunes", "gold", 30000, 12, [-6, 10], { objetivo: "Emagrecimento", origem: "Indicação", status: "pausado", saida: [-1, 14], motivoSaida: "Viagem" }],
    ["Marcos Vieira", "presencial", 70000, 12, [-5, 11], { objetivo: "Condicionamento", origem: "WhatsApp", atrasos: [0] }],
    ["Paula Freitas", "silver", 14000, 22, [-3, 20], { objetivo: "Emagrecimento", origem: "Instagram" }],
    ["Rafael Teixeira", "gold", 30000, 26, [-1, 25], { objetivo: "Hipertrofia", origem: "Indicação" }],
  ];

  const formas = ["pix", "pix", "pix", "dinheiro", "cartao"];
  const planos = Object.fromEntries(PLANOS_PADRAO.map(({ id, ...p }) => [id, p]));
  const clientes = {};
  const mensalidades = {};

  lista.forEach(([nome, planoId, valor, diaVenc, [mi, di], extra], i) => {
    const id = `exemplo${String(i + 1).padStart(2, "0")}`;
    const { atrasos = [], saida, status = "ativo", ...resto } = extra;
    const inicio = menor(dia(mi, di), hj);
    const dataSaida = saida ? menor(dia(...saida), hj) : null;
    const cobrarDesde = maior(U.mesDe(inicio), mes(-2));
    clientes[id] = {
      nome,
      whatsapp: "2190000" + String(i + 1).padStart(4, "0"),
      planoId,
      valor,
      diaVencimento: diaVenc,
      inicio,
      cobrarDesde,
      status,
      nascimento: null,
      objetivo: "",
      origem: "",
      obs: "",
      ...resto,
      canceladoEm: status === "cancelado" ? dataSaida : null,
      pausadoEm: status === "pausado" ? dataSaida : null,
      criadoEm: `${inicio}T12:00:00.000Z`,
    };
    const meses = U.mesesEntre(cobrarDesde, m0);
    meses.forEach((ym, k) => {
      const venc = U.vencimentoDe(ym, diaVenc);
      if (dataSaida && venc > dataSaida) return;
      const deslocamento = k - (meses.length - 1); // 0 = mês atual, -1 = mês passado...
      const pago = !atrasos.includes(deslocamento) && venc < hj;
      mensalidades[`${id}_${ym}`] = {
        clienteId: id,
        competencia: ym,
        vencimento: venc,
        valor,
        planoId,
        status: pago ? "paga" : "aberta",
        pagoEm: pago ? menor(U.somaDias(venc, ((i + k) % 5) - 2), hj) : null,
        forma: pago ? formas[(i + k) % formas.length] : null,
        valorPago: pago ? valor : null,
        criadoEm: `${ym}-01T08:00:00.000Z`,
      };
    });
  });

  return { config: { ...CONFIG_PADRAO }, planos, clientes, mensalidades };
}
