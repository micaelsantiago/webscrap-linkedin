/**
 * Script principal de conteúdo — orquestra o bot de candidaturas
 *
 * Feature 1: Logs de desenvolvedor controláveis via config.devLogs
 * Feature 2: Múltiplos currículos — passa currentJobTitle para o form-handler
 * Feature 3: Abstração de plataforma — usa this.platform via PlatformRegistry
 */

// Guarda contra dupla inicialização (injeção programática múltipla)
if (window.__linkedInBotInitialized) {
  console.log('%c[LinkedIn Bot] Já inicializado, ignorando reinjeção.', 'color:#f5a623');
} else {
  window.__linkedInBotInitialized = true;
}

const LinkedInBot = {
  isRunning: false,
  stats: { applied: 0, skipped: 0, errors: 0 },
  config: {},
  overlay: null,
  platform: null,  // Feature 3: adaptador da plataforma atual

  async init() {
    // Aguarda módulos carregarem
    if (!window.LinkedInBotUtils) return;

    // Feature 3: detecta a plataforma pelo URL atual
    this.platform = window.LinkedInBotPlatformRegistry
      ? window.LinkedInBotPlatformRegistry.detect()
      : null;

    if (!this.platform) {
      console.log('%c[LinkedIn Bot] Nenhuma plataforma compatível detectada nesta página.', 'color:#f5a623');
    }

    // Escuta mensagens do popup
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg.action === 'START_BOT') {
        this.start(msg.config).then(() => sendResponse({ ok: true }));
        return true;
      }
      if (msg.action === 'STOP_BOT') {
        this.stop();
        sendResponse({ ok: true });
        return true;
      }
      if (msg.action === 'GET_STATUS') {
        sendResponse({
          isRunning: this.isRunning,
          stats: this.stats
        });
        return true;
      }
    });

    // Notifica popup que o content script está pronto
    chrome.runtime.sendMessage({ action: 'CONTENT_READY' }).catch(() => {});
  },

  async start(config) {
    if (this.isRunning) return;

    // Feature 1: ativa/desativa logs de desenvolvedor ANTES do primeiro log
    window.LinkedInBotUtils.setDebugMode(config.devLogs === true);

    this.isRunning = true;
    this.config = config;
    this.stats = { applied: 0, skipped: 0, errors: 0 };

    const U = window.LinkedInBotUtils;
    U.log('Bot iniciado!', 'success');

    this.showOverlay();
    this.updateOverlay('Iniciando...', 'running');

    try {
      await this.processJobList();
    } catch (err) {
      U.log(`Erro fatal: ${err.message}`, 'error');
    }

    this.isRunning = false;
    this.updateOverlay(`Concluído! ✅ ${this.stats.applied} candidaturas`, 'done');
    this.notifyPopup();
  },

  stop() {
    this.isRunning = false;
    window.LinkedInBotUtils?.log('Bot parado pelo usuário', 'warn');
    this.updateOverlay('Parado pelo usuário', 'stopped');
    this.notifyPopup();
  },

  /**
   * Processa a lista de vagas da página atual
   */
  async processJobList() {
    const U = window.LinkedInBotUtils;

    // Feature 3: obtém seletores via adaptador de plataforma (com fallback hardcoded)
    const JOB_ITEM_SELECTORS = this.platform
      ? this.platform.getJobItemSelectors()
      : [
          '.job-card-container',
          '.jobs-search-results__list-item',
          'li.scaffold-layout__list-item',
          '[data-occludable-job-id]'
        ];

    let attempts = 0;
    let jobItems = [];

    while (jobItems.length === 0 && attempts < 5) {
      for (const sel of JOB_ITEM_SELECTORS) {
        jobItems = Array.from(document.querySelectorAll(sel));
        if (jobItems.length > 0) break;
      }
      if (jobItems.length === 0) {
        await U.humanDelay(2000, 500);
        attempts++;
      }
    }

    if (jobItems.length === 0) {
      U.log('Nenhuma vaga encontrada na lista', 'warn');
      this.updateOverlay('Nenhuma vaga encontrada', 'done');
      return;
    }

    // ── Scroll para forçar o lazy-render de todos os itens da página ──
    // O LinkedIn renderiza apenas os itens visíveis no viewport.
    // Rolar a lista força o carregamento de todos os ~25 itens da página.
    await this.scrollJobListToLoad(JOB_ITEM_SELECTORS);

    // Re-coleta após scroll (pode ter novos itens renderizados)
    let allJobItems = [];
    for (const sel of JOB_ITEM_SELECTORS) {
      allJobItems = Array.from(document.querySelectorAll(sel));
      if (allJobItems.length > 0) break;
    }
    if (allJobItems.length === 0) allJobItems = jobItems;
    // ─────────────────────────────────────────────────────────────────

    U.log(`${allJobItems.length} vagas encontradas`, 'success');

    // IDs já processados nesta página (evita duplicatas promovidas/orgânicas)
    const processedIds = new Set();

    for (let i = 0; i < allJobItems.length; i++) {
      if (!this.isRunning) break;

      // ── Deduplicação por job ID ──────────────────────────────────
      const jobId = allJobItems[i].getAttribute('data-job-id') ||
                    allJobItems[i].getAttribute('data-occludable-job-id') ||
                    allJobItems[i].querySelector('[data-job-id]')?.getAttribute('data-job-id');
      if (jobId) {
        if (processedIds.has(jobId)) {
          U.log(`Vaga duplicada ignorada (ID: ${jobId})`, 'warn');
          continue;
        }
        processedIds.add(jobId);
      }
      // ────────────────────────────────────────────────────────────

      // ── Verifica limite de candidaturas ─────────────────────────
      const maxApps = this.config.maxApplications || 0;
      if (maxApps > 0 && this.stats.applied >= maxApps) {
        U.log(`Limite de ${maxApps} candidaturas atingido! Parando.`, 'warn');
        this.isRunning = false;
        this.updateOverlay(`🏁 Limite de ${maxApps} atingido! ✅ ${this.stats.applied} enviadas`, 'done');
        this.notifyPopup();
        return;
      }
      // ────────────────────────────────────────────────────────────

      const jobItem = allJobItems[i];
      // "pg X/Y" = posição na página atual; "✅ N/LIMITE" = candidaturas enviadas / limite definido
      const limitLabel = maxApps > 0 ? ` (lim. ${maxApps})` : ' ∞';
      this.updateOverlay(
        `Pg. ${i + 1}/${allJobItems.length} | ✅ ${this.stats.applied}${limitLabel} | ⏭ ${this.stats.skipped} | ❌ ${this.stats.errors}`,
        'running'
      );

      await this.processJobItem(jobItem, i + 1, allJobItems.length);
      await U.humanDelay(
        this.config.delayBetweenJobs || 2000,
        500
      );
    }

    // Tenta ir para próxima página se configurado
    if (this.isRunning && this.config.autoNextPage) {
      const went = await this.goToNextPage();
      if (went) {
        await U.humanDelay(3000, 1000);
        await this.processJobList(); // Recursão para próxima página
      }
    }
  },

  /**
   * Carrega todos os itens de vaga da página atual forçando o lazy-render
   * do LinkedIn via scroll do container correto.
   *
   * Estratégia principal: percorre os ancestrais do primeiro item de vaga
   * e encontra o primeiro que REALMENTE aceita mudanças de scrollTop.
   * Fallback: repete scrollIntoView no último item visível.
   *
   * @param {string[]} itemSelectors
   */
  async scrollJobListToLoad(itemSelectors) {
    const U = window.LinkedInBotUtils;
    U.log('Carregando vagas via scroll...', 'info');
    this.updateOverlay('Carregando vagas...', 'running');

    // ── Localiza o container rolável real ────────────────────────────
    const container = this._findScrollableJobList(itemSelectors);

    if (container) {
      U.log(`Container de scroll: <${container.tagName} class="${container.className.slice(0, 60)}">`, 'info');
      await this._scrollContainerDown(container, itemSelectors, U);
    } else {
      // Fallback: scrollIntoView repetido no último item visível
      U.log('Container não encontrado — usando scrollIntoView como fallback', 'warn');
      await this._scrollViaLastItem(itemSelectors, U);
    }

    let count = 0;
    for (const sel of itemSelectors) {
      count = Math.max(count, document.querySelectorAll(sel).length);
    }
    U.log(`${count} vagas carregadas após scroll`, 'success');
  },

  /**
   * Encontra o container DOM que realmente controla o scroll da lista de vagas.
   * Sobe pelos ancestrais do primeiro item de vaga e testa se o scrollTop
   * pode ser alterado (evita falso-positivos com overflow mas sem scroll real).
   *
   * @param {string[]} itemSelectors
   * @returns {Element|null}
   */
  _findScrollableJobList(itemSelectors) {
    // Ponto de partida: primeiro item de vaga no DOM
    let anchor = null;
    for (const sel of itemSelectors) {
      anchor = document.querySelector(sel);
      if (anchor) break;
    }
    if (!anchor) return null;

    // Sobe pelos ancestrais testando scrollabilidade real
    let el = anchor.parentElement;
    while (el && el !== document.documentElement) {
      const style = window.getComputedStyle(el);
      const overflowY = style.overflowY;

      if (overflowY === 'auto' || overflowY === 'scroll') {
        const hasContent = el.scrollHeight > el.clientHeight + 20;

        if (hasContent) {
          // Teste real: tenta mover o scrollTop 1px
          if (el.scrollTop > 0) {
            // Já foi rolado — definitivamente scrollável
            return el;
          }
          const before = el.scrollTop; // = 0
          el.scrollTop = 1;
          if (el.scrollTop > 0) {
            el.scrollTop = 0; // Reset
            return el;
          }
          // Não moveu — não é o container certo, continua subindo
        }
      }
      el = el.parentElement;
    }
    return null;
  },

  /**
   * Rola o container identificado até o fim, esperando novos itens serem
   * renderizados pelo LinkedIn a cada passo.
   *
   * @param {Element} container
   * @param {string[]} itemSelectors
   * @param {Object} U - LinkedInBotUtils
   */
  async _scrollContainerDown(container, itemSelectors, U) {
    const MAX_STEPS = 40;
    let lastScrollTop = container.scrollTop;
    let stableRounds = 0;
    let lastItemCount = 0;

    for (let step = 0; step < MAX_STEPS; step++) {
      container.scrollTop += 450;
      await U.humanDelay(350, 100);

      const currentTop = container.scrollTop;
      let itemCount = 0;
      for (const sel of itemSelectors) {
        itemCount = Math.max(itemCount, document.querySelectorAll(sel).length);
      }

      if (currentTop === lastScrollTop && itemCount === lastItemCount) {
        stableRounds++;
        if (stableRounds >= 3) break; // Chegou ao fim ou trava
      } else {
        stableRounds = 0;
      }

      lastScrollTop = currentTop;
      lastItemCount = itemCount;
    }

    // Volta ao topo para iniciar o processamento do começo
    container.scrollTop = 0;
    await U.humanDelay(700, 200);
  },

  /**
   * Fallback de scroll: chama scrollIntoView no último item visível
   * repetidamente, aguardando novos itens aparecerem no DOM.
   *
   * @param {string[]} itemSelectors
   * @param {Object} U
   */
  async _scrollViaLastItem(itemSelectors, U) {
    let prevCount = 0;
    let stableRounds = 0;

    for (let round = 0; round < 20 && stableRounds < 3; round++) {
      let items = [];
      for (const sel of itemSelectors) {
        items = Array.from(document.querySelectorAll(sel));
        if (items.length > 0) break;
      }

      if (items.length > prevCount) {
        prevCount = items.length;
        stableRounds = 0;
      } else {
        stableRounds++;
      }

      // Rola o último item para dentro do viewport
      if (items.length > 0) {
        items[items.length - 1].scrollIntoView({ behavior: 'smooth', block: 'end' });
      }

      await U.humanDelay(550, 150);
    }

    // Volta ao início
    const first = (() => {
      for (const sel of itemSelectors) {
        const el = document.querySelector(sel);
        if (el) return el;
      }
    })();
    first?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    await U.humanDelay(600, 200);
  },

  /**
   * Processa um item de vaga individual
   */
  async processJobItem(jobItem, current, total) {
    const U = window.LinkedInBotUtils;

    // Feature 3: referência ao apply handler via plataforma (ou fallback direto)
    const A = this.platform
      ? null  // plataforma expõe applyToJob() e isAlreadyApplied() diretamente
      : window.LinkedInBotApplyHandler;

    try {
      // Clica na vaga para abrir detalhes
      await U.clickElement(jobItem);

      // Feature 3: obtém seletores de título via plataforma (com fallback)
      const titleSelectors = this.platform
        ? this.platform.getJobTitleSelectors()
        : [
            '.job-details-jobs-unified-top-card__job-title h1',
            '.jobs-unified-top-card__job-title h1',
            'h1.t-24',
            '.jobs-details__main-content h1',
          ];

      let titleEl = null;
      try {
        const { element } = await U.waitForAnyElement(titleSelectors, 6000);
        titleEl = element;
      } catch {
        // Fallback: espera fixo
        await U.humanDelay(2500, 500);
        for (const sel of titleSelectors) {
          titleEl = document.querySelector(sel);
          if (titleEl) break;
        }
      }

      // Pausa extra para o botão de candidatura renderizar
      await U.humanDelay(800, 300);

      const jobTitle = titleEl?.textContent?.trim() || `Vaga ${current}`;

      U.log(`Processando: "${jobTitle}"`);

      // Verifica filtro de palavras-chave
      if (this.config.keywordFilter?.length > 0) {
        const passes = U.containsKeyword(jobTitle, this.config.keywordFilter);
        if (!passes) {
          U.log(`Ignorada (filtro): "${jobTitle}"`, 'warn');
          this.stats.skipped++;
          this.notifyPopup();
          return;
        }
      }

      // Feature 3: verifica se já candidatou via plataforma ou handler direto
      const alreadyApplied = this.platform
        ? this.platform.isAlreadyApplied()
        : window.LinkedInBotApplyHandler.isAlreadyApplied();

      if (alreadyApplied) {
        U.log(`Já candidatado: "${jobTitle}"`, 'warn');
        this.stats.skipped++;
        this.notifyPopup();
        return;
      }

      // ── Detecta candidatura externa ANTES de tentar clicar ─────────
      // (Ex: "Candidatar-se no site da empresa", Inhire, Gupy, etc.)
      const applyHandler = window.LinkedInBotApplyHandler;
      if (applyHandler?.isExternalApplication()) {
        U.log(`⏭ Candidatura externa ignorada: "${jobTitle}"`, 'warn');
        this.stats.skipped++;
        this.notifyPopup();
        return;
      }
      // ────────────────────────────────────────────────────────────────

      // Verifica se tem botão Easy Apply
      const hasEasyApply = await this.checkHasEasyApply();
      if (!hasEasyApply) {
        U.log(`Sem Easy Apply: "${jobTitle}"`, 'warn');
        this.stats.skipped++;
        this.notifyPopup();
        return;
      }

      // Feature 2: injeta currentJobTitle no config para seleção de currículo
      // Feature 3: delega candidatura ao adaptador de plataforma
      const applyConfig = { ...this.config, currentJobTitle: jobTitle };

      const result = this.platform
        ? await this.platform.applyToJob(applyConfig)
        : await window.LinkedInBotApplyHandler.applyToCurrentJob(applyConfig);

      if (result.success) {
        U.log(`✅ Candidatado: "${jobTitle}"`, 'success');
        this.stats.applied++;
      } else if (result.cancelled) {
        // Usuário cancelou manualmente nas perguntas adicionais
        U.log(`⏭ Pulada (cancelada pelo usuário): "${jobTitle}"`, 'warn');
        this.stats.skipped++;
      } else {
        U.log(`❌ Falhou: "${jobTitle}" — ${result.message}`, 'error');
        this.stats.errors++;
      }

      this.notifyPopup();

    } catch (err) {
      U.log(`Erro ao processar vaga: ${err.message}`, 'error');
      this.stats.errors++;
      this.notifyPopup();

      // Fecha qualquer modal aberto
      const closeHandler = this.platform
        ? () => this.platform.closeModal?.()
        : () => window.LinkedInBotApplyHandler.closeModal();
      await closeHandler().catch(() => {});
    }
  },

  /**
   * Verifica se a vaga atual tem o botão Easy Apply
   */
  async checkHasEasyApply() {
    await window.LinkedInBotUtils.humanDelay(400, 200);
    // Feature 3: usa o método da plataforma ou handler direto
    const btn = this.platform
      ? await this.platform.findApplyButton()
      : await window.LinkedInBotApplyHandler.findEasyApplyButton();
    return btn !== null;
  },

  /**
   * Tenta ir para a próxima página de resultados
   */
  async goToNextPage() {
    // Feature 3: delega navegação à plataforma
    if (this.platform) {
      return this.platform.goToNextPage();
    }

    // Fallback LinkedIn (compatibilidade retroativa)
    const U = window.LinkedInBotUtils;
    const nextBtn = document.querySelector(
      'button[aria-label="View next page"], li.artdeco-pagination__indicator--number button[aria-current] + li button'
    );

    if (nextBtn && !nextBtn.disabled) {
      U.log('Indo para próxima página...', 'info');
      await U.clickElement(nextBtn);
      return true;
    }

    return false;
  },

  // ─── Overlay de status ──────────────────────────────────────────

  showOverlay() {
    if (this.overlay) {
      this.overlay.style.display = 'block';
      return;
    }

    this.overlay = document.createElement('div');
    this.overlay.id = 'linkedin-bot-overlay';
    this.overlay.innerHTML = `
      <div class="lbot-header">
        <span class="lbot-icon">🤖</span>
        <span class="lbot-title">LinkedIn Bot</span>
        <button class="lbot-close" id="lbot-stop-btn">■ Parar</button>
      </div>
      <div class="lbot-body">
        <div class="lbot-status" id="lbot-status-text">Iniciando...</div>
        <div class="lbot-stats" id="lbot-stats">
          <span class="lbot-stat lbot-applied">✅ 0</span>
          <span class="lbot-stat lbot-skipped">⏭ 0</span>
          <span class="lbot-stat lbot-errors">❌ 0</span>
        </div>
      </div>
    `;

    document.body.appendChild(this.overlay);

    document.getElementById('lbot-stop-btn')?.addEventListener('click', () => {
      this.stop();
    });
  },

  updateOverlay(message, state = 'running') {
    if (!this.overlay) return;

    const statusEl = document.getElementById('lbot-status-text');
    const statsEl = document.getElementById('lbot-stats');

    if (statusEl) statusEl.textContent = message;

    if (statsEl) {
      statsEl.innerHTML = `
        <span class="lbot-stat lbot-applied">✅ ${this.stats.applied}</span>
        <span class="lbot-stat lbot-skipped">⏭ ${this.stats.skipped}</span>
        <span class="lbot-stat lbot-errors">❌ ${this.stats.errors}</span>
      `;
    }

    this.overlay.dataset.state = state;
  },

  // ─── Comunicação com o popup ─────────────────────────────────────

  notifyPopup() {
    chrome.runtime.sendMessage({
      action: 'STATS_UPDATE',
      isRunning: this.isRunning,
      stats: this.stats
    }).catch(() => {});
  }
};

// Inicia quando o DOM estiver pronto
// (evita dupla inicialização se injetado programaticamente)
if (!window.__linkedInBotListenerRegistered) {
  window.__linkedInBotListenerRegistered = true;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => LinkedInBot.init());
  } else {
    LinkedInBot.init();
  }
}
