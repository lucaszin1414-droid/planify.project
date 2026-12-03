// =====================================================
// PlaniFy - perfil.js
// Foto de perfil da conta:
//  - capivaras prontas (arquivos na raiz do projeto, nomes na lista AVATARES);
//  - ou foto enviada pela pessoa, reduzida no próprio navegador (128x128, JPEG)
//    e salva como texto no perfil dela no Firestore (usuarios/{uid}.foto).
// A foto aparece no topo da área logada, em Configurações e na janela de trocar de conta.
// =====================================================
(function () {
    'use strict';

    // Capivaras prontas. Os arquivos ficam na RAIZ do projeto, com estes nomes exatos
    // (letras minúsculas e a extensão .png). Para ter mais ou menos opções, é só mexer na lista.
    const AVATARES = [
        'avatar-capivara-1.png',
        'avatar-capivara-2.png',
        'avatar-capivara-3.png',
        'avatar-capivara-4.png',
        'avatar-capivara-5.png',
        'avatar-capivara-6.png'
    ];

    const LIMITE_FOTO = 28000;               // tamanho máximo do texto da foto (as regras do Firestore aceitam até 30000)
    const LIMITE_ARQUIVO = 15 * 1024 * 1024; // arquivo original: até 15 MB
    const PREFIXO_LOCAL = 'planify_foto_';

    // ---------- utilidades ----------
    function sessao() {
        return {
            uid: typeof usuarioUid !== 'undefined' ? usuarioUid : '',
            nome: typeof usuarioLogadoNome !== 'undefined' ? usuarioLogadoNome : ''
        };
    }

    function nomeAtual() {
        const s = sessao();
        if (s.nome) return s.nome;
        const u = window.firebaseDB && window.firebaseDB.auth && window.firebaseDB.auth.currentUser;
        return (u && (u.displayName || (u.email || '').split('@')[0])) || '';
    }

    function inicial(nome) {
        return ((nome || '?').trim().charAt(0) || '?').toUpperCase();
    }

    // Só aceita: uma capivara da lista ou uma foto JPEG pequena (data URL)
    function urlDaFoto(foto) {
        if (typeof foto !== 'string' || !foto) return '';
        if (foto.indexOf('avatar:') === 0) {
            const arquivo = foto.slice(7);
            return AVATARES.indexOf(arquivo) >= 0 ? arquivo : '';
        }
        if (foto.indexOf('data:image/jpeg;base64,') === 0 && foto.length <= 30000) return foto;
        return '';
    }

    // Desenha a foto (ou a inicial do nome, se não houver foto ou a imagem não carregar)
    function preencherAvatar(el, foto, nome) {
        if (!el) return;
        el.textContent = '';
        const letra = inicial(nome);
        const url = urlDaFoto(foto);
        if (!url) { el.textContent = letra; return; }
        const img = document.createElement('img');
        img.alt = '';
        img.addEventListener('error', () => { el.textContent = letra; });
        img.src = url;
        el.appendChild(img);
    }

    function lerLocal(uid) {
        try { return localStorage.getItem(PREFIXO_LOCAL + uid) || ''; } catch (e) { return ''; }
    }

    function gravarLocal(uid, foto) {
        try {
            if (foto) localStorage.setItem(PREFIXO_LOCAL + uid, foto);
            else localStorage.removeItem(PREFIXO_LOCAL + uid);
        } catch (e) {}
    }

    let fotoAtual = '';
    let erroCarregarFoto = ''; // código do último erro ao ler a foto na nuvem (vazio = tudo certo)

    // ---------- botão com a foto no topo da área logada ----------
    let avatarTopo = null;
    const topo = document.querySelector('.controles-topo-direito');
    if (topo) {
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.id = 'btn-avatar-topo';
        botao.className = 'btn-avatar-topo';
        botao.title = 'Foto de perfil';
        botao.setAttribute('aria-label', 'Foto de perfil');
        avatarTopo = document.createElement('span');
        avatarTopo.className = 'avatar-perfil';
        botao.appendChild(avatarTopo);
        topo.insertBefore(botao, topo.firstChild);

        botao.addEventListener('click', () => {
            if (typeof abrirConfiguracoes === 'function') abrirConfiguracoes();
            const aba = document.querySelector('.cfg-aba[data-cfg-aba="cfg-painel-conta"]');
            if (aba) aba.click();
        });
    }

    // ---------- seção "Foto de perfil" em Configurações > Conta ----------
    let preview = null;
    let grade = null;
    let botaoRemover = null;
    let statusEl = null;

    const painelConta = document.getElementById('cfg-painel-conta');
    if (painelConta) {
        const secao = document.createElement('div');
        secao.className = 'cfg-secao';
        secao.id = 'cfg-secao-foto';
        secao.innerHTML = `
            <h3>Foto de perfil</h3>
            <div class="foto-atual">
                <span class="avatar-perfil avatar-grande" id="cfg-foto-preview"></span>
                <div class="foto-botoes">
                    <button type="button" id="btn-enviar-foto">📷 Enviar foto</button>
                    <button type="button" id="btn-remover-foto" class="btn-foto-sec">Remover foto</button>
                </div>
            </div>
            <input type="file" id="input-foto" accept="image/*" hidden>
            <p class="cfg-ajuda">Ou escolha uma capivara:</p>
            <div class="grade-avatares" id="grade-avatares"></div>
            <p class="cfg-ajuda foto-status" id="foto-status" role="status"></p>
            <p class="cfg-ajuda">A foto fica salva na sua conta e pode ser vista pelo administrador do PlaniFy.</p>`;
        painelConta.insertBefore(secao, painelConta.firstChild);

        preview = secao.querySelector('#cfg-foto-preview');
        grade = secao.querySelector('#grade-avatares');
        botaoRemover = secao.querySelector('#btn-remover-foto');
        statusEl = secao.querySelector('#foto-status');
        const entrada = secao.querySelector('#input-foto');

        AVATARES.forEach((arquivo, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'avatar-opcao';
            b.dataset.arquivo = arquivo;
            b.title = 'Capivara ' + (i + 1);
            b.setAttribute('aria-label', 'Escolher a capivara ' + (i + 1));
            const img = document.createElement('img');
            img.alt = '';
            img.addEventListener('error', () => b.classList.add('faltando'));
            img.src = arquivo;
            b.appendChild(img);
            b.addEventListener('click', () => salvarFoto('avatar:' + arquivo));
            grade.appendChild(b);
        });

        secao.querySelector('#btn-enviar-foto').addEventListener('click', () => entrada.click());
        botaoRemover.addEventListener('click', () => salvarFoto(''));

        entrada.addEventListener('change', async () => {
            const arquivo = entrada.files && entrada.files[0];
            entrada.value = ''; // permite escolher o mesmo arquivo de novo depois
            if (!arquivo) return;
            if (!/^image\//.test(arquivo.type)) return mostrarStatus('Escolha um arquivo de imagem.', true);
            if (arquivo.size > LIMITE_ARQUIVO) return mostrarStatus('Essa imagem é grande demais (máximo 15 MB).', true);

            mostrarStatus('Preparando a foto...');
            try {
                const dados = await reduzirImagem(arquivo);
                await salvarFoto(dados);
            } catch (erro) {
                console.error('Erro ao preparar a foto:', erro);
                mostrarStatus('Não consegui ler essa imagem. Tente outra foto.', true);
            }
        });
    }

    function mostrarStatus(texto, erro) {
        if (!statusEl) return;
        statusEl.textContent = texto || '';
        statusEl.style.color = erro ? '#ff6b6b' : '';
    }

    // Corta a foto em quadrado, reduz e converte para JPEG pequeno (fica com poucos KB)
    function reduzirImagem(arquivo) {
        return new Promise((ok, falha) => {
            const url = URL.createObjectURL(arquivo);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                try {
                    const lado = Math.min(img.naturalWidth, img.naturalHeight);
                    const sx = (img.naturalWidth - lado) / 2;
                    const sy = (img.naturalHeight - lado) / 2;
                    const tentativas = [[128, 0.82], [128, 0.7], [112, 0.65], [96, 0.6]];
                    for (const [tamanho, qualidade] of tentativas) {
                        const tela = document.createElement('canvas');
                        tela.width = tamanho;
                        tela.height = tamanho;
                        const ctx = tela.getContext('2d');
                        ctx.fillStyle = '#ffffff'; // fundo branco para PNG com transparência
                        ctx.fillRect(0, 0, tamanho, tamanho);
                        ctx.drawImage(img, sx, sy, lado, lado, 0, 0, tamanho, tamanho);
                        const dados = tela.toDataURL('image/jpeg', qualidade);
                        if (dados.length <= LIMITE_FOTO) return ok(dados);
                    }
                    falha(new Error('Imagem ainda grande depois de reduzir'));
                } catch (e) { falha(e); }
            };
            img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não foi possível ler a imagem')); };
            img.src = url;
        });
    }

    async function salvarFoto(valor) {
        const s = sessao();
        if (!s.uid || !window.firebaseDB) return;
        mostrarStatus('Salvando...');
        try {
            const { db, doc, setDoc } = window.firebaseDB;
            await setDoc(doc(db, 'usuarios', s.uid), { foto: valor }, { merge: true });
            fotoAtual = valor;
            gravarLocal(s.uid, valor);
            atualizarTela();
            mostrarStatus(valor ? 'Foto atualizada!' : 'Foto removida.');
        } catch (erro) {
            console.error('Erro ao salvar a foto:', erro);
            mostrarStatus('Não foi possível salvar a foto agora (' + ((erro && erro.code) || 'erro') + ').', true);
        }
    }

    function atualizarTela() {
        const nome = nomeAtual();
        preencherAvatar(avatarTopo, fotoAtual, nome);
        preencherAvatar(preview, fotoAtual, nome);
        if (grade) {
            grade.querySelectorAll('.avatar-opcao').forEach(b => {
                b.classList.toggle('ativo', fotoAtual === 'avatar:' + b.dataset.arquivo);
            });
        }
        if (botaoRemover) botaoRemover.style.display = fotoAtual ? '' : 'none';

        // aviso visível quando a leitura da foto na nuvem falhou
        if (statusEl) {
            if (erroCarregarFoto && !statusEl.textContent) {
                mostrarStatus('Não consegui carregar sua foto agora (' + erroCarregarFoto + ').', true);
            } else if (!erroCarregarFoto && statusEl.textContent.indexOf('Não consegui carregar') === 0) {
                mostrarStatus('');
            }
        }
    }

    // Lê a foto da conta no Firestore. Tenta de novo se a conexão ainda não estiver pronta.
    async function carregarFotoRemota(tentativas) {
        const { auth, db, doc, getDoc } = window.firebaseDB;
        const user = auth.currentUser;
        if (!user) return;
        for (let i = 0; i < tentativas; i++) {
            try {
                const snap = await getDoc(doc(db, 'usuarios', user.uid));
                if (!auth.currentUser || auth.currentUser.uid !== user.uid) return; // trocou de conta enquanto carregava
                const remota = snap.exists() ? (snap.data().foto || '') : '';
                erroCarregarFoto = '';
                if (remota !== fotoAtual) {
                    fotoAtual = remota;
                    gravarLocal(user.uid, remota);
                }
                atualizarTela();
                return;
            } catch (erro) {
                console.error('Erro ao carregar a foto de perfil (tentativa ' + (i + 1) + '):', erro);
                erroCarregarFoto = (erro && erro.code) || 'erro';
                if (i < tentativas - 1) await new Promise(ok => setTimeout(ok, 1500 * (i + 1)));
            }
        }
        atualizarTela();
        // falhou em todas as tentativas do início: avisa na tela com o código do erro
        if (tentativas > 1 && erroCarregarFoto && typeof mostrarToast === 'function') {
            mostrarToast('Não consegui carregar sua foto de perfil (' + erroCarregarFoto + ').');
        }
    }

    // Espera o site terminar de abrir a sessão: o script.js só liga a tela logada depois de
    // conversar com o Firestore, então a leitura da foto fica para esse momento (mais confiável).
    async function esperarSessaoPronta(uid) {
        for (let i = 0; i < 50; i++) {
            const tela = document.getElementById('tela-logado');
            const pronto = typeof usuarioUid !== 'undefined' && usuarioUid === uid && tela && tela.classList.contains('ativa');
            if (pronto) return;
            await new Promise(ok => setTimeout(ok, 300));
        }
    }

    // Atualiza a inicial se a pessoa trocou o nome nas configurações
    const modalConfig = document.getElementById('modal-config');
    if (modalConfig) {
        new MutationObserver(() => {
            atualizarTela();
            // ao abrir as configurações, confere a foto na nuvem de novo
            if (modalConfig.style.display === 'block' && window.firebaseDB) carregarFotoRemota(1);
        }).observe(modalConfig, { attributes: true, attributeFilter: ['style'] });
    }

    // Exposto para o contas.js mostrar a foto na janela de trocar de conta
    window.PlanifyPerfil = { preencherAvatar, urlDaFoto, AVATARES };

    // ---------- acompanha o login para carregar a foto da conta ----------
    function iniciar() {
        const { auth, onAuthStateChanged } = window.firebaseDB;
        onAuthStateChanged(auth, async (user) => {
            if (!user) {
                fotoAtual = '';
                erroCarregarFoto = '';
                atualizarTela();
                return;
            }
            fotoAtual = lerLocal(user.uid); // mostra na hora a foto guardada neste aparelho
            erroCarregarFoto = '';
            atualizarTela();
            await esperarSessaoPronta(user.uid);
            await carregarFotoRemota(3);
        });
    }

    if (window.firebaseDB) iniciar();
    else window.addEventListener('firebasePronto', iniciar);
})();
