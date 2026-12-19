// =====================================================
// PlaniFy - script.js (Firebase Authentication + Firestore)
// =====================================================

// Referências das Telas
const telaInicial = document.getElementById('tela-inicial');
const telaLogado = document.getElementById('tela-logado');

// Referências dos Modais
const modalCadastro = document.getElementById('modal-cadastro');
const modalLogin = document.getElementById('modal-login');
const modalConfig = document.getElementById('modal-config');

// --- JANELA DE CONFIRMAÇÃO ("Quer mesmo fazer isso?") ---
const modalConfirmar = document.getElementById('modal-confirmar');
let resolverConfirmacao = null;

function confirmarAcao({ titulo, mensagem, confirmar = 'Confirmar', perigo = false }) {
    if (!modalConfirmar) return Promise.resolve(window.confirm(mensagem));
    if (resolverConfirmacao) fecharConfirmacao(false);

    document.getElementById('confirmar-titulo').textContent = titulo;
    document.getElementById('confirmar-mensagem').textContent = mensagem;
    const botaoSim = document.getElementById('btn-confirmar-sim');
    botaoSim.textContent = confirmar;
    botaoSim.classList.toggle('perigo', !!perigo);

    modalConfirmar.style.display = 'block';
    document.getElementById('btn-confirmar-nao').focus(); // o foco começa no "Cancelar" (mais seguro)
    return new Promise((resolve) => { resolverConfirmacao = resolve; });
}

function fecharConfirmacao(resultado) {
    if (modalConfirmar) modalConfirmar.style.display = 'none';
    if (resolverConfirmacao) {
        const resolver = resolverConfirmacao;
        resolverConfirmacao = null;
        resolver(resultado);
    }
}

if (modalConfirmar) {
    document.getElementById('btn-confirmar-sim').addEventListener('click', () => fecharConfirmacao(true));
    document.getElementById('btn-confirmar-nao').addEventListener('click', () => fecharConfirmacao(false));
    modalConfirmar.addEventListener('click', (e) => { if (e.target === modalConfirmar) fecharConfirmacao(false); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modalConfirmar.style.display === 'block') fecharConfirmacao(false);
    });
}

// Botões do Header Inicial
const btnCadastroHeader = document.getElementById('btn-cadastro-header');
const btnLoginHeader = document.getElementById('btn-login-header');

// Botões de Fechar Modal
const fecharCadastro = document.getElementById('fechar-cadastro');
const fecharLogin = document.getElementById('fechar-login');

// Formulários
const formCadastro = document.getElementById('form-cadastro');
const formLogin = document.getElementById('form-login');

// Menu Hambúrguer e Opções
const btnMenuHamburguer = document.getElementById('btn-menu-hamburguer');
const dropdownMenu = document.getElementById('dropdown-menu');
const btnTrocarConta = document.getElementById('btn-trocar-conta');
const btnConfiguracoes = document.getElementById('btn-configuracoes');
const btnDesconectar = document.getElementById('btn-desconectar');
const btnPainelAdmin = document.getElementById('btn-painel-admin');
const btnSuporte = document.getElementById('btn-suporte');
const abaBtnAdmin = document.getElementById('aba-btn-admin');

// --- ESTADO DA SESSÃO (controlado pelo Firebase Authentication) ---
let usuarioUid = '';
let usuarioLogadoEmail = '';
let usuarioLogadoNome = '';
let usuarioEhAdmin = false;
let cadastroEmAndamento = false;
let excluindoConta = false;
let intervaloLembretes = null;
let notifsPessoais = []; // avisos dos lembretes de pagamento (ficam salvos na conta)

// Ponte para os recursos extras (extras.js): se o arquivo não carregar, o site segue funcionando
function ext(nome, ...args) {
    const api = window.PlanifyExtras;
    if (api && typeof api[nome] === 'function') {
        try { return api[nome](...args); } catch (erro) { console.error('Extras (' + nome + '):', erro); }
    }
    return undefined;
}

// O botão "Painel Admin" do menu só aparece para administradores
if (btnPainelAdmin) btnPainelAdmin.style.display = 'none';

// --- LÓGICA DO SININHO E CENTRAL DE NOTIFICAÇÕES ---
const btnSininho = document.getElementById('btn-sininho');
const dropdownNotificacoes = document.getElementById('dropdown-notificacoes');
const badgeNotificacao = document.getElementById('badge-notificacao');
const listaNotificacoes = document.getElementById('lista-notificacoes');
const btnLimparNotifs = document.getElementById('btn-limpar-notifs');

let listaHistoricoNotifs = [];

if (btnSininho) {
    btnSininho.addEventListener('click', (e) => {
        e.stopPropagation();
        if (dropdownMenu) dropdownMenu.classList.remove('mostrar');
        dropdownNotificacoes.classList.toggle('mostrar');
        marcarNotificacoesComoLidas();
    });
}

if (btnLimparNotifs) {
    btnLimparNotifs.addEventListener('click', async () => {
        if (!obterNotificacoesVisiveis().length) return; // nada para limpar
        const confirmado = await confirmarAcao({
            titulo: 'Limpar notificações?',
            mensagem: 'Os avisos de lembretes serão apagados e os avisos do administrador ficarão ocultos nesta conta. Isso não pode ser desfeito.',
            confirmar: 'Limpar tudo',
            perigo: true
        });
        if (!confirmado) return;
        marcarNotificacoesComoLidas();
        // avisos globais: ficam ocultos só para esta conta; lembretes: apagados
        const ocultas = new Set(lerListaLocal(chaveOcultas()));
        listaHistoricoNotifs.forEach(n => ocultas.add('g-' + n.id));
        localStorage.setItem(chaveOcultas(), JSON.stringify([...ocultas]));
        notifsPessoais = [];
        sincronizarDadosComNuvem();
        renderizarPainelNotificacoes();
    });
}

// Escuta em tempo real: qualquer aviso novo aparece no sininho na hora, sem recarregar
let cancelarEscutaAvisos = null;

function iniciarEscutaDeAvisos() {
    if (!window.firebaseDB || cancelarEscutaAvisos) return;
    const { db, collection, onSnapshot } = window.firebaseDB;

    cancelarEscutaAvisos = onSnapshot(
        collection(db, "avisos_globais"),
        (snapshot) => {
            const avisosNuvem = [];
            snapshot.forEach((docSnap) => {
                avisosNuvem.push({ id: docSnap.id, ...docSnap.data() });
            });
            avisosNuvem.sort((a, b) => b.timestamp - a.timestamp);
            listaHistoricoNotifs = avisosNuvem;
            renderizarPainelNotificacoes();
            ext('aoAvisosAtualizados');
        },
        (erro) => {
            console.error("Erro ao escutar avisos:", erro);
        }
    );
}

function pararEscutaDeAvisos() {
    if (cancelarEscutaAvisos) {
        cancelarEscutaAvisos();
        cancelarEscutaAvisos = null;
    }
}

function chaveLidas() { return `planify_notifs_lidas_${usuarioUid}`; }
function chaveOcultas() { return `planify_notifs_ocultas_${usuarioUid}`; }

function lerListaLocal(chave) {
    try { return JSON.parse(localStorage.getItem(chave) || '[]'); } catch (e) { return []; }
}

// Junta lembretes (pessoais) e avisos globais numa lista só, do mais novo para o mais antigo
function obterNotificacoesVisiveis() {
    const ocultas = lerListaLocal(chaveOcultas());

    const globais = listaHistoricoNotifs
        .filter(n => !ocultas.includes('g-' + n.id))
        .map(n => ({
            chave: 'g-' + n.id,
            tipo: 'global',
            titulo: n.titulo,
            texto: `${n.mensagem || n.valor || ''}${n.horario ? ' — ' + n.horario : ''}`,
            timestamp: Number(n.timestamp) || 0
        }));

    const pessoais = notifsPessoais.map(n => ({
        chave: 'l-' + n.id,
        tipo: 'lembrete',
        titulo: n.titulo,
        texto: n.texto,
        timestamp: Number(n.timestamp) || 0
    }));

    return [...pessoais, ...globais].sort((a, b) => b.timestamp - a.timestamp);
}

function renderizarPainelNotificacoes() {
    if (!listaNotificacoes) return;
    listaNotificacoes.innerHTML = '';

    const visiveis = obterNotificacoesVisiveis();
    const lidas = lerListaLocal(chaveLidas());
    const naoLidas = visiveis.filter(n => !lidas.includes(n.chave)).length;

    if (badgeNotificacao) {
        if (naoLidas > 0) {
            badgeNotificacao.textContent = naoLidas;
            badgeNotificacao.classList.remove('oculta');
        } else {
            badgeNotificacao.classList.add('oculta');
        }
    }

    if (visiveis.length === 0) {
        listaNotificacoes.innerHTML = '<p class="notif-vazia">Nenhuma notificação nova</p>';
        return;
    }

    visiveis.forEach(notif => {
        const item = document.createElement('div');
        item.classList.add('item-notificacao', 'alerta-pagamento');
        const icone = notif.tipo === 'lembrete' ? '⏰ Hora de pagar:' : '📢';
        item.innerHTML = `
            <strong>${icone} ${escapeXML(notif.titulo)}</strong>
            <span>${escapeXML(notif.texto)}</span>
        `;
        listaNotificacoes.appendChild(item);
    });
}

function marcarNotificacoesComoLidas() {
    const lidas = new Set(lerListaLocal(chaveLidas()));
    obterNotificacoesVisiveis().forEach(n => lidas.add(n.chave));
    localStorage.setItem(chaveLidas(), JSON.stringify([...lidas]));
    if (badgeNotificacao) badgeNotificacao.classList.add('oculta');
}

const boasVindasTitulo = document.getElementById('boas-vindas-titulo');

// --- ESTADO GLOBAL DA APLICAÇÃO ---
let tipoTransacaoAtual = 'entrada';
const diasDaSemana = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const diasAbreviados = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const nomesDosMeses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// 24 horas: de 00:00 até 23:00
const HORA_INICIAL = 0;
const TOTAL_HORAS = 24;

function formatarHora(hIndex) {
    return `${String(hIndex + HORA_INICIAL).padStart(2, '0')}:00`;
}

function adicionarDias(data, quantidade) {
    return new Date(data.getFullYear(), data.getMonth(), data.getDate() + quantidade);
}

function inicioDaSemana(data) {
    const deslocamento = (data.getDay() + 6) % 7;
    return adicionarDias(data, -deslocamento);
}

function chaveDia(data) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, '0');
    const dia = String(data.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function mesmoDia(a, b) {
    return chaveDia(a) === chaveDia(b);
}

function formatarDataCurta(data) {
    return `${String(data.getDate()).padStart(2, '0')}/${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function formatarDataCompleta(data) {
    return `${formatarDataCurta(data)}/${data.getFullYear()}`;
}

let semanaSelecionada = inicioDaSemana(new Date());
let mesExibido = mesDaSemana(semanaSelecionada);
let modoAgenda = 'semanal';

function mesDaSemana(inicioSemana) {
    const quinta = adicionarDias(inicioSemana, 3);
    return new Date(quinta.getFullYear(), quinta.getMonth(), 1);
}

// --- DADOS NA NUVEM (FIRESTORE) - um documento por usuário, identificado pelo UID ---
let agendaPorSemana = {};
let financeiroPorSemana = {};
let listaLembretes = [];
let saldoConfig = null; // saldo informado na aba Saldo: { valor, desde } (ou null)

// Usada pela aba Saldo (saldo.js): guarda o saldo informado e sincroniza com a nuvem
function definirSaldoConfig(config) {
    saldoConfig = config || null;
    sincronizarDadosComNuvem();
}

async function carregarDadosDoUsuarioDaNuvem() {
    if (!window.firebaseDB || !usuarioUid) return;
    const { db, doc, getDoc } = window.firebaseDB;

    try {
        const docSnap = await getDoc(doc(db, "dados_usuarios", usuarioUid));
        if (docSnap.exists()) {
            const dados = docSnap.data();
            agendaPorSemana = dados.agenda || {};
            financeiroPorSemana = dados.financeiro || {};
            listaLembretes = dados.lembretes || [];
            notifsPessoais = dados.notificacoes || [];
            saldoConfig = dados.saldoConfig || null;
        } else {
            agendaPorSemana = {};
            financeiroPorSemana = {};
            listaLembretes = [];
            notifsPessoais = [];
            saldoConfig = null;
        }
        ext('aoCarregarDados', docSnap.exists() ? docSnap.data() : null);
        renderizarSemana();
        renderizarLembretes();
        renderizarPainelNotificacoes();
    } catch (erro) {
        console.error("Erro ao carregar dados do utilizador:", erro);
    }
}

function contarRegistros() {
    let total = 0;
    Object.values(agendaPorSemana).forEach(sem => { total += Object.keys(sem).length; });
    Object.values(financeiroPorSemana).forEach(sem => { total += Object.keys(sem).length; });
    return total;
}

async function sincronizarAgora() {
    if (!window.firebaseDB || !usuarioUid || excluindoConta) return;
    const { db, doc, setDoc } = window.firebaseDB;
    try {
        await setDoc(doc(db, "dados_usuarios", usuarioUid), {
            agenda: agendaPorSemana,
            financeiro: financeiroPorSemana,
            lembretes: listaLembretes,
            notificacoes: notifsPessoais,
            saldoConfig: saldoConfig || null,
            ...(ext('payload') || {}),
            ultimaAtualizacao: new Date().toISOString()
        });
        // Perfil: guarda apenas CONTADORES (o admin nunca vê o conteúdo)
        await setDoc(doc(db, "usuarios", usuarioUid), {
            totalRegistros: contarRegistros(),
            ultimoAcesso: Date.now()
        }, { merge: true });
    } catch (erro) {
        console.error("Erro ao guardar na nuvem:", erro);
    }
}

let timeoutSalvarNuvem = null;
function sincronizarDadosComNuvem() {
    if (!window.firebaseDB || !usuarioUid) return;
    clearTimeout(timeoutSalvarNuvem);
    timeoutSalvarNuvem = setTimeout(sincronizarAgora, 600);
}

function textoAgenda(chaveSemana, hIndex, diaIndex) {
    const semana = agendaPorSemana[chaveSemana];
    return (semana && semana[`${hIndex}-${diaIndex}`]) || '';
}

function salvarTextoAgenda(hIndex, diaIndex, texto) {
    const chave = chaveDia(semanaSelecionada);
    const campo = `${hIndex}-${diaIndex}`;

    if (texto) {
        if (!agendaPorSemana[chave]) agendaPorSemana[chave] = {};
        agendaPorSemana[chave][campo] = texto;
    } else if (agendaPorSemana[chave]) {
        delete agendaPorSemana[chave][campo];
        if (Object.keys(agendaPorSemana[chave]).length === 0) delete agendaPorSemana[chave];
    }
    sincronizarDadosComNuvem();
}

function itemFinanceiro(chaveSemana, hIndex, diaIndex) {
    const semana = financeiroPorSemana[chaveSemana];
    return (semana && semana[`${hIndex}-${diaIndex}`]) || { valor: 0, tipo: 'entrada' };
}

// --- MODAIS DE CADASTRO E LOGIN ---
if (btnCadastroHeader) btnCadastroHeader.addEventListener('click', () => modalCadastro.style.display = 'block');
if (btnLoginHeader) btnLoginHeader.addEventListener('click', () => modalLogin.style.display = 'block');
if (fecharCadastro) fecharCadastro.addEventListener('click', () => modalCadastro.style.display = 'none');
if (fecharLogin) fecharLogin.addEventListener('click', () => modalLogin.style.display = 'none');

window.addEventListener('click', (event) => {
    if (event.target === modalCadastro) modalCadastro.style.display = 'none';
    if (event.target === modalLogin) modalLogin.style.display = 'none';
    if (event.target === modalConfig) modalConfig.style.display = 'none';
});

function traduzirErroAuth(erro) {
    switch (erro && erro.code) {
        case 'auth/email-already-in-use': return 'Este e-mail já está cadastrado.';
        case 'auth/invalid-email': return 'E-mail inválido.';
        case 'auth/weak-password': return 'Senha fraca: use pelo menos 6 caracteres.';
        case 'auth/invalid-credential':
        case 'auth/wrong-password':
        case 'auth/user-not-found': return 'E-mail ou senha incorretos.';
        case 'auth/too-many-requests': return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
        case 'auth/network-request-failed': return 'Sem conexão com a internet.';
        case 'auth/operation-not-allowed': return 'Esse tipo de login não está ativado no Firebase (Authentication > Método de login).';
        case 'auth/popup-blocked': return 'O navegador bloqueou a janela do Google. Permita pop-ups para este site e tente de novo.';
        case 'auth/unauthorized-domain': return 'Este endereço do site ainda não foi autorizado no Firebase (Authentication > Configurações > Domínios autorizados).';
        case 'auth/account-exists-with-different-credential': return 'Já existe uma conta com este e-mail criada de outro jeito. Entre com e-mail e senha.';
        case 'auth/user-mismatch': return 'Essa não é a mesma conta do Google que está logada no PlaniFy.';
        case 'auth/popup-closed-by-user':
        case 'auth/cancelled-popup-request': return 'A janela do Google foi fechada antes de terminar.';
        case 'auth/requires-recent-login': return 'Por segurança, saia e entre novamente antes de fazer isso.';
        case 'auth/missing-password': return 'Digite a senha.';
        default: return (erro && erro.message) || 'Erro desconhecido.';
    }
}

// --- CADASTRO (Firebase Authentication) ---
if (formCadastro) {
    formCadastro.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!window.firebaseDB) return alert("Aguardando ligação com a nuvem...");

        const usuario = document.getElementById('cad-usuario').value.trim();
        const email = document.getElementById('cad-email').value.trim().toLowerCase();
        const senha = document.getElementById('cad-senha').value;

        if (senha.length < 6) return alert('A senha precisa ter pelo menos 6 caracteres.');

        const { auth, db, doc, setDoc, createUserWithEmailAndPassword, updateProfile } = window.firebaseDB;
        cadastroEmAndamento = true;
        try {
            const cred = await createUserWithEmailAndPassword(auth, email, senha);
            await updateProfile(cred.user, { displayName: usuario });
            // Perfil SEM senha: a senha fica só no Firebase Authentication (com hash)
            await setDoc(doc(db, "usuarios", cred.user.uid), {
                usuario,
                email,
                criadoEm: new Date().toISOString(),
                ultimoAcesso: Date.now(),
                totalRegistros: 0
            });

            formCadastro.reset();
            modalCadastro.style.display = 'none';
            cadastroEmAndamento = false;
            await iniciarSessao(cred.user);
        } catch (erro) {
            cadastroEmAndamento = false;
            alert('Erro ao cadastrar: ' + traduzirErroAuth(erro));
        }
    });
}

// --- LOGIN (Firebase Authentication) ---
if (formLogin) {
    formLogin.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!window.firebaseDB) return alert("Aguardando ligação com a nuvem...");

        const email = document.getElementById('login-email').value.trim().toLowerCase();
        const senha = document.getElementById('login-senha').value;
        const { auth, signInWithEmailAndPassword } = window.firebaseDB;

        try {
            await signInWithEmailAndPassword(auth, email, senha);
            formLogin.reset();
            modalLogin.style.display = 'none';
            // O restante acontece no onAuthStateChanged
        } catch (erro) {
            alert('Erro ao entrar: ' + traduzirErroAuth(erro));
        }
    });
}

// --- ENTRAR COM O GOOGLE (conta real: o Google confirma o e-mail da pessoa) ---
async function entrarComGoogle() {
    if (!window.firebaseDB) return alert("Aguardando ligação com a nuvem...");
    const { auth, signInWithPopup, provedorGoogle } = window.firebaseDB;
    try {
        await signInWithPopup(auth, provedorGoogle());
        modalLogin.style.display = 'none';
        modalCadastro.style.display = 'none';
        // O restante acontece no onAuthStateChanged
    } catch (erro) {
        if (erro && (erro.code === 'auth/popup-closed-by-user' || erro.code === 'auth/cancelled-popup-request')) return;
        alert('Erro ao entrar com o Google: ' + traduzirErroAuth(erro));
    }
}

['btn-google-login', 'btn-google-cadastro'].forEach(id => {
    const botao = document.getElementById(id);
    if (botao) botao.addEventListener('click', entrarComGoogle);
});

// Contas do Google não têm senha no PlaniFy: algumas telas se adaptam a isso
function usuarioTemSenha() {
    const user = window.firebaseDB && window.firebaseDB.auth.currentUser;
    return !!user && user.providerData.some(p => p.providerId === 'password');
}

// --- ESQUECI MINHA SENHA ---
const btnEsqueciSenha = document.getElementById('btn-esqueci-senha');
if (btnEsqueciSenha) {
    btnEsqueciSenha.addEventListener('click', async () => {
        if (!window.firebaseDB) return alert("Aguardando ligação com a nuvem...");

        let email = document.getElementById('login-email').value.trim().toLowerCase();
        if (!email) email = (prompt('Digite o e-mail da sua conta:') || '').trim().toLowerCase();
        if (!email) return;

        const { auth, sendPasswordResetEmail } = window.firebaseDB;
        try {
            await sendPasswordResetEmail(auth, email);
            alert('Se existir uma conta com esse e-mail, enviamos um link para redefinir a senha. Confira também a caixa de spam.');
        } catch (erro) {
            alert('Não foi possível enviar: ' + traduzirErroAuth(erro));
        }
    });
}

// --- CONFIGURAÇÕES DA CONTA ---
function abrirConfiguracoes() {
    if (!usuarioUid || !modalConfig) return;
    document.getElementById('cfg-email').textContent = usuarioLogadoEmail;
    document.getElementById('cfg-nome').value = usuarioLogadoNome;
    ['cfg-senha-atual', 'cfg-senha-nova', 'cfg-senha-excluir'].forEach(id => { document.getElementById(id).value = ''; });

    // conta do Google: não tem senha para alterar, e a exclusão confirma pelo Google
    const temSenha = usuarioTemSenha();
    const formSenha = document.getElementById('form-cfg-senha');
    const secaoSenha = formSenha ? formSenha.closest('.cfg-secao') : null;
    if (secaoSenha) secaoSenha.style.display = temSenha ? '' : 'none';
    const campoExcluir = document.getElementById('cfg-senha-excluir');
    const alvoExcluir = campoExcluir.closest('.campo-senha') || campoExcluir; // o avaliacoes.js envolve o campo
    alvoExcluir.style.display = temSenha ? '' : 'none';
    campoExcluir.required = temSenha;
    const avisoGoogle = document.getElementById('cfg-excluir-google');
    if (avisoGoogle) avisoGoogle.style.display = temSenha ? 'none' : '';

    ext('aoAbrirConfiguracoes');
    modalConfig.style.display = 'block';
}

const fecharConfig = document.getElementById('fechar-config');
if (fecharConfig) fecharConfig.addEventListener('click', () => modalConfig.style.display = 'none');

// Operações sensíveis pedem a senha atual de novo
async function reautenticar(senhaAtual) {
    const { auth, EmailAuthProvider, reauthenticateWithCredential } = window.firebaseDB;
    const user = auth.currentUser;
    if (!user) throw new Error('Sessão expirada. Entre novamente.');
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, senhaAtual));
    return user;
}

async function reautenticarComGoogle() {
    const { auth, reauthenticateWithPopup, provedorGoogle } = window.firebaseDB;
    const user = auth.currentUser;
    if (!user) throw new Error('Sessão expirada. Entre novamente.');
    await reauthenticateWithPopup(user, provedorGoogle());
    return user;
}

const formCfgNome = document.getElementById('form-cfg-nome');
if (formCfgNome) {
    formCfgNome.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nome = document.getElementById('cfg-nome').value.trim();
        if (nome.length < 2 || nome.length > 40) return alert('O nome deve ter entre 2 e 40 caracteres.');

        const { auth, db, doc, setDoc, updateProfile } = window.firebaseDB;
        try {
            await updateProfile(auth.currentUser, { displayName: nome });
            await setDoc(doc(db, "usuarios", usuarioUid), { usuario: nome }, { merge: true });
            usuarioLogadoNome = nome;
            boasVindasTitulo.innerText = `Bem-vindo(a), ${usuarioLogadoNome}!`;
            atualizarNotaAoVivo();
            alert('Nome atualizado!');
        } catch (erro) {
            alert('Erro ao atualizar o nome: ' + traduzirErroAuth(erro));
        }
    });
}

const formCfgSenha = document.getElementById('form-cfg-senha');
if (formCfgSenha) {
    formCfgSenha.addEventListener('submit', async (e) => {
        e.preventDefault();
        const atual = document.getElementById('cfg-senha-atual').value;
        const nova = document.getElementById('cfg-senha-nova').value;
        if (nova.length < 6) return alert('A nova senha precisa ter pelo menos 6 caracteres.');
        if (nova === atual) return alert('A nova senha precisa ser diferente da atual.');

        try {
            const user = await reautenticar(atual);
            await window.firebaseDB.updatePassword(user, nova);
            formCfgSenha.reset();
            alert('Senha alterada com sucesso!');
        } catch (erro) {
            alert('Erro ao alterar a senha: ' + traduzirErroAuth(erro));
        }
    });
}

const formCfgExcluir = document.getElementById('form-cfg-excluir');
if (formCfgExcluir) {
    formCfgExcluir.addEventListener('submit', async (e) => {
        e.preventDefault();
        const temSenha = usuarioTemSenha();
        const senha = document.getElementById('cfg-senha-excluir').value;
        if (temSenha && !senha) return alert('Digite a sua senha para confirmar.');

        const { auth, db, doc, deleteDoc, deleteUser } = window.firebaseDB;
        const uidExcluido = usuarioUid;

        // Conta do Google: confirma a identidade pelo Google primeiro (a janela abre logo após o clique)
        let userGoogle = null;
        if (!temSenha) {
            try {
                userGoogle = await reautenticarComGoogle();
            } catch (erro) {
                if (erro && (erro.code === 'auth/popup-closed-by-user' || erro.code === 'auth/cancelled-popup-request')) return;
                return alert('Não foi possível confirmar com o Google: ' + traduzirErroAuth(erro));
            }
        }

        if (!confirm('Tem certeza? Sua conta, agenda, financeiro e lembretes serão apagados para sempre. Isso não pode ser desfeito.')) return;

        try {
            const user = temSenha ? await reautenticar(senha) : userGoogle;

            // trava as gravações automáticas para nada ser recriado depois da exclusão
            excluindoConta = true;
            clearTimeout(timeoutSalvarNuvem);
            pararEscutaDeAvisos();
            pararVerificadorDeLembretes();

            await deleteDoc(doc(db, "dados_usuarios", uidExcluido));
            await deleteDoc(doc(db, "usuarios", uidExcluido));
            await deleteUser(user);

            localStorage.removeItem(`planify_notifs_lidas_${uidExcluido}`);
            localStorage.removeItem(`planify_notifs_ocultas_${uidExcluido}`);
            modalConfig.style.display = 'none';
            limparSessaoLocal();
            excluindoConta = false;
            alert('Sua conta foi excluída.');
        } catch (erro) {
            excluindoConta = false;
            if (auth.currentUser) {
                iniciarEscutaDeAvisos();
                iniciarVerificadorDeLembretes();
            }
            alert('Erro ao excluir a conta: ' + traduzirErroAuth(erro));
        }
    });
}

async function iniciarSessao(user) {
    usuarioUid = user.uid;
    usuarioLogadoEmail = user.email || '';
    usuarioLogadoNome = user.displayName || (user.email ? user.email.split('@')[0] : 'Usuário');

    const { db, doc, getDoc, setDoc } = window.firebaseDB;

    // Registra o acesso (e recria o perfil caso não exista)
    try {
        await setDoc(doc(db, "usuarios", usuarioUid), {
            usuario: usuarioLogadoNome,
            email: usuarioLogadoEmail,
            ultimoAcesso: Date.now()
        }, { merge: true });
    } catch (erro) {
        console.error("Erro ao registrar acesso:", erro);
    }

    // Verifica se é administrador (documento admins/{uid}, criado só pelo Console)
    usuarioEhAdmin = false;
    try {
        const adminSnap = await getDoc(doc(db, "admins", usuarioUid));
        usuarioEhAdmin = adminSnap.exists();
    } catch (erro) {
        usuarioEhAdmin = false;
    }
    if (btnPainelAdmin) btnPainelAdmin.style.display = usuarioEhAdmin ? 'block' : 'none';

    await ativarSessaoLogada();
}

async function ativarSessaoLogada() {
    boasVindasTitulo.innerText = `Bem-vindo(a), ${usuarioLogadoNome}!`;
    telaInicial.classList.remove('ativa');
    telaLogado.classList.add('ativa');
    await carregarDadosDoUsuarioDaNuvem();
    iniciarEscutaDeAvisos();
    renderizarPainelNotificacoes();
    atualizarBotaoNotificacoes();
    iniciarVerificadorDeLembretes();
}

function limparSessaoLocal() {
    clearTimeout(timeoutSalvarNuvem);
    pararEscutaDeAvisos();
    pararVerificadorDeLembretes();
    notifsPessoais = [];
    ext('aoLimparSessao');
    if (modalConfig) modalConfig.style.display = 'none';
    usuarioUid = '';
    usuarioLogadoEmail = '';
    usuarioLogadoNome = '';
    usuarioEhAdmin = false;
    agendaPorSemana = {};
    financeiroPorSemana = {};
    listaLembretes = [];
    saldoConfig = null;
    listaHistoricoNotifs = [];
    if (btnPainelAdmin) btnPainelAdmin.style.display = 'none';
    if (abaBtnAdmin) abaBtnAdmin.style.display = 'none';

    // volta para a aba principal para o próximo login não abrir no admin
    document.querySelectorAll('.btn-aba').forEach(b => b.classList.toggle('ativa', b.dataset.aba === 'aba-principal'));
    document.querySelectorAll('.conteudo-aba').forEach(c => c.classList.toggle('ativa', c.id === 'aba-principal'));

    telaLogado.classList.remove('ativa');
    telaInicial.classList.add('ativa');
}

async function encerrarSessao() {
    clearTimeout(timeoutSalvarNuvem);
    pararEscutaDeAvisos(); // evita erro de permissão depois que o login sair
    await sincronizarAgora(); // garante que nada se perca antes de sair
    try {
        await window.firebaseDB.signOut(window.firebaseDB.auth);
    } catch (erro) {
        console.error("Erro ao sair:", erro);
    }
    limparSessaoLocal();
}

// Mantém a sessão entre recarregamentos da página (o Firebase guarda o login)
function iniciarObservadorDeSessao() {
    const { auth, onAuthStateChanged } = window.firebaseDB;
    onAuthStateChanged(auth, async (user) => {
        if (cadastroEmAndamento) return;
        if (user) {
            await iniciarSessao(user);
        } else {
            limparSessaoLocal();
        }
    });
}

// --- MENU HAMBÚRGUER ---
if (btnMenuHamburguer) {
    btnMenuHamburguer.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdownMenu.classList.toggle('mostrar');
    });
}

window.addEventListener('click', () => {
    if (dropdownMenu && dropdownMenu.classList.contains('mostrar')) {
        dropdownMenu.classList.remove('mostrar');
    }
});

// Obs.: o clique em "Trocar de conta" é assumido pelo contas.js (janela de acesso rápido).
// Este trecho só é usado se o contas.js não carregar.
if (btnTrocarConta) {
    btnTrocarConta.addEventListener('click', async () => {
        dropdownMenu.classList.remove('mostrar');
        const confirmado = await confirmarAcao({
            titulo: 'Trocar de conta?',
            mensagem: `Você vai sair da conta${usuarioLogadoNome ? ' de ' + usuarioLogadoNome : ''} e voltar para a tela de login. Seus dados continuam salvos.`,
            confirmar: 'Trocar de conta'
        });
        if (!confirmado) return;
        await encerrarSessao();
        modalLogin.style.display = 'block';
    });
}

if (btnConfiguracoes) {
    btnConfiguracoes.addEventListener('click', () => {
        dropdownMenu.classList.remove('mostrar');
        abrirConfiguracoes();
    });
}

if (btnDesconectar) {
    btnDesconectar.addEventListener('click', () => {
        dropdownMenu.classList.remove('mostrar');
        encerrarSessao();
    });
}

// SUPORTE
if (btnSuporte) {
    btnSuporte.addEventListener('click', () => {
        dropdownMenu.classList.remove('mostrar');
        window.location.href = "mailto:projetoplanify@gmail.com?subject=Suporte%20PlaniFy";
    });
}

// --- PAINEL ADMIN (liberado só para contas listadas em admins/{uid}; as regras do Firestore reforçam isso) ---
if (btnPainelAdmin) {
    btnPainelAdmin.addEventListener('click', () => {
        dropdownMenu.classList.remove('mostrar');
        if (!usuarioEhAdmin) return;

        if (abaBtnAdmin) abaBtnAdmin.style.display = 'inline-block';

        document.querySelectorAll('.btn-aba').forEach(b => b.classList.remove('ativa'));
        document.querySelectorAll('.conteudo-aba').forEach(c => c.classList.remove('ativa'));

        const abaAdmin = document.getElementById('aba-admin');
        if (abaAdmin) {
            abaAdmin.classList.add('ativa');
            if (abaBtnAdmin) abaBtnAdmin.classList.add('ativa');
            atualizarMetricasAdmin();
            ext('aoAbrirAba', 'aba-admin');
        }
    });
}

async function atualizarMetricasAdmin() {
    if (!window.firebaseDB || !usuarioEhAdmin) return;
    const { db, collection, getDocs } = window.firebaseDB;

    const corpoTabela = document.getElementById('admin-corpo-tabela-usuarios');
    if (corpoTabela) corpoTabela.innerHTML = '<tr><td colspan="3" style="text-align:center;">Carregando dados da nuvem...</td></tr>';

    try {
        // O admin lê apenas os perfis (nome, e-mail e contadores). Nunca agenda nem financeiro.
        const usersSnap = await getDocs(collection(db, "usuarios"));

        const JANELA_ATIVOS = 30 * 60 * 1000; // 30 minutos
        const agora = Date.now();
        let totalUsuarios = 0;
        let ativos = 0;
        let registrosGlobais = 0;
        const listaUsuarios = [];

        usersSnap.forEach((docSnap) => {
            const u = docSnap.data();
            totalUsuarios++;
            registrosGlobais += Number(u.totalRegistros) || 0;
            if (u.ultimoAcesso && agora - u.ultimoAcesso <= JANELA_ATIVOS) ativos++;
            listaUsuarios.push({ uid: docSnap.id, ...u });
        });

        document.getElementById('admin-total-usuarios').textContent = totalUsuarios;
        document.getElementById('admin-usuarios-logados').textContent = `${ativos} (últimos 30 min)`;
        document.getElementById('admin-registros-hoje').textContent = registrosGlobais;

        if (corpoTabela) {
            corpoTabela.innerHTML = '';
            if (listaUsuarios.length === 0) {
                corpoTabela.innerHTML = '<tr><td colspan="3" style="text-align: center; color: #a3c1ad;">Nenhum usuário registrado ainda.</td></tr>';
            } else {
                listaUsuarios.forEach(u => {
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td><span class="admin-avatar" style="display: inline-block; width: 26px; height: 26px; vertical-align: middle; margin-right: 8px; font-size: 12px;"><span class="avatar-perfil"></span></span>${escapeXML(u.usuario || '-')}</td>
                        <td>${escapeXML(u.email || '-')}</td>
                        <td></td>
                    `;

                    // Foto de perfil (vem do perfil.js). Sem o perfil.js, a bolinha some e a lista fica como antes.
                    const caixaAvatar = tr.querySelector('.admin-avatar');
                    const avatar = tr.querySelector('.avatar-perfil');
                    if (window.PlanifyPerfil && avatar) {
                        window.PlanifyPerfil.preencherAvatar(avatar, u.foto, u.usuario);
                    } else if (caixaAvatar) {
                        caixaAvatar.remove();
                    }

                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.textContent = 'Remover dados';
                    btn.style.cssText = 'padding: 4px 8px; background: #e74c3c; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 11px;';
                    btn.addEventListener('click', () => adminRemoverDados(u.uid, u.email));
                    tr.lastElementChild.appendChild(btn);
                    corpoTabela.appendChild(tr);
                });
            }
        }
    } catch (erro) {
        console.error("Erro ao carregar métricas admin:", erro);
        if (corpoTabela) corpoTabela.innerHTML = '<tr><td colspan="3" style="text-align:center; color:#e74c3c;">Sem permissão ou erro ao carregar.</td></tr>';
    }
}

async function adminRemoverDados(uid, email) {
    if (!window.firebaseDB || !usuarioEhAdmin) return;
    if (!confirm(`Remover o perfil e todos os dados de ${email} da nuvem?\n\nObs.: o login em si só pode ser apagado no Console do Firebase (Authentication).`)) return;

    const { db, doc, deleteDoc } = window.firebaseDB;
    try {
        await deleteDoc(doc(db, "dados_usuarios", uid));
        await deleteDoc(doc(db, "usuarios", uid));
        alert('Dados removidos da nuvem.');
        atualizarMetricasAdmin();
    } catch (e) {
        alert('Erro ao remover dados: ' + e.message);
    }
}

// Aviso global para todos os usuários
const formAdminAviso = document.getElementById('form-admin-aviso');
if (formAdminAviso) {
    formAdminAviso.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!window.firebaseDB || !usuarioEhAdmin) return;

        const titulo = document.getElementById('admin-aviso-titulo').value.trim();
        const texto = document.getElementById('admin-aviso-texto').value.trim();
        if (!titulo || !texto) return;

        const { db, doc, setDoc } = window.firebaseDB;
        const idAviso = String(Date.now());

        try {
            await setDoc(doc(db, "avisos_globais", idAviso), {
                titulo: `[AVISO ADMIN] ${titulo}`,
                mensagem: texto,
                horario: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                timestamp: Date.now()
            });

            formAdminAviso.reset();
            alert('Aviso global publicado! Aparecerá no sininho de todos os usuários em tempo real.');
        } catch (erro) {
            alert('Erro ao publicar aviso: ' + erro.message);
        }
    });
}

// Backup dos perfis em JSON (sem senhas e sem dados pessoais de agenda/financeiro)
const btnAdminBackup = document.getElementById('btn-admin-backup');
if (btnAdminBackup) {
    btnAdminBackup.addEventListener('click', async () => {
        if (!window.firebaseDB || !usuarioEhAdmin) return;
        const { db, collection, getDocs } = window.firebaseDB;
        try {
            const usersSnap = await getDocs(collection(db, "usuarios"));
            const backup = [];
            usersSnap.forEach(d => {
                const u = d.data();
                backup.push({ uid: d.id, usuario: u.usuario, email: u.email, criadoEm: u.criadoEm });
            });

            const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `PlaniFy_Backup_Usuarios_${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (erro) {
            alert('Erro ao gerar backup: ' + erro.message);
        }
    });
}

// --- LÓGICA DE ABAS ---
const botoesAba = document.querySelectorAll('.btn-aba');
const conteudosAba = document.querySelectorAll('.conteudo-aba');

botoesAba.forEach(botao => {
    botao.addEventListener('click', () => {
        botoesAba.forEach(btn => btn.classList.remove('ativa'));
        conteudosAba.forEach(conteudo => conteudo.classList.remove('ativa'));

        botao.classList.add('ativa');
        const abaId = botao.getAttribute('data-aba');
        const conteudoAlvo = document.getElementById(abaId);
        if (conteudoAlvo) conteudoAlvo.classList.add('ativa');

        if (abaId === 'aba-financeiro') {
            atualizarEspelhamentoEBalancos();
            atualizarNotaAoVivo();
            const painelResumo = document.getElementById('visao-resumo-financeiro');
            if (painelResumo && painelResumo.classList.contains('ativa')) atualizarResumoSemanal();
        } else if (abaId === 'aba-lembretes') {
            renderizarLembretes();
        } else if (abaId === 'aba-admin') {
            atualizarMetricasAdmin();
        }
        ext('aoAbrirAba', abaId);
    });
});

// --- TABELAS E RESTANTE DA INTERFACE ---
function atualizarCabecalhosDatas() {
    const seletores = ['#aba-organizacao thead th', '#visao-grade-financeira thead th'];
    const hoje = new Date();

    seletores.forEach(seletor => {
        document.querySelectorAll(seletor).forEach((th, indice) => {
            if (indice === 0) return;
            const data = adicionarDias(semanaSelecionada, indice - 1);
            th.innerHTML = `${diasDaSemana[indice - 1]}<span class="data-cabecalho">${formatarDataCurta(data)}</span>`;
            th.classList.toggle('coluna-hoje-cabecalho', mesmoDia(data, hoje));
        });
    });
}

function gerarTabelaAgenda() {
    const corpoTabela = document.getElementById('corpo-tabela-agenda');
    if (!corpoTabela) return;
    corpoTabela.innerHTML = '';

    const chave = chaveDia(semanaSelecionada);
    const hoje = new Date();

    for (let hIndex = 0; hIndex < TOTAL_HORAS; hIndex++) {
        const tr = document.createElement('tr');
        const tdHorario = document.createElement('td');
        tdHorario.textContent = formatarHora(hIndex);
        tdHorario.classList.add('coluna-horario');
        tr.appendChild(tdHorario);

        for (let dia = 0; dia < 7; dia++) {
            const tdDia = document.createElement('td');
            tdDia.contentEditable = "true";
            tdDia.classList.add('celula-agenda');
            tdDia.textContent = textoAgenda(chave, hIndex, dia);

            if (mesmoDia(adicionarDias(semanaSelecionada, dia), hoje)) tdDia.classList.add('coluna-hoje');

            tdDia.addEventListener('input', () => {
                const texto = tdDia.innerText.trim();
                salvarTextoAgenda(hIndex, dia, texto);
                atualizarAtividadeEspelhada(hIndex, dia, texto);
                if (modoAgenda === 'mensal') atualizarCalendario();
                atualizarNotaAoVivo();
            });

            tr.appendChild(tdDia);
        }
        corpoTabela.appendChild(tr);
    }
}

function gerarTabelaFinanceira() {
    const corpoTabela = document.getElementById('corpo-tabela-financeira');
    if (!corpoTabela) return;
    corpoTabela.innerHTML = '';

    const chave = chaveDia(semanaSelecionada);
    const hoje = new Date();

    for (let hIndex = 0; hIndex < TOTAL_HORAS; hIndex++) {
        const tr = document.createElement('tr');
        const tdHorario = document.createElement('td');
        tdHorario.textContent = formatarHora(hIndex);
        tdHorario.classList.add('coluna-horario');
        tr.appendChild(tdHorario);

        for (let dia = 0; dia < 7; dia++) {
            const td = document.createElement('td');
            if (mesmoDia(adicionarDias(semanaSelecionada, dia), hoje)) td.classList.add('coluna-hoje');

            const container = document.createElement('div');
            container.classList.add('celula-financeira-container');

            const spanAtividade = document.createElement('span');
            spanAtividade.classList.add('atividade-info-financeiro');
            spanAtividade.id = `ativ-fin-${hIndex}-${dia}`;
            spanAtividade.textContent = textoAgenda(chave, hIndex, dia) || '-';

            const inputValor = document.createElement('input');
            inputValor.type = 'number';
            inputValor.step = '0.01';
            inputValor.placeholder = 'R$ 0,00';
            inputValor.classList.add('input-valor-financeiro');

            const item = itemFinanceiro(chave, hIndex, dia);
            if (item.valor > 0) {
                inputValor.value = item.valor;
                const catItem = ext('categoriaDe', textoAgenda(chave, hIndex, dia), item);
                if (catItem) inputValor.title = catItem;
                inputValor.classList.add(item.tipo === 'entrada' ? 'valor-entrada' : 'valor-saida');
            }

            const aoMudarValor = () => salvarValorFinanceiro(hIndex, dia, parseFloat(inputValor.value) || 0, inputValor);
            inputValor.addEventListener('input', aoMudarValor);
            inputValor.addEventListener('change', aoMudarValor);

            container.appendChild(spanAtividade);
            container.appendChild(inputValor);
            td.appendChild(container);
            tr.appendChild(td);
        }
        corpoTabela.appendChild(tr);
    }
    gerarLinhaBalancoDiario();
    calcularBalancos();
}

function gerarLinhaBalancoDiario() {
    const linhaBalanco = document.getElementById('linha-balanco-diario');
    if (!linhaBalanco) return;
    linhaBalanco.innerHTML = '<td><strong>Balanço do Dia</strong></td>';
    const hoje = new Date();

    for (let dia = 0; dia < 7; dia++) {
        const tdBalanco = document.createElement('td');
        tdBalanco.id = `balanco-dia-${dia}`;
        tdBalanco.style.fontWeight = 'bold';
        tdBalanco.textContent = 'R$ 0,00';
        if (mesmoDia(adicionarDias(semanaSelecionada, dia), hoje)) tdBalanco.classList.add('coluna-hoje');
        linhaBalanco.appendChild(tdBalanco);
    }
}

const btnsTipoTransacao = document.querySelectorAll('.btn-tipo-transacao');
btnsTipoTransacao.forEach(btn => {
    btn.addEventListener('click', () => {
        btnsTipoTransacao.forEach(b => b.classList.remove('ativa'));
        btn.classList.add('ativa');
        tipoTransacaoAtual = btn.getAttribute('data-tipo');
    });
});

const btnsVisao = document.querySelectorAll('.btn-visao');
btnsVisao.forEach(btn => {
    btn.addEventListener('click', () => {
        btnsVisao.forEach(b => b.classList.remove('ativa'));
        btn.classList.add('ativa');
        const visao = btn.getAttribute('data-visao');
        const painelGrade = document.getElementById('visao-grade-financeira');
        const painelResumo = document.getElementById('visao-resumo-financeiro');
        if (visao === 'grade') {
            painelGrade.classList.add('ativa');
            painelResumo.classList.remove('ativa');
        } else {
            painelGrade.classList.remove('ativa');
            painelResumo.classList.add('ativa');
            atualizarResumoSemanal();
        }
    });
});

function salvarValorFinanceiro(hIndex, diaIndex, valor, inputElement) {
    const chave = chaveDia(semanaSelecionada);
    const campo = `${hIndex}-${diaIndex}`;
    if (!financeiroPorSemana[chave]) financeiroPorSemana[chave] = {};

    if (valor <= 0) {
        delete financeiroPorSemana[chave][campo];
        inputElement.classList.remove('valor-entrada', 'valor-saida');
    } else {
        financeiroPorSemana[chave][campo] = { valor, tipo: tipoTransacaoAtual };
        inputElement.classList.toggle('valor-entrada', tipoTransacaoAtual === 'entrada');
        inputElement.classList.toggle('valor-saida', tipoTransacaoAtual !== 'entrada');
    }
    if (Object.keys(financeiroPorSemana[chave]).length === 0) delete financeiroPorSemana[chave];
    sincronizarDadosComNuvem();
    calcularBalancos();
    atualizarNotaAoVivo();
    ext('aoMudarFinanceiro');
}

function atualizarAtividadeEspelhada(hIndex, diaIndex, texto) {
    const span = document.getElementById(`ativ-fin-${hIndex}-${diaIndex}`);
    if (span) span.textContent = texto !== '' ? texto : '-';
}

function atualizarEspelhamentoEBalancos() {
    const chave = chaveDia(semanaSelecionada);
    for (let hIndex = 0; hIndex < TOTAL_HORAS; hIndex++) {
        for (let dia = 0; dia < 7; dia++) {
            atualizarAtividadeEspelhada(hIndex, dia, textoAgenda(chave, hIndex, dia));
        }
    }
    calcularBalancos();
}

function calcularBalancos() {
    const dados = financeiroPorSemana[chaveDia(semanaSelecionada)] || {};
    let totalEntradasGeral = 0;
    let totalSaidasGeral = 0;

    for (let dia = 0; dia < 7; dia++) {
        let balancoDia = 0;
        for (let hIndex = 0; hIndex < TOTAL_HORAS; hIndex++) {
            const item = dados[`${hIndex}-${dia}`];
            if (item && item.valor > 0) {
                if (item.tipo === 'entrada') { balancoDia += item.valor; totalEntradasGeral += item.valor; }
                else { balancoDia -= item.valor; totalSaidasGeral += item.valor; }
            }
        }
        const tdBalanco = document.getElementById(`balanco-dia-${dia}`);
        if (tdBalanco) {
            tdBalanco.textContent = `R$ ${balancoDia.toFixed(2)}`;
            tdBalanco.style.color = balancoDia > 0 ? '#2ecc71' : (balancoDia < 0 ? '#e74c3c' : '');
        }
    }

    const resEntradas = document.getElementById('resumo-total-entradas');
    const resSaidas = document.getElementById('resumo-total-saidas');
    const resBalanco = document.getElementById('resumo-balanco-geral');
    if (resEntradas) resEntradas.textContent = `R$ ${totalEntradasGeral.toFixed(2)}`;
    if (resSaidas) resSaidas.textContent = `R$ ${totalSaidasGeral.toFixed(2)}`;
    const balancoGeral = totalEntradasGeral - totalSaidasGeral;
    if (resBalanco) {
        resBalanco.textContent = `R$ ${balancoGeral.toFixed(2)}`;
        resBalanco.style.color = balancoGeral >= 0 ? '#2ecc71' : '#e74c3c';
    }
}

function atualizarResumoSemanal() {
    const listaDetalhes = document.getElementById('detalhes-lista-financeira');
    if (!listaDetalhes) return;
    listaDetalhes.innerHTML = '';
    let encontrouTransacao = false;
    const chave = chaveDia(semanaSelecionada);

    for (let dia = 0; dia < 7; dia++) {
        const dataDoDia = adicionarDias(semanaSelecionada, dia);
        for (let hIndex = 0; hIndex < TOTAL_HORAS; hIndex++) {
            const item = itemFinanceiro(chave, hIndex, dia);
            if (item.valor > 0) {
                encontrouTransacao = true;
                const horaText = formatarHora(hIndex);
                const nomeAtividade = textoAgenda(chave, hIndex, dia) || 'Sem nome';
                const cor = item.tipo === 'entrada' ? '#2ecc71' : '#e74c3c';
                const sinal = item.tipo === 'entrada' ? '+' : '-';

                const divItem = document.createElement('div');
                divItem.classList.add('item-transacao-detalhe');
                divItem.innerHTML = `
                    <span><strong>${diasDaSemana[dia]} ${formatarDataCurta(dataDoDia)} (${horaText})</strong> - ${escapeXML(nomeAtividade)}${' · ' + escapeXML(ext('categoriaDe', textoAgenda(chave, hIndex, dia), item) || 'Outros')}</span>
                    <span style="color: ${cor};"><strong>${sinal} R$ ${item.valor.toFixed(2)}</strong></span>
                `;
                listaDetalhes.appendChild(divItem);
            }
        }
    }
    if (!encontrouTransacao) listaDetalhes.innerHTML = '<p style="text-align: center; color: #aaaaaa; padding: 10px;">Nenhuma movimentação lançada nesta semana.</p>';
    ext('aoAtualizarResumo');
}

function irParaSemana(dataQualquer) {
    semanaSelecionada = inicioDaSemana(dataQualquer);
    mesExibido = mesDaSemana(semanaSelecionada);
    renderizarSemana();
}

function selecionarSemanaNoCalendario(inicioSemana) {
    semanaSelecionada = inicioDaSemana(inicioSemana);
    definirModoAgenda('semanal');
    renderizarSemana();
}

function descreverSemana() {
    const fim = adicionarDias(semanaSelecionada, 6);
    const mudaDeAno = semanaSelecionada.getFullYear() !== fim.getFullYear();
    const inicioTexto = mudaDeAno ? formatarDataCompleta(semanaSelecionada) : formatarDataCurta(semanaSelecionada);
    const titulo = `Semana de ${inicioTexto} a ${formatarDataCompleta(fim)}`;
    const diferenca = Math.round((semanaSelecionada - inicioDaSemana(new Date())) / (7 * 24 * 60 * 60 * 1000));
    let subtitulo = diferenca === 0 ? 'Semana atual' : (diferenca === 1 ? 'Próxima semana' : (diferenca === -1 ? 'Semana passada' : (diferenca > 1 ? `Daqui a ${diferenca} semanas` : `Há ${Math.abs(diferenca)} semanas`)));
    return { titulo, subtitulo };
}

function atualizarNavegadoresSemana() {
    const { titulo, subtitulo } = descreverSemana();
    document.querySelectorAll('.semana-titulo').forEach(el => el.textContent = titulo);
    document.querySelectorAll('.semana-sub').forEach(el => el.textContent = subtitulo);
}

function atualizarCalendario() {
    const grade = document.getElementById('calendario-grade');
    const tituloMes = document.getElementById('titulo-mes');
    if (!grade || !tituloMes) return;

    const ano = mesExibido.getFullYear();
    const mes = mesExibido.getMonth();
    tituloMes.textContent = `${nomesDosMeses[mes]} de ${ano}`;
    grade.innerHTML = '';

    const cabecalho = document.createElement('div');
    cabecalho.classList.add('calendario-dias-semana');
    diasAbreviados.forEach(nome => {
        const span = document.createElement('span');
        span.textContent = nome;
        cabecalho.appendChild(span);
    });
    grade.appendChild(cabecalho);

    const ultimoDoMes = new Date(ano, mes + 1, 0);
    const chaveSelecionada = chaveDia(semanaSelecionada);
    const hoje = new Date();
    let inicioLinha = inicioDaSemana(new Date(ano, mes, 1));

    while (inicioLinha <= ultimoDoMes) {
        const inicioDestaLinha = inicioLinha;
        const chaveLinha = chaveDia(inicioDestaLinha);
        const anotacoes = agendaPorSemana[chaveLinha] || {};
        const camposPreenchidos = Object.keys(anotacoes);

        const linha = document.createElement('div');
        linha.classList.add('calendario-semana');
        if (chaveLinha === chaveSelecionada) linha.classList.add('selecionada');

        for (let d = 0; d < 7; d++) {
            const data = adicionarDias(inicioDestaLinha, d);
            const celula = document.createElement('div');
            celula.classList.add('calendario-dia');
            if (data.getMonth() !== mes) celula.classList.add('fora-do-mes');
            if (mesmoDia(data, hoje)) celula.classList.add('hoje');
            if (camposPreenchidos.some(campo => campo.endsWith(`-${d}`))) celula.classList.add('tem-atividade');
            const numero = document.createElement('span');
            numero.textContent = data.getDate();
            celula.appendChild(numero);
            linha.appendChild(celula);
        }

        linha.addEventListener('click', () => selecionarSemanaNoCalendario(inicioDestaLinha));
        grade.appendChild(linha);
        inicioLinha = adicionarDias(inicioLinha, 7);
    }
}

function renderizarSemana() {
    atualizarCabecalhosDatas();
    gerarTabelaAgenda();
    gerarTabelaFinanceira();
    atualizarNavegadoresSemana();
    atualizarCalendario();
    const painelResumo = document.getElementById('visao-resumo-financeiro');
    if (painelResumo && painelResumo.classList.contains('ativa')) atualizarResumoSemanal();
    atualizarNotaAoVivo();
    ext('aoRenderizarSemana');
}

document.addEventListener('click', (e) => {
    const botao = e.target.closest('[data-nav]');
    if (!botao) return;
    const acao = botao.dataset.nav;
    if (acao === 'anterior') irParaSemana(adicionarDias(semanaSelecionada, -7));
    else if (acao === 'proxima') irParaSemana(adicionarDias(semanaSelecionada, 7));
    else if (acao === 'hoje') irParaSemana(new Date());
});

function definirModoAgenda(modo) {
    modoAgenda = modo;
    document.querySelectorAll('.btn-modo-agenda').forEach(b => b.classList.toggle('ativa', b.dataset.modo === modo));
    const painel = document.getElementById('painel-calendario');
    if (painel) painel.classList.toggle('oculto', modo !== 'mensal');
    if (modo === 'mensal') { mesExibido = mesDaSemana(semanaSelecionada); atualizarCalendario(); }
}

document.querySelectorAll('.btn-modo-agenda').forEach(b => b.addEventListener('click', () => definirModoAgenda(b.dataset.modo)));

const btnMesAnterior = document.getElementById('btn-mes-anterior');
const btnMesProximo = document.getElementById('btn-mes-proximo');
if (btnMesAnterior) btnMesAnterior.addEventListener('click', () => { mesExibido = new Date(mesExibido.getFullYear(), mesExibido.getMonth() - 1, 1); atualizarCalendario(); });
if (btnMesProximo) btnMesProximo.addEventListener('click', () => { mesExibido = new Date(mesExibido.getFullYear(), mesExibido.getMonth() + 1, 1); atualizarCalendario(); });

// --- NOTA EM PDF ---
let temporizadorNota = null;
let urlPreviaAtual = null;

function coletarDadosDaNota() {
    const chave = chaveDia(semanaSelecionada);
    const dias = [];
    for (let dia = 0; dia < 7; dia++) {
        const semanaAgenda = agendaPorSemana[chave] || {};
        const semanaFin = financeiroPorSemana[chave] || {};
        const itensDoDia = [];
        for (let hIndex = 0; hIndex < TOTAL_HORAS; hIndex++) {
            const campo = `${hIndex}-${dia}`;
            const atividade = (semanaAgenda[campo] || '').trim();
            const fin = semanaFin[campo];
            const valorNum = fin && Number(fin.valor) > 0 ? Number(fin.valor) : 0;
            const tipoValido = fin && (fin.tipo === 'entrada' || fin.tipo === 'saida') ? fin.tipo : '';
            if (atividade !== '' || valorNum > 0) {
                itensDoDia.push({ hora: formatarHora(hIndex), atividade: (atividade || 'Lançamento financeiro') + (valorNum > 0 ? ` (${ext('categoriaDe', atividade, fin) || 'Outros'})` : ''), tipo: valorNum > 0 ? tipoValido : '', valor: valorNum });
            }
        }
        dias.push({ itens: itensDoDia });
    }
    return { usuario: usuarioLogadoNome || 'Usuário PlaniFy', semanaInicio: semanaSelecionada, emissao: new Date(), dias };
}

function atualizarNotaAoVivo() {
    const status = document.getElementById('nota-status');
    const iframe = document.getElementById('iframe-previa-nota');
    if (!window.PlanifyNota) return;
    if (temporizadorNota) clearTimeout(temporizadorNota);
    temporizadorNota = setTimeout(() => {
        try {
            const resultado = window.PlanifyNota.gerarNotaPDF(coletarDadosDaNota());
            const blob = new Blob([resultado.bytes], { type: 'application/pdf' });
            if (urlPreviaAtual) URL.revokeObjectURL(urlPreviaAtual);
            urlPreviaAtual = URL.createObjectURL(blob);
            if (iframe) iframe.src = urlPreviaAtual;
            if (status) {
                status.textContent = `Nota atualizada · ${resultado.resumo.registros} registros · Saldo: ${window.PlanifyNota.moedaComSinal(resultado.resumo.saldo)}`;
                status.style.color = '#2ecc71';
            }
        } catch (erro) {}
    }, 250);
}

const btnPreviaNota = document.getElementById('btn-previa-nota');
const painelPreviaNota = document.getElementById('painel-previa-nota');
const btnFecharPrevia = document.getElementById('btn-fechar-previa');
const btnBaixarNota = document.getElementById('btn-baixar-nota');
const menuFormatosNota = document.getElementById('menu-formatos-nota');

if (btnPreviaNota && painelPreviaNota) btnPreviaNota.addEventListener('click', () => { painelPreviaNota.classList.toggle('oculto'); if (!painelPreviaNota.classList.contains('oculto')) atualizarNotaAoVivo(); });
if (btnFecharPrevia && painelPreviaNota) btnFecharPrevia.addEventListener('click', () => painelPreviaNota.classList.add('oculto'));

if (btnBaixarNota && menuFormatosNota) {
    btnBaixarNota.addEventListener('click', (e) => { e.stopPropagation(); const aberto = menuFormatosNota.classList.toggle('oculto'); btnBaixarNota.setAttribute('aria-expanded', !aberto); });
    window.addEventListener('click', () => { if (!menuFormatosNota.classList.contains('oculto')) { menuFormatosNota.classList.add('oculto'); btnBaixarNota.setAttribute('aria-expanded', 'false'); } });
    menuFormatosNota.querySelectorAll('button[data-formato]').forEach(b => {
        b.addEventListener('click', () => {
            const formato = b.dataset.formato;
            menuFormatosNota.classList.add('oculto');
            if (formato === 'pdf') {
                const resultado = window.PlanifyNota.gerarNotaPDF(coletarDadosDaNota());
                const url = URL.createObjectURL(new Blob([resultado.bytes], { type: 'application/pdf' }));
                const a = document.createElement('a'); a.href = url; a.download = resultado.nomeArquivo; a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            } else if (formato === 'xlsx') {
                ext('baixarExcel');
            }
        });
    });
}

function escapeXML(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// --- LEMBRETES (SINCRONIZADOS NA NUVEM) ---
const formNovoLembrete = document.getElementById('form-novo-lembrete');
const containerListaLembretes = document.getElementById('container-lista-lembretes');
const btnAtivarNotificacoes = document.getElementById('btn-ativar-notificacoes');

if (formNovoLembrete) {
    formNovoLembrete.addEventListener('submit', (e) => {
        e.preventDefault();
        const titulo = document.getElementById('lembrete-titulo').value.trim();
        const valor = parseFloat(document.getElementById('lembrete-valor').value) || 0;
        const data = document.getElementById('lembrete-data').value;
        const hora = document.getElementById('lembrete-hora').value;

        if (!titulo || !data || !hora) return;
        const mensal = !!(document.getElementById('lembrete-mensal') || {}).checked;
        const novo = { id: Date.now(), titulo, valor, data, hora, concluido: false };
        if (mensal) { novo.mensal = true; novo.diaMes = Number(data.split('-')[2]); }
        listaLembretes.push(novo);
        sincronizarDadosComNuvem();
        formNovoLembrete.reset();
        renderizarLembretes();
    });
}

function renderizarLembretes() {
    if (!containerListaLembretes) return;
    containerListaLembretes.innerHTML = '';
    if (listaLembretes.length === 0) {
        containerListaLembretes.innerHTML = '<p class="notif-vazia">Nenhum lembrete de pagamento agendado</p>';
        return;
    }

    const ordenados = [...listaLembretes].sort((a, b) => `${a.data}T${a.hora}`.localeCompare(`${b.data}T${b.hora}`));

    ordenados.forEach(l => {
        const card = document.createElement('div');
        card.classList.add('card-item-lembrete');
        if (l.concluido) card.classList.add('pago');
        else if (l.disparado) card.classList.add('disparado');
        card.innerHTML = `
            <div class="info-lembrete">
                <h4>${escapeXML(l.titulo)}</h4>
                <p>R$ ${Number(l.valor).toFixed(2)} · ${escapeXML(formatarDataISO(l.data))} às ${escapeXML(l.hora)}${l.disparado && !l.concluido ? ' · ⏰ avisado' : ''}${l.mensal ? ' · 🔁 todo mês' : ''}</p>
            </div>
            <div class="acoes-lembrete">
                <button class="btn-acao-lembrete" onclick="alternarLembrete(${Number(l.id)})">✓</button>
                <button class="btn-acao-lembrete" onclick="excluirLembrete(${Number(l.id)})">🗑</button>
            </div>
        `;
        containerListaLembretes.appendChild(card);
    });
}

window.alternarLembrete = (id) => {
    listaLembretes = listaLembretes.map(l => l.id === id ? { ...l, concluido: !l.concluido } : l);
    // pago antes da hora: o aviso do mês seguinte já fica agendado
    const marcado = listaLembretes.find(l => l.id === id);
    if (marcado && marcado.concluido && marcado.mensal) criarProximaOcorrencia(marcado);
    sincronizarDadosComNuvem();
    renderizarLembretes();
};

window.excluirLembrete = (id) => {
    listaLembretes = listaLembretes.filter(l => l.id !== id);
    sincronizarDadosComNuvem();
    renderizarLembretes();
};

function atualizarBotaoNotificacoes() {
    if (!btnAtivarNotificacoes) return;
    if (!('Notification' in window)) { btnAtivarNotificacoes.style.display = 'none'; return; }
    if (Notification.permission === 'granted') btnAtivarNotificacoes.textContent = '✅ Notificações do navegador ativadas';
    else if (Notification.permission === 'denied') btnAtivarNotificacoes.textContent = '🚫 Bloqueadas no navegador';
    else btnAtivarNotificacoes.textContent = '🔔 Ativar Notificações do Navegador';
}

if (btnAtivarNotificacoes) {
    btnAtivarNotificacoes.addEventListener('click', async () => {
        if (!('Notification' in window)) return;
        try { await Notification.requestPermission(); } catch (e) {}
        atualizarBotaoNotificacoes();
    });
}

// --- DISPARO AUTOMÁTICO DOS LEMBRETES ---
function formatarDataISO(iso) {
    const partes = String(iso || '').split('-');
    return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : String(iso || '');
}

function mostrarToast(mensagem) {
    let area = document.getElementById('area-toasts');
    if (!area) {
        area = document.createElement('div');
        area.id = 'area-toasts';
        document.body.appendChild(area);
    }

    const toast = document.createElement('div');
    toast.className = 'toast-planify';
    toast.setAttribute('role', 'status');
    toast.textContent = mensagem;

    let fechado = false;
    let relogio = null;

    const fechar = () => {
        if (fechado) return;
        fechado = true;
        clearTimeout(relogio);
        toast.classList.remove('visivel');
        toast.classList.add('saindo');                       // some com fade e encolhendo
        toast.addEventListener('transitionend', () => toast.remove(), { once: true });
        setTimeout(() => toast.remove(), 700);               // garantia
    };
    const agendar = (ms) => { clearTimeout(relogio); relogio = setTimeout(fechar, ms); };

    toast.addEventListener('click', fechar);
    toast.addEventListener('pointerenter', () => clearTimeout(relogio)); // parou o mouse em cima: espera
    toast.addEventListener('pointerleave', () => { if (!fechado) agendar(1500); });

    area.appendChild(toast);
    requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add('visivel')));
    agendar(5000);
}

function notificarNoNavegador(titulo, corpo) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try { new Notification('⏰ Lembrete de pagamento: ' + titulo, { body: corpo }); } catch (e) {}
}

// Soma meses a uma data AAAA-MM-DD mantendo o dia original (31 vira 28/29/30 nos meses curtos)
function somarMesesISO(iso, meses, diaMes) {
    const [ano, mes, dia] = iso.split('-').map(Number);
    const alvo = new Date(ano, mes - 1 + meses, 1);
    const ultimoDia = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
    const diaFinal = Math.min(diaMes || dia, ultimoDia);
    return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(diaFinal).padStart(2, '0')}`;
}

// Cria o próximo lembrete de um lembrete mensal (só uma vez por lembrete)
function criarProximaOcorrencia(l) {
    if (!l.mensal || l.proximoCriado) return null;
    const agora = new Date();
    let proxima = somarMesesISO(l.data, 1, l.diaMes);
    let seguranca = 0;
    // se o site ficou meses fechado, pula direto para o próximo mês que ainda não venceu
    while (new Date(`${proxima}T${l.hora}`) <= agora && seguranca++ < 240) proxima = somarMesesISO(proxima, 1, l.diaMes);

    l.proximoCriado = true;
    const nova = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        titulo: l.titulo, valor: l.valor, data: proxima, hora: l.hora,
        concluido: false, disparado: false, mensal: true,
        diaMes: l.diaMes || Number(l.data.split('-')[2])
    };
    listaLembretes.push(nova);
    return nova;
}

function verificarLembretes() {
    if (!usuarioUid) return;
    const agora = new Date();
    let mudou = false;

    [...listaLembretes].forEach(l => {
        if (l.concluido || l.disparado) return;
        const alvo = new Date(`${l.data}T${l.hora}`);
        if (isNaN(alvo.getTime()) || alvo > agora) return;

        l.disparado = true;
        mudou = true;
        if (l.mensal) criarProximaOcorrencia(l); // agenda o mês seguinte (mesmo dia e hora)
        const texto = `R$ ${Number(l.valor).toFixed(2)} · ${formatarDataISO(l.data)} às ${l.hora}`;
        notifsPessoais.unshift({ id: l.id, titulo: l.titulo, texto, timestamp: Date.now() });
        notificarNoNavegador(l.titulo, texto);
        mostrarToast(`⏰ ${l.titulo} — ${texto}`);
    });

    if (mudou) {
        notifsPessoais = notifsPessoais.slice(0, 30);
        sincronizarDadosComNuvem();
        renderizarLembretes();
        renderizarPainelNotificacoes();
    }
}

function iniciarVerificadorDeLembretes() {
    verificarLembretes(); // os que venceram com o site fechado avisam assim que a conta abre
    if (!intervaloLembretes) intervaloLembretes = setInterval(verificarLembretes, 30000);
}

function pararVerificadorDeLembretes() {
    if (intervaloLembretes) {
        clearInterval(intervaloLembretes);
        intervaloLembretes = null;
    }
}

// INICIALIZAÇÃO: espera o Firebase ficar pronto e passa a observar o login
if (window.firebaseDB) {
    iniciarObservadorDeSessao();
} else {
    window.addEventListener('firebasePronto', iniciarObservadorDeSessao);
}
