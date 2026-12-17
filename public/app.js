(function () {
  const root = document.getElementById('appRoot');
  const filterPills = document.getElementById('filterPills');
  const searchInput = document.getElementById('searchInput');
  const toastEl = document.getElementById('toast');

  let state = {
    games: [],
    filter: 'all',
    search: '',
    loaded: false
  };

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isMultiplayer(game) {
    return /multiplayer|co-op|rede|online/i.test(game.mode || '');
  }

  function isTocantins(game) {
    const tags = Array.isArray(game.tags) ? game.tags.map((t) => String(t).toLowerCase()) : [];
    if (tags.includes('tocantins')) return true;
    return /tocantins|para[ií]so/i.test(`${game.title || ''} ${game.tagline || ''}`);
  }

  function formatLabel(fmt) {
    if (fmt === 'browser') return 'Navegador';
    if (fmt === 'apk') return 'Android APK';
    if (fmt === 'pc') return 'PC';
    return fmt;
  }

  function navigate(path) {
    if (window.location.pathname !== path) {
      history.pushState({}, '', path);
    }
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function loadGames() {
    try {
      const res = await fetch('/api/games');
      const data = await res.json();
      state.games = Array.isArray(data.games) ? data.games : [];
    } catch {
      state.games = [];
    }
    state.loaded = true;
    render();
  }

  function getFilteredGames() {
    return state.games.filter((g) => {
      if (state.filter === 'browser' && !g.formats.includes('browser')) return false;
      if (state.filter === 'apk' && !g.formats.includes('apk')) return false;
      if (state.filter === 'pc' && !g.formats.includes('pc')) return false;
      if (state.filter === 'multiplayer' && !isMultiplayer(g)) return false;
      if (state.filter === 'tocantins' && !isTocantins(g)) return false;
      if (state.search.trim()) {
        const q = state.search.trim().toLowerCase();
        const hay = `${g.title} ${g.tagline} ${g.engine} ${g.mode} ${(g.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function getMonogram(title) {
    const words = String(title || '').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return (words[0] || 'DL').slice(0, 2).toUpperCase();
  }

  function renderCover(game) {
    if (game.coverUrl) {
      return `<img src="${esc(game.coverUrl)}" alt="Capa de ${esc(game.title)}" loading="lazy" />`;
    }
    return `
      <div class="cover-placeholder">
        <span class="cover-placeholder-engine">${esc(game.engine || 'HTML5')}</span>
        <span class="cover-placeholder-monogram">${esc(getMonogram(game.title))}</span>
      </div>
    `;
  }

  function renderEmptyCatalog() {
    return `
      <section class="hero">
        <div class="hero-ambient"></div>
        <div class="hero-scrim"></div>
        <div class="hero-content">
          <div class="overline"><span class="status-dot"></span> Arcade Oficial DLuz Games</div>
          <h1 class="hero-title">Jogos criados com IA, direto no navegador.</h1>
          <p class="hero-desc">
            Este é o portal oficial dos jogos da série do canal: experiências leves em Godot, HTML5 e Three.js para jogar na hora, versões Android APK e builds para PC em rede.
          </p>
          <div class="hero-actions">
            <a class="btn-primary" href="/admin">Adicionar Primeiro Jogo</a>
            <a class="btn-glass" href="https://www.youtube.com/@dluzgames" target="_blank" rel="noopener">Acompanhar no YouTube</a>
          </div>
        </div>
      </section>

      <section aria-label="Formatos suportados">
        <div class="section-header">
          <h2 class="section-title">Estrutura pronta para publicar</h2>
          <span class="section-meta">3 formatos integrados</span>
        </div>
        <div class="pillars-grid">
          <article class="pillar-card">
            <div class="pillar-kicker">Navegador Web</div>
            <h3 class="pillar-title">Clicou, jogou</h3>
            <p class="pillar-desc">Jogos leves em Godot Web, Three.js, Phaser e HTML5 rodando direto na arena em tela cheia, com link curto para compartilhar nos vídeos.</p>
          </article>
          <article class="pillar-card">
            <div class="pillar-kicker">Celular Android</div>
            <h3 class="pillar-title">APK + Multiplayer</h3>
            <p class="pillar-desc">Cada jogo pode oferecer download direto do arquivo .apk no mesmo card — ideal para títulos multiplayer como Bomberman no celular e na web.</p>
          </article>
          <article class="pillar-card">
            <div class="pillar-kicker">Computador</div>
            <h3 class="pillar-title">Builds PC e Rede</h3>
            <p class="pillar-desc">Jogos mais pesados (como Unity) ficam organizados com download direto para Windows e instruções de sala para jogar em rede com o DLuz.</p>
          </article>
        </div>
      </section>
    `;
  }

  function renderCatalog() {
    if (!state.loaded) {
      return `<section class="hero"><div class="hero-content"><p class="hero-desc">Carregando catálogo...</p></div></section>`;
    }

    if (state.games.length === 0) {
      return renderEmptyCatalog();
    }

    const featured = state.games.find((g) => g.featured) || state.games[0];
    const filtered = getFilteredGames();

    const primaryActionText = featured.browserUrl
      ? 'Jogar Agora'
      : featured.apkUrl
        ? 'Baixar APK'
        : 'Baixar para PC';

    const heroHtml = `
      <section class="hero">
        ${featured.coverUrl ? `<div class="hero-bg" style="background-image:url('${esc(featured.coverUrl)}')"></div>` : '<div class="hero-ambient"></div>'}
        <div class="hero-scrim"></div>
        <div class="hero-content">
          <div class="overline">
            ${isMultiplayer(featured) ? '<span class="status-dot"></span>' : ''}
            ${esc(featured.engine)} · ${esc(featured.mode)}
          </div>
          <h1 class="hero-title">${esc(featured.title)}</h1>
          <p class="hero-desc">${esc(featured.tagline || featured.description)}</p>
          <div class="hero-actions">
            <a class="btn-primary" href="/jogar/${esc(featured.slug)}" data-route="/jogar/${esc(featured.slug)}">${primaryActionText}</a>
            ${featured.youtubeUrl ? `<a class="btn-glass" href="${esc(featured.youtubeUrl)}" target="_blank" rel="noopener">Assistir Vídeo</a>` : ''}
          </div>
        </div>
      </section>
    `;

    const cardsHtml = filtered.length
      ? filtered.map((g) => `
          <article class="game-card" data-slug="${esc(g.slug)}" tabindex="0" role="link" aria-label="Abrir ${esc(g.title)}">
            <div class="game-cover">${renderCover(g)}</div>
            <div class="game-body">
              <div class="game-meta-row">
                <span class="game-mode">
                  ${isMultiplayer(g) ? '<span class="status-dot"></span>' : ''}
                  ${esc(g.mode)}
                </span>
                <span>${esc(g.engine)}</span>
              </div>
              <h3 class="game-title">${esc(g.title)}</h3>
              <p class="game-tagline">${esc(g.tagline || g.description)}</p>
              <div class="game-formats">
                <div class="format-list">
                  ${g.formats.map((f) => `<span class="format-chip">${formatLabel(f)}</span>`).join('<span>·</span>')}
                </div>
                <span class="play-arrow">${g.browserUrl ? 'Jogar →' : 'Baixar →'}</span>
              </div>
            </div>
          </article>
        `).join('')
      : `<div class="pillar-card" style="grid-column:1/-1"><h3 class="pillar-title">Nenhum jogo encontrado</h3><p class="pillar-desc">Tente outro filtro ou limpe a busca para ver todos os jogos disponíveis.</p></div>`;

    return `
      ${heroHtml}
      <section aria-label="Lista de jogos">
        <div class="section-header">
          <h2 class="section-title">Catálogo de Jogos</h2>
          <span class="section-meta">${filtered.length} ${filtered.length === 1 ? 'jogo' : 'jogos'}</span>
        </div>
        <div class="games-grid">${cardsHtml}</div>
      </section>
    `;
  }

  function renderArena(slug) {
    if (!state.loaded) {
      return `<section class="hero"><div class="hero-content"><p class="hero-desc">Carregando jogo...</p></div></section>`;
    }

    const game = state.games.find((g) => g.slug === slug);
    if (!game) {
      return `
        <section class="pillar-card">
          <div class="overline">Não encontrado</div>
          <h1 class="arena-title" style="margin-bottom:10px">Jogo não encontrado</h1>
          <p class="hero-desc">Esse link pode ter sido removido ou ainda não foi publicado.</p>
          <a class="btn-primary" href="/" data-route="/">Voltar para o Catálogo</a>
        </section>
      `;
    }

    const shareUrl = `${window.location.origin}/jogar/${game.slug}`;
    let stageHtml = '';

    if (game.browserUrl && game.embedMode !== 'external') {
      stageHtml = `
        <div class="stage-wrap" id="gameStage">
          <iframe
            id="gameFrame"
            class="stage-iframe"
            src="${esc(game.browserUrl)}"
            title="${esc(game.title)}"
            allow="autoplay; fullscreen; gamepad; clipboard-read; clipboard-write"
            allowfullscreen
          ></iframe>
        </div>
      `;
    } else if (game.browserUrl && game.embedMode === 'external') {
      stageHtml = `
        <div class="stage-wrap">
          <div class="stage-fallback">
            <div class="overline">${esc(game.engine)} · ${esc(game.mode)}</div>
            <h2 class="hero-title" style="font-size:32px">${esc(game.title)}</h2>
            <p class="hero-desc" style="margin-bottom:8px">Este jogo abre em tela dedicada para máxima performance no seu navegador.</p>
            <a class="btn-primary" href="${esc(game.browserUrl)}" target="_blank" rel="noopener">Abrir Jogo Agora</a>
          </div>
        </div>
      `;
    } else {
      stageHtml = `
        <div class="stage-wrap">
          <div class="stage-fallback">
            <div class="overline">Download Direto · ${esc(game.engine)}</div>
            <h2 class="hero-title" style="font-size:32px">${esc(game.title)}</h2>
            <p class="hero-desc" style="margin-bottom:8px">Escolha abaixo a versão para baixar no seu celular Android ou no seu computador.</p>
            <div class="hero-actions">
              ${game.apkUrl ? `<a class="btn-primary" href="${esc(game.apkUrl)}" download>Baixar Android APK</a>` : ''}
              ${game.pcUrl ? `<a class="btn-primary" href="${esc(game.pcUrl)}" download>Baixar para PC</a>` : ''}
            </div>
          </div>
        </div>
      `;
    }

    const downloadsHtml = [];
    if (game.apkUrl) {
      downloadsHtml.push(`
        <a class="download-item" href="${esc(game.apkUrl)}" download>
          <div>
            <div class="download-name">Versão Android (.apk)</div>
            <div class="download-meta">${esc([game.apkVersion, game.apkSize].filter(Boolean).join(' · ') || 'Instalação direta no celular')}</div>
          </div>
          <span class="play-arrow">Baixar ↓</span>
        </a>
      `);
    }
    if (game.pcUrl) {
      downloadsHtml.push(`
        <a class="download-item" href="${esc(game.pcUrl)}" download>
          <div>
            <div class="download-name">Versão PC (Windows)</div>
            <div class="download-meta">${esc([game.pcVersion, game.pcSize].filter(Boolean).join(' · ') || 'Download direto para computador')}</div>
          </div>
          <span class="play-arrow">Baixar ↓</span>
        </a>
      `);
    }
    if (game.browserUrl) {
      downloadsHtml.push(`
        <a class="download-item" href="${esc(game.browserUrl)}" target="_blank" rel="noopener">
          <div>
            <div class="download-name">Abrir em Nova Guia</div>
            <div class="download-meta">Execução direta no navegador</div>
          </div>
          <span class="play-arrow">Abrir ↗</span>
        </a>
      `);
    }

    return `
      <div class="arena-topbar">
        <div class="arena-title-wrap">
          <div class="overline" style="margin-bottom:4px">
            ${isMultiplayer(game) ? '<span class="status-dot"></span>' : ''}
            ${esc(game.engine)} · ${esc(game.mode)}
          </div>
          <h1 class="arena-title">${esc(game.title)}</h1>
          <span class="arena-sub">${esc(game.tagline)}</span>
        </div>

        <div class="arena-actions">
          <button class="btn-glass" type="button" id="backCatalogBtn">← Catálogo</button>
          <button class="btn-glass" type="button" id="copyLinkBtn" data-url="${esc(shareUrl)}">Copiar Link</button>
          ${game.browserUrl && game.embedMode !== 'external' ? '<button class="btn-primary" type="button" id="fullscreenBtn">Tela Cheia</button>' : ''}
        </div>
      </div>

      ${stageHtml}

      <section class="arena-details">
        <div class="detail-card">
          <h3>Sobre o jogo</h3>
          <p>${esc(game.description || game.tagline || 'Jogo criado pelo DLuz Games.')}</p>
          ${game.controls ? `
            <div class="detail-block">
              <h3>Controles</h3>
              <p style="margin-bottom:0">${esc(game.controls)}</p>
            </div>
          ` : ''}
          ${game.networkGuide ? `
            <div class="detail-block">
              <h3>Multiplayer & Rede</h3>
              <p style="margin-bottom:0">${esc(game.networkGuide)}</p>
            </div>
          ` : ''}
        </div>

        <div class="detail-card">
          <h3>Downloads & Links</h3>
          <div class="download-stack">
            ${downloadsHtml.join('')}
            ${game.youtubeUrl ? `
              <a class="download-item" href="${esc(game.youtubeUrl)}" target="_blank" rel="noopener">
                <div>
                  <div class="download-name">Vídeo no YouTube</div>
                  <div class="download-meta">Veja como esse jogo foi criado</div>
                </div>
                <span class="play-arrow">Assistir ↗</span>
              </a>
            ` : ''}
          </div>
        </div>
      </section>
    `;
  }

  function render() {
    const pathname = window.location.pathname;
    const match = pathname.match(/^\/jogar\/([^/]+)\/?$/);

    filterPills.style.display = match ? 'none' : 'flex';

    if (match) {
      root.innerHTML = renderArena(decodeURIComponent(match[1]));
      const backBtn = document.getElementById('backCatalogBtn');
      const copyBtn = document.getElementById('copyLinkBtn');
      const fsBtn = document.getElementById('fullscreenBtn');
      if (backBtn) backBtn.addEventListener('click', () => navigate('/'));
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(copyBtn.dataset.url);
            showToast('Link copiado para compartilhar!');
          } catch {
            showToast(copyBtn.dataset.url);
          }
        });
      }
      if (fsBtn) {
        fsBtn.addEventListener('click', () => {
          const stage = document.getElementById('gameStage');
          if (stage?.requestFullscreen) stage.requestFullscreen();
        });
      }
    } else {
      root.innerHTML = renderCatalog();
      root.querySelectorAll('.game-card').forEach((card) => {
        const go = () => navigate(`/jogar/${card.dataset.slug}`);
        card.addEventListener('click', go);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            go();
          }
        });
      });
    }

    root.querySelectorAll('[data-route]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(el.dataset.route);
      });
    });
  }

  document.querySelectorAll('[data-route]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(el.dataset.route);
    });
  });

  filterPills.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill-btn');
    if (!btn) return;
    filterPills.querySelectorAll('.pill-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.filter = btn.dataset.filter;
    render();
  });

  searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    if (window.location.pathname !== '/') navigate('/');
    else render();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== searchInput && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  window.addEventListener('popstate', render);

  loadGames();
})();
