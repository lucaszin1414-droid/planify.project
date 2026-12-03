// =====================================================
// PlaniFy - landing.js
// Página inicial (antes do login):
//  - barra de navegação que aparece ao rolar a página;
//  - destaque do link da seção que está na tela;
//  - botões Login e Cadastro da barra;
//  - botão de voltar ao topo;
//  - animações de entrada das seções.
// Tudo fica dentro de uma função para não conflitar com as variáveis do script.js.
// =====================================================
(function () {
    'use strict';

    // liga as animações de entrada (no CSS: ".js .reveal")
    document.documentElement.classList.add('js');

    const nav = document.getElementById('nav-landing');
    const hero = document.getElementById('topo');
    const botaoTopo = document.getElementById('btn-voltar-topo');
    const linksNav = Array.from(document.querySelectorAll('.nav-links a[data-secao]'));
    const secoes = linksNav
        .map(link => document.getElementById(link.dataset.secao))
        .filter(Boolean);

    // ---------- barra de navegação, botão de topo e seção atual ----------
    function destacarSecaoAtual(y) {
        let atual = null;
        secoes.forEach(secao => {
            if (secao.getBoundingClientRect().top <= 120) atual = secao.id;
        });
        // no fim da página, a última seção (Contato) fica marcada
        const noFim = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
        if (noFim && secoes.length) atual = secoes[secoes.length - 1].id;

        linksNav.forEach(link => link.classList.toggle('ativo', link.dataset.secao === atual));
    }

    function aoRolar() {
        const y = window.scrollY || window.pageYOffset || 0;
        const alturaHero = hero ? hero.offsetHeight : window.innerHeight;
        if (nav) nav.classList.toggle('aparecer', y > alturaHero * 0.6);
        if (botaoTopo) botaoTopo.classList.toggle('aparecer', y > window.innerHeight * 0.8);
        destacarSecaoAtual(y);
    }

    let aguardandoQuadro = false;
    function aoRolarComFreio() {
        if (aguardandoQuadro) return;
        aguardandoQuadro = true;
        window.requestAnimationFrame(() => {
            aguardandoQuadro = false;
            aoRolar();
        });
    }

    window.addEventListener('scroll', aoRolarComFreio, { passive: true });
    window.addEventListener('resize', aoRolarComFreio);
    aoRolar();

    // ---------- Login e Cadastro da barra: usam os mesmos botões do topo da página ----------
    document.querySelectorAll('.nav-acoes [data-acao]').forEach(botao => {
        botao.addEventListener('click', () => {
            const id = botao.dataset.acao === 'cadastro' ? 'btn-cadastro-header' : 'btn-login-header';
            const alvo = document.getElementById(id);
            if (alvo) alvo.click();
        });
    });

    // ---------- voltar ao topo ----------
    if (botaoTopo) {
        botaoTopo.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    // ---------- animações de entrada (aparecem quando a seção entra na tela) ----------
    const itens = Array.from(document.querySelectorAll('.reveal'));
    if ('IntersectionObserver' in window) {
        const observador = new IntersectionObserver((entradas) => {
            entradas.forEach(entrada => {
                if (entrada.isIntersecting) {
                    entrada.target.classList.add('visivel');
                    observador.unobserve(entrada.target);
                }
            });
        }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
        itens.forEach(item => observador.observe(item));
    } else {
        itens.forEach(item => item.classList.add('visivel'));
    }
})();
