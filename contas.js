// =====================================================
// PlaniFy - contas.js
// "Trocar de conta" com acesso rápido:
//  - guarda as contas já usadas neste aparelho (nome e e-mail, nunca a senha);
//  - ao tocar numa conta guardada, entra direto, sem digitar a senha;
//  - "Entrar com outra conta" adiciona uma nova sem deslogar a atual.
//
// Como funciona: cada conta guardada usa a sua própria "instância" do Firebase
// (chamada de slot). Trocar de conta = escolher outro slot e recarregar a página.
// O index.html é quem cria a instância do slot ativo.
// =====================================================
(function () {
    'use strict';

    const CHAVE_LISTA = 'planify_contas';
    const CHAVE_ATIVA = 'planify_conta_ativa';
    const CHAVE_ABRIR_LOGIN = 'planify_abrir_login';

    function esc(texto) {
        return String(texto == null ? '' : texto)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function slotAtivo() {
        return (window.firebaseDB && window.firebaseDB.slot) || 'principal';
    }

    // ---------- lista de contas guardadas (só neste aparelho) ----------
    function lerLista() {
        try {
            const lista = JSON.parse(localStorage.getItem(CHAVE_LISTA) || '[]');
            return Array.isArray(lista)
                ? lista.filter(c => c && typeof c.slot === 'string' && c.uid)
                : [];
        } catch (e) { return []; }
    }

    function gravarLista(lista) {
        try { localStorage.setItem(CHAVE_LISTA, JSON.stringify(lista)); } catch (e) {}
    }

    // Encerra a sessão de um slot (o ativo ou um guardado) sem recarregar a página
    async function sairDoSlot(slot) {
        try {
            const fb = window.firebaseDB;
            const auth = slot === slotAtivo() ? fb.auth : fb.abrirAuthDeSlot(slot);
            if (typeof auth.authStateReady === 'function') await auth.authStateReady();
            await fb.signOut(auth);
        } catch (erro) {
            console.error('Erro ao encerrar a conta guardada:', erro);
        }
    }

    function registrarConta(user) {
        const slot = slotAtivo();
        const nome = user.displayName || (user.email ? user.email.split('@')[0] : 'Usuário');
        let lista = lerLista();

        // a mesma conta já estava guardada em outro slot: fica só esta e a outra sessão é encerrada
        lista.filter(c => c.uid === user.uid && c.slot !== slot).forEach(c => sairDoSlot(c.slot));
        lista = lista.filter(c => c.uid !== user.uid || c.slot === slot);

        const entrada = { slot, uid: user.uid, email: user.email || '', nome };
        const posicao = lista.findIndex(c => c.slot === slot);
        if (posicao >= 0) lista[posicao] = entrada; else lista.push(entrada);
        gravarLista(lista);
    }

    // ---------- trocar / adicionar ----------
    async function salvarPendencias() {
        // garante que nada digitado se perca antes de recarregar
        if (typeof sincronizarAgora === 'function') {
            try { await sincronizarAgora(); } catch (e) {}
        }
    }

    async function trocarPara(slot) {
        if (slot === slotAtivo()) return fecharModal();
        await salvarPendencias();
        try { localStorage.setItem(CHAVE_ATIVA, slot); } catch (e) {}
        location.reload();
    }

    async function adicionarOutraConta() {
        await salvarPendencias();
        const slot = 'conta-' + Date.now().toString(36);
        try {
            localStorage.setItem(CHAVE_ATIVA, slot);
            localStorage.setItem(CHAVE_ABRIR_LOGIN, '1');
        } catch (e) {}
        location.reload();
    }

    async function removerConta(conta) {
        let confirmado = true;
        if (typeof confirmarAcao === 'function') {
            confirmado = await confirmarAcao({
                titulo: 'Remover esta conta?',
                mensagem: `${conta.nome} será desconectada deste aparelho. Para entrar de novo, será preciso digitar a senha.`,
                confirmar: 'Remover',
                perigo: true
            });
        } else {
            confirmado = window.confirm('Remover esta conta deste aparelho?');
        }
        if (!confirmado) return;

        await sairDoSlot(conta.slot);
        gravarLista(lerLista().filter(c => c.slot !== conta.slot));
        renderizarLista();
        renderizarContasNoLogin();
    }

    // ---------- janela "Trocar de conta" ----------
    const modal = document.createElement('div');
    modal.id = 'modal-contas';
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-conteudo modal-contas-conteudo">
            <span class="fechar" id="fechar-contas">&times;</span>
            <h2>Trocar de conta</h2>
            <p class="cfg-ajuda" style="text-align:center;">Toque numa conta para entrar direto, sem digitar a senha.</p>
            <div class="contas-lista" id="contas-lista"></div>
            <button type="button" id="btn-outra-conta" class="btn-outra-conta">➕ Entrar com outra conta</button>
        </div>`;
    document.body.appendChild(modal);

    function abrirModal() {
        renderizarLista();
        modal.style.display = 'block';
    }

    function fecharModal() {
        modal.style.display = 'none';
    }

    modal.querySelector('#fechar-contas').addEventListener('click', fecharModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) fecharModal(); });
    modal.querySelector('#btn-outra-conta').addEventListener('click', adicionarOutraConta);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.style.display === 'block') fecharModal();
    });

    function criarItem(conta, { atual, comRemover }) {
        const inicial = ((conta.nome || '?').trim().charAt(0) || '?').toUpperCase();
        const item = document.createElement('div');
        item.className = 'conta-item' + (atual ? ' atual' : '');
        item.innerHTML = `
            <span class="conta-avatar">${esc(inicial)}</span>
            <span class="conta-dados">
                <strong>${esc(conta.nome)}</strong>
                <small>${esc(conta.email)}</small>
            </span>
            ${atual ? '<span class="conta-badge">Conta atual</span>' : ''}`;

        // foto de perfil (guardada neste aparelho pelo perfil.js)
        const avatar = item.querySelector('.conta-avatar');
        if (avatar && window.PlanifyPerfil) {
            let foto = '';
            try { foto = localStorage.getItem('planify_foto_' + conta.uid) || ''; } catch (e) {}
            window.PlanifyPerfil.preencherAvatar(avatar, foto, conta.nome);
        }

        if (!atual) {
            item.setAttribute('role', 'button');
            item.tabIndex = 0;
            const entrar = () => trocarPara(conta.slot);
            item.addEventListener('click', entrar);
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); entrar(); }
            });

            if (comRemover) {
                const remover = document.createElement('button');
                remover.type = 'button';
                remover.className = 'conta-remover';
                remover.title = 'Remover deste aparelho';
                remover.setAttribute('aria-label', 'Remover ' + conta.nome + ' deste aparelho');
                remover.textContent = '✕';
                remover.addEventListener('click', (e) => { e.stopPropagation(); removerConta(conta); });
                item.appendChild(remover);
            }
        }
        return item;
    }

    function renderizarLista() {
        const caixa = modal.querySelector('#contas-lista');
        caixa.innerHTML = '';
        const ativo = slotAtivo();
        const lista = lerLista().sort((a, b) => (b.slot === ativo) - (a.slot === ativo));

        if (!lista.length) {
            caixa.innerHTML = '<p class="notif-vazia">Nenhuma conta guardada ainda.</p>';
            return;
        }
        lista.forEach(c => caixa.appendChild(criarItem(c, { atual: c.slot === ativo, comRemover: true })));
    }

    // ---------- contas guardadas dentro da janela de Login (quando está deslogado) ----------
    let caixaLogin = null;

    function renderizarContasNoLogin() {
        const conteudo = document.querySelector('#modal-login .modal-conteudo');
        if (!conteudo) return;

        if (!caixaLogin) {
            caixaLogin = document.createElement('div');
            caixaLogin.id = 'contas-salvas-login';
            caixaLogin.className = 'contas-salvas-login';
            caixaLogin.innerHTML = '<p class="cfg-ajuda">Contas neste aparelho. Toque para entrar direto:</p><div class="contas-lista"></div>';
            const titulo = conteudo.querySelector('h2');
            conteudo.insertBefore(caixaLogin, titulo ? titulo.nextSibling : conteudo.firstChild);
        }

        const lista = lerLista().filter(c => c.slot !== slotAtivo());
        const area = caixaLogin.querySelector('.contas-lista');
        area.innerHTML = '';
        caixaLogin.style.display = lista.length ? 'block' : 'none';
        lista.forEach(c => area.appendChild(criarItem(c, { atual: false, comRemover: false })));
    }

    // O botão "Trocar de conta" do menu passa a abrir esta janela (em vez de deslogar)
    document.addEventListener('click', (e) => {
        const botao = e.target.closest && e.target.closest('#btn-trocar-conta');
        if (!botao) return;
        e.stopPropagation(); // impede o comportamento antigo do script.js
        const menu = document.getElementById('dropdown-menu');
        if (menu) menu.classList.remove('mostrar');
        abrirModal();
    }, true);

    // ---------- acompanha o login para guardar a conta ----------
    function iniciar() {
        const { auth, onAuthStateChanged } = window.firebaseDB;
        onAuthStateChanged(auth, (user) => {
            if (user) {
                registrarConta(user);
            } else {
                // saiu desta conta (ou ela foi excluída): tira do acesso rápido
                const slot = slotAtivo();
                gravarLista(lerLista().filter(c => c.slot !== slot));

                // veio de "Entrar com outra conta": já abre a janela de login
                let abrir = false;
                try {
                    abrir = localStorage.getItem(CHAVE_ABRIR_LOGIN) === '1';
                    localStorage.removeItem(CHAVE_ABRIR_LOGIN);
                } catch (e) {}
                if (abrir) {
                    const login = document.getElementById('modal-login');
                    if (login) login.style.display = 'block';
                }
            }
            renderizarContasNoLogin();
            if (modal.style.display === 'block') renderizarLista();
        });
    }

    if (window.firebaseDB) iniciar();
    else window.addEventListener('firebasePronto', iniciar);
})();
