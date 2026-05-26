/**
 * LinkedInPlatform — Adaptador para o LinkedIn Easy Apply
 *
 * Feature 3: Implementação concreta de BasePlatform para o LinkedIn.
 * Encapsula todos os seletores e a lógica específica do LinkedIn,
 * delegando o preenchimento de formulários ao ApplyHandler e FormHandler.
 *
 * Depende de (deve ser carregado após):
 *  - content/utils.js         → window.LinkedInBotUtils
 *  - content/apply-handler.js → window.LinkedInBotApplyHandler
 *  - content/platforms/base-platform.js → window.LinkedInBotBasePlatform
 */

const LinkedInPlatform = Object.assign(
  Object.create(window.LinkedInBotBasePlatform),
  {
    name: 'LinkedIn',

    // ─── Detecção ──────────────────────────────────────────────────

    isCompatible(url) {
      return url.includes('linkedin.com/jobs');
    },

    // ─── Seletores ─────────────────────────────────────────────────

    getJobItemSelectors() {
      return [
        '.job-card-container',
        '.jobs-search-results__list-item',
        'li.scaffold-layout__list-item',
        '[data-occludable-job-id]',
      ];
    },

    getJobTitleSelectors() {
      return [
        '.job-details-jobs-unified-top-card__job-title h1',
        '.jobs-unified-top-card__job-title h1',
        'h1.t-24',
        '.jobs-details__main-content h1',
      ];
    },

    // ─── Candidatura ───────────────────────────────────────────────

    /**
     * Localiza o botão "Candidatura simplificada" (Easy Apply).
     * Delega ao ApplyHandler que já possui lógica de fallback de seletores.
     */
    async findApplyButton() {
      return window.LinkedInBotApplyHandler.findEasyApplyButton();
    },

    /**
     * Verifica se o usuário já se candidatou à vaga atual.
     */
    isAlreadyApplied() {
      return window.LinkedInBotApplyHandler.isAlreadyApplied();
    },

    /**
     * Executa o fluxo completo de candidatura via Easy Apply modal.
     * @param {Object} config - inclui currentJobTitle, resumes[], customAnswers, etc.
     */
    async applyToJob(config) {
      return window.LinkedInBotApplyHandler.applyToCurrentJob(config);
    },

    /**
     * Fecha o modal de candidatura se estiver aberto.
     */
    async closeModal() {
      return window.LinkedInBotApplyHandler.closeModal();
    },

    // ─── Paginação ─────────────────────────────────────────────────

    /**
     * Navega para a próxima página de resultados de vagas.
     * Cobre variações de idioma (PT-BR / EN) e diferentes versões do LinkedIn.
     */
    async goToNextPage() {
      const U = window.LinkedInBotUtils;

      // ── 1. Botão "próxima página" por aria-label ─────────────────────
      const ariaSelectors = [
        // PT-BR
        'button[aria-label="Avançar"]',
        'button[aria-label="Ir para a próxima página"]',
        'button[aria-label="Próxima página"]',
        'button[aria-label="Próxima"]',
        // EN
        'button[aria-label="View next page"]',
        'button[aria-label="Next"]',
        'button[aria-label="Next page"]',
        // Artdeco pagination component
        '.artdeco-pagination__button--next',
        '[data-test-pagination-next-btn]',
      ];

      for (const sel of ariaSelectors) {
        const btn = document.querySelector(sel);
        if (btn && !btn.disabled) {
          U.log(`Próxima página (${sel})`, 'info');
          await U.clickElement(btn);
          return true;
        }
      }

      // ── 2. Paginação numérica: clica no número após a página atual ───
      const currentPageEl = document.querySelector(
        '[aria-current="true"], [aria-current="page"]'
      );
      if (currentPageEl) {
        const parentLi = currentPageEl.closest('li');
        const nextLi = parentLi?.nextElementSibling;
        const nextBtn = nextLi?.querySelector('button, a');
        if (nextBtn && !nextBtn.disabled) {
          U.log('Próxima página (paginação numérica)', 'info');
          await U.clickElement(nextBtn);
          return true;
        }
      }

      // ── 3. Scroll da URL — altera o parâmetro `start` manualmente ────
      // LinkedIn usa ?start=0, ?start=25, ?start=50 …
      const url = new URL(window.location.href);
      const start = parseInt(url.searchParams.get('start') || '0', 10);
      const newStart = start + 25;

      // Verifica se há ao menos uma vaga na página atual antes de avançar
      const hasJobs = !!document.querySelector(
        '[data-occludable-job-id], .job-card-container, .jobs-search-results__list-item'
      );
      if (hasJobs) {
        url.searchParams.set('start', String(newStart));
        U.log(`Próxima página via URL (start=${newStart})`, 'info');
        window.location.href = url.toString();
        return true; // A página vai recarregar — processJobList será chamado novamente
      }

      U.log('Não foi possível encontrar botão de próxima página', 'warn');
      return false;
    },
  }
);

window.LinkedInBotLinkedInPlatform = LinkedInPlatform;
