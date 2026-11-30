// =====================================================
// PlaniFy - avaliacoes.js
// 1) Botão de mostrar/ocultar senha em todos os campos de senha
// 2) Avaliação do site (0 a 5 estrelas + comentário) -> Firestore + e-mail
// 3) Área "Avaliações" no Painel Admin
// =====================================================
(function () {
    'use strict';

    // ---------- CONFIGURAÇÃO DO E-MAIL (EmailJS) ----------
    // Cole aqui os 3 códigos do painel do EmailJS. Enquanto estiverem vazios,
    // a avaliação é salva normalmente no Firestore, só não é enviada por e-mail.
    const EMAILJS_PUBLIC_KEY = 'Nox6GSSCPyWbo935b';
    const EMAILJS_SERVICE_ID = 'service_jkkt40h';
    const EMAILJS_TEMPLATE_ID = 'template_xf2sjue';

    const TEXTOS_NOTA = ['0 — Não gostei', '1 — Ruim', '2 — Fraco', '3 — Regular', '4 — Bom', '5 — Excelente'];

    function esc(texto) {
        return String(texto == null ? '' : texto)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // Lê o estado da sessão que o script.js já controla
    function sessao() {
        return {
            uid: typeof usuarioUid !== 'undefined' ? usuarioUid : '',
            nome: typeof usuarioLogadoNome !== 'undefined' ? usuarioLogadoNome : '',
            email: typeof usuarioLogadoEmail !== 'undefined' ? usuarioLogadoEmail : '',
            admin: typeof usuarioEhAdmin !== 'undefined' ? !!usuarioEhAdmin : false
        };
    }

    // =====================================================
    // 1) VISUALIZAR SENHA
    // =====================================================
    function esconderSenhas(raiz) {
        (raiz || document).querySelectorAll('.campo-senha').forEach(caixa => {
            const input = caixa.querySelector('input');
            const botao = caixa.querySelector('.btn-olho');
            if (input && input.type === 'text') {
                input.type = 'password';
                if (botao) {
                    botao.textContent = '👁️';
                    botao.title = 'Mostrar senha';
                    botao.setAttribute('aria-label', 'Mostrar senha');
                }
            }
        });
    }

    function ativarOlhinhos() {
        document.querySelectorAll('input[type="password"]').forEach(input => {
            if (input.dataset.olhinho) return;
            input.dataset.olhinho = '1';

            const caixa = document.createElement('div');
            caixa.className = 'campo-senha';
            input.parentNode.insertBefore(caixa, input);
            caixa.appendChild(input);

            const botao = document.createElement('button');
            botao.type = 'button';
            botao.className = 'btn-olho';
            botao.textContent = '👁️';
            botao.title = 'Mostrar senha';
            botao.setAttribute('aria-label', 'Mostrar senha');
            botao.addEventListener('click', () => {
                const mostrando = input.type === 'text';
                input.type = mostrando ? 'password' : 'text';
                botao.textContent = mostrando ? '👁️' : '🙈';
                botao.title = mostrando ? 'Mostrar senha' : 'Ocultar senha';
                botao.setAttribute('aria-label', botao.title);
                input.focus();
            });
            caixa.appendChild(botao);
        });
    }

    // Volta tudo para oculto ao enviar, limpar o formulário ou fechar o modal
    document.addEventListener('submit', (e) => esconderSenhas(e.target), true);
    document.addEventListener('reset', (e) => esconderSenhas(e.target), true);
    document.addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('.fechar')) esconderSenhas(document);
        else if (e.target.classList && e.target.classList.contains('modal')) esconderSenhas(document);
    });

    ativarOlhinhos();

    // =====================================================
    // 2) AVALIAÇÃO DO SITE
    // =====================================================
    let notaEscolhida = -1; // -1 = ainda não escolheu (0 é uma nota válida)

    const modal = document.createElement('div');
    modal.id = 'modal-avaliacao';
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-conteudo modal-aval-conteudo">
            <span class="fechar" id="fechar-avaliacao">&times;</span>
            <h2>Avaliar o PlaniFy</h2>
            <p class="cfg-ajuda" style="text-align:center;">Dê uma nota de 0 a 5 estrelas e conte o que achou. Seu comentário ajuda a melhorar o site.</p>
            <form id="form-avaliacao">
                <div class="aval-estrelas" role="group" aria-label="Nota de 0 a 5">
                    <button type="button" class="aval-zero" data-nota="0" title="Nota zero" aria-label="Nota zero">0</button>
                    ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="aval-estrela" data-nota="${n}" aria-label="${n} estrela${n > 1 ? 's' : ''}">★</button>`).join('')}
                </div>
                <p class="aval-nota-texto" id="aval-nota-texto">Toque nas estrelas para escolher</p>
                <textarea id="aval-comentario" maxlength="500" placeholder="Seu feedback (opcional)"></textarea>
                <button type="submit" id="btn-enviar-avaliacao">Enviar avaliação</button>
                <p class="aval-status" id="aval-status" role="status"></p>
            </form>
        </div>`;
    document.body.appendChild(modal);

    const formAval = modal.querySelector('#form-avaliacao');
    const textoNota = modal.querySelector('#aval-nota-texto');
    const campoComentario = modal.querySelector('#aval-comentario');
    const botaoEnviar = modal.querySelector('#btn-enviar-avaliacao');
    const statusAval = modal.querySelector('#aval-status');

    function mostrarStatus(texto, erro) {
        statusAval.textContent = texto || '';
        statusAval.classList.toggle('erro', !!erro);
    }

    function pintarEstrelas() {
        modal.querySelectorAll('.aval-estrela').forEach(b => {
            b.classList.toggle('cheia', Number(b.dataset.nota) <= notaEscolhida);
        });
        modal.querySelector('.aval-zero').classList.toggle('ativa', notaEscolhida === 0);
        textoNota.textContent = notaEscolhida < 0 ? 'Toque nas estrelas para escolher' : TEXTOS_NOTA[notaEscolhida];
    }

    modal.querySelectorAll('[data-nota]').forEach(b => {
        b.addEventListener('click', () => {
            notaEscolhida = Number(b.dataset.nota);
            pintarEstrelas();
            mostrarStatus('');
        });
    });

    function abrirAvaliacao() {
        if (!sessao().uid) return;
        notaEscolhida = -1;
        campoComentario.value = '';
        botaoEnviar.disabled = false;
        mostrarStatus('');
        pintarEstrelas();
        modal.style.display = 'block';
    }

    function fecharAvaliacao() {
        modal.style.display = 'none';
    }

    modal.querySelector('#fechar-avaliacao').addEventListener('click', fecharAvaliacao);
    modal.addEventListener('click', (e) => { if (e.target === modal) fecharAvaliacao(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.style.display === 'block') fecharAvaliacao();
    });

    // Botão "Avaliar o site" no menu hambúrguer (antes de "Suporte")
    const menu = document.getElementById('dropdown-menu');
    if (menu) {
        const botaoMenu = document.createElement('button');
        botaoMenu.type = 'button';
        botaoMenu.id = 'btn-avaliar-site';
        botaoMenu.textContent = '⭐ Avaliar o site';
        const suporte = document.getElementById('btn-suporte');
        menu.insertBefore(botaoMenu, suporte || null);
        botaoMenu.addEventListener('click', abrirAvaliacao); // o menu fecha sozinho (clique na janela)
    }

    // ----- Envio do e-mail (EmailJS, direto do navegador) -----
    function carregarEmailJS() {
        if (window.emailjs) return Promise.resolve();
        return new Promise((ok, falha) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4.4.1/dist/email.min.js';
            s.onload = ok;
            s.onerror = falha;
            document.head.appendChild(s);
        });
    }

    async function enviarEmailAvaliacao(parametros) {
        if (!EMAILJS_PUBLIC_KEY || !EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID) return false;
        try {
            await carregarEmailJS();
            await window.emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, parametros, { publicKey: EMAILJS_PUBLIC_KEY });
            return true;
        } catch (erro) {
            console.error('Erro ao enviar e-mail da avaliação:', erro);
            return false;
        }
    }

    formAval.addEventListener('submit', async (e) => {
        e.preventDefault();
        const s = sessao();
        if (!s.uid || !window.firebaseDB) return mostrarStatus('Entre na sua conta para avaliar.', true);
        if (notaEscolhida < 0) return mostrarStatus('Escolha uma nota de 0 a 5 estrelas.', true);

        const comentario = campoComentario.value.trim().slice(0, 500);
        const dados = {
            uid: s.uid,
            usuario: (s.nome || 'Usuário').slice(0, 60),
            nota: notaEscolhida,
            comentario,
            timestamp: Date.now()
        };

        botaoEnviar.disabled = true;
        mostrarStatus('Enviando...');

        // 1) salva no Firestore (uma avaliação por conta: a mais recente substitui a anterior)
        try {
            const { db, doc, setDoc } = window.firebaseDB;
            await setDoc(doc(db, 'avaliacoes', s.uid), dados);
        } catch (erro) {
            console.error('Erro ao salvar avaliação:', erro);
            botaoEnviar.disabled = false;
            return mostrarStatus('Não foi possível enviar agora. Tente de novo em instantes.', true);
        }

        // 2) manda o e-mail para o PlaniFy (se o EmailJS estiver configurado)
        await enviarEmailAvaliacao({
            nota: `${dados.nota} de 5`,
            estrelas: '★'.repeat(dados.nota) + '☆'.repeat(5 - dados.nota),
            comentario: comentario || '(sem comentário)',
            usuario: dados.usuario,
            email_usuario: s.email,
            data: new Date(dados.timestamp).toLocaleString('pt-BR')
        });

        mostrarStatus('Obrigado pela sua avaliação! 💚');
        if (typeof mostrarToast === 'function') mostrarToast('⭐ Avaliação enviada. Obrigado!');
        setTimeout(fecharAvaliacao, 1400);
    });

    // =====================================================
    // 3) ÁREA "AVALIAÇÕES" NO PAINEL ADMIN
    // =====================================================
    const abaAdmin = document.getElementById('aba-admin');
    let listaAdmin = null;
    let resumoAdmin = null;

    if (abaAdmin) {
        const cartao = document.createElement('div');
        cartao.className = 'resumo-semanal-card';
        cartao.style.marginBottom = '25px';
        cartao.innerHTML = `
            <div class="aval-admin-topo">
                <h3>⭐ Avaliações do site</h3>
                <button type="button" id="btn-admin-atualizar-aval" class="btn-agenda-acao">Atualizar</button>
            </div>
            <div class="aval-admin-resumo">
                <div class="card-metrica"><span>Nota média</span><h3 id="aval-admin-media">-</h3></div>
                <div class="card-metrica"><span>Total de avaliações</span><h3 id="aval-admin-total">0</h3></div>
            </div>
            <p class="aval-admin-distribuicao" id="aval-admin-distribuicao"></p>
            <div class="aval-admin-lista" id="aval-admin-lista"></div>`;
        abaAdmin.appendChild(cartao);

        listaAdmin = cartao.querySelector('#aval-admin-lista');
        resumoAdmin = {
            media: cartao.querySelector('#aval-admin-media'),
            total: cartao.querySelector('#aval-admin-total'),
            distribuicao: cartao.querySelector('#aval-admin-distribuicao')
        };
        cartao.querySelector('#btn-admin-atualizar-aval').addEventListener('click', carregarAvaliacoes);

        // carrega sempre que a aba do admin é aberta
        let estavaAtiva = false;
        new MutationObserver(() => {
            const ativa = abaAdmin.classList.contains('ativa');
            if (ativa && !estavaAtiva && sessao().admin) carregarAvaliacoes();
            estavaAtiva = ativa;
        }).observe(abaAdmin, { attributes: true, attributeFilter: ['class'] });
    }

    async function carregarAvaliacoes() {
        if (!listaAdmin || !window.firebaseDB || !sessao().admin) return;
        const { db, collection, getDocs } = window.firebaseDB;
        listaAdmin.innerHTML = '<p class="notif-vazia">Carregando avaliações...</p>';

        try {
            const snap = await getDocs(collection(db, 'avaliacoes'));
            const itens = [];
            snap.forEach(d => itens.push({ id: d.id, ...d.data() }));
            itens.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));

            const contagem = [0, 0, 0, 0, 0, 0];
            let soma = 0;
            itens.forEach(a => {
                const n = Math.max(0, Math.min(5, Number(a.nota) || 0));
                contagem[n]++;
                soma += n;
            });

            resumoAdmin.total.textContent = itens.length;
            resumoAdmin.media.textContent = itens.length ? (soma / itens.length).toFixed(1) + ' ★' : '-';
            resumoAdmin.distribuicao.textContent = itens.length
                ? [5, 4, 3, 2, 1, 0].map(n => `${n}★: ${contagem[n]}`).join(' · ')
                : '';

            listaAdmin.innerHTML = '';
            if (!itens.length) {
                listaAdmin.innerHTML = '<p class="notif-vazia">Nenhuma avaliação recebida ainda.</p>';
                return;
            }

            itens.forEach(a => {
                const n = Math.max(0, Math.min(5, Number(a.nota) || 0));
                const data = a.timestamp ? new Date(Number(a.timestamp)).toLocaleString('pt-BR') : '';
                const item = document.createElement('div');
                item.className = 'aval-admin-item';
                item.innerHTML = `
                    <div>
                        <strong>${esc(a.usuario || 'Usuário')}</strong>
                        <span class="aval-admin-estrelas">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>
                        <span class="aval-admin-data">${esc(data)}</span>
                        <div class="aval-admin-texto">${a.comentario ? esc(a.comentario) : '<em>Sem comentário</em>'}</div>
                    </div>`;
                const apagar = document.createElement('button');
                apagar.type = 'button';
                apagar.textContent = 'Apagar';
                apagar.addEventListener('click', () => apagarAvaliacao(a.id));
                item.appendChild(apagar);
                listaAdmin.appendChild(item);
            });
        } catch (erro) {
            console.error('Erro ao carregar avaliações:', erro);
            listaAdmin.innerHTML = '<p class="notif-vazia" style="color:#e74c3c;">Sem permissão ou erro ao carregar. Confira as regras do Firestore.</p>';
        }
    }

    async function apagarAvaliacao(id) {
        if (!sessao().admin || !window.firebaseDB) return;
        let confirmado = true;
        if (typeof confirmarAcao === 'function') {
            confirmado = await confirmarAcao({
                titulo: 'Apagar avaliação?',
                mensagem: 'Essa avaliação será removida do painel. Isso não pode ser desfeito.',
                confirmar: 'Apagar',
                perigo: true
            });
        } else {
            confirmado = window.confirm('Apagar esta avaliação?');
        }
        if (!confirmado) return;

        try {
            const { db, doc, deleteDoc } = window.firebaseDB;
            await deleteDoc(doc(db, 'avaliacoes', id));
            carregarAvaliacoes();
        } catch (erro) {
            alert('Erro ao apagar: ' + erro.message);
        }
    }
})();
