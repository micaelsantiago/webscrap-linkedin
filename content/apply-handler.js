/**
 * Responsável por gerenciar todo o fluxo de candidatura Easy Apply
 */

const ApplyHandler = {

  SELECTORS: {
    // Botão Easy Apply na listagem/detalhe
    easyApplyBtn: [
      'button[aria-label*="Candidatura simplificada"]',
      'button[aria-label*="Easy Apply"]',
      '.jobs-apply-button--top-card',
      'button.jobs-apply-button',
      'button[data-job-id]'
    ],

    // Modal do Easy Apply
    modal: [
      '.jobs-easy-apply-modal',
      '[data-test-modal-id="easy-apply-modal"]',
      'div[role="dialog"][aria-label*="Easy Apply"]',
      'div[role="dialog"][aria-label*="Candidatura"]'
    ],

    // Botões de navegação dentro do modal
    nextBtn: [
      'button[aria-label="Continuar para a próxima etapa"]',
      'button[aria-label="Continue to next step"]',
      'button.artdeco-button--primary[aria-label*="Próxima"]',
      'button.artdeco-button--primary[aria-label*="Next"]',
      'button[data-easy-apply-next-button]'
    ],

    reviewBtn: [
      'button[aria-label="Revisar sua candidatura"]',
      'button[aria-label="Review your application"]',
      'button[aria-label*="Revisar"]',
      'button[aria-label*="Review"]'
    ],

    submitBtn: [
      'button[aria-label="Enviar candidatura"]',
      'button[aria-label="Submit application"]',
      'button[aria-label*="Enviar"]',
      'button[aria-label*="Submit"]'
    ],

    // Botão fechar modal (após sucesso ou erro)
    closeBtn: [
      'button[aria-label="Dispensar"]',
      'button[aria-label="Dismiss"]',
      'button[data-test-modal-close-btn]',
      '.artdeco-modal__dismiss'
    ],

    // Confirmação de sucesso
    successMsg: [
      '.jobs-easy-apply-content h3',
      '[data-test-job-applied-success]',
      '.artdeco-inline-feedback--success'
    ],

    // Erros de validação
    errorMsg: [
      '.artdeco-inline-feedback--error',
      '[data-test-form-element-error-message]',
      '.fb-dash-form-element__error-message'
    ]
  },

  /**
   * Tenta candidatar-se à vaga atualmente selecionada
   * @param {Object} config - Configurações do usuário
   * @returns {{ success: boolean, message: string }}
   */
  async applyToCurrentJob(config) {
    const U = window.LinkedInBotUtils;
    const F = window.LinkedInBotFormHandler;

    try {
      // 1. Encontra e clica no botão Easy Apply
      const easyApplyBtn = await ApplyHandler.findEasyApplyButton();
      if (!easyApplyBtn) {
        return { success: false, message: 'Botão Easy Apply não encontrado' };
      }

      U.log('Clicando em Easy Apply...', 'info');
      await U.clickElement(easyApplyBtn);

      // 2. Aguarda o modal abrir
      const modal = await ApplyHandler.waitForModal();
      if (!modal) {
        return { success: false, message: 'Modal não abriu' };
      }

      U.log('Modal aberto, iniciando preenchimento...', 'success');
      await U.humanDelay(800, 300);

      // 3. Navega pelas etapas do formulário
      const result = await ApplyHandler.navigateForm(modal, config);
      return result;

    } catch (err) {
      U.log(`Erro na candidatura: ${err.message}`, 'error');
      await ApplyHandler.closeModal();
      return { success: false, message: err.message };
    }
  },

  /**
   * Navega por todas as etapas do formulário
   */
  async navigateForm(modal, config) {
    const U = window.LinkedInBotUtils;
    const F = window.LinkedInBotFormHandler;
    const MAX_STEPS = 15;
    let stepCount = 0;

    while (stepCount < MAX_STEPS) {
      stepCount++;
      U.log(`Etapa ${stepCount}...`);

      await U.humanDelay(600, 300);

      // Verifica se há erro de validação
      const errors = modal.querySelectorAll(ApplyHandler.SELECTORS.errorMsg.join(', '));
      if (errors.length > 0) {
        U.log(`Erro de validação na etapa ${stepCount}`, 'warn');
        // Tenta preencher campos com erro
        await F.fillCurrentStep(modal, config);
        await U.humanDelay(400, 200);
      }

      // Preenche campos da etapa atual
      await F.fillCurrentStep(modal, config);
      await U.humanDelay(500, 300);

      // ── Verifica perguntas adicionais não respondidas ────────────
      const unansweredQuestions = F.getUnansweredQuestions(modal);

      if (unansweredQuestions.length > 0) {
        U.log(`${unansweredQuestions.length} pergunta(s) adicional(is) sem resposta — abrindo diálogo`, 'warn');

        const promptResult = await ApplyHandler.handleUnansweredQuestions(
          unansweredQuestions,
          config
        );

        if (promptResult.cancelled) {
          U.log('Candidatura cancelada pelo usuário (perguntas adicionais)', 'warn');
          await ApplyHandler.closeModal();
          return { success: false, cancelled: true, message: 'Cancelado pelo usuário nas perguntas adicionais' };
        }

        // Aplica as respostas nos campos do formulário
        await F.applyUserAnswers(promptResult.answers);

        // Salva respostas no storage para futuras vagas
        if (promptResult.shouldSave && promptResult.answers.size > 0) {
          await ApplyHandler.saveAnswersToStorage(promptResult.answers, F, config);
        }

        await U.humanDelay(400, 200);
      }
      // ────────────────────────────────────────────────────────────

      // Procura botões de ação (na ordem: próximo → revisar → enviar → fechar sucesso)
      const actionBtn = await ApplyHandler.findActionButton(modal);

      if (!actionBtn) {
        U.log('Nenhum botão de ação encontrado', 'warn');
        break;
      }

      const btnLabel = (actionBtn.getAttribute('aria-label') || actionBtn.textContent || '').toLowerCase();
      U.log(`Clicando em: "${btnLabel}"`);

      // Se é botão de envio final
      if (ApplyHandler.isSubmitButton(actionBtn)) {
        await U.clickElement(actionBtn);
        await U.humanDelay(2000, 500);

        // Verifica sucesso
        const success = await ApplyHandler.checkSuccess(modal);
        if (success) {
          await U.humanDelay(1000, 300);
          await ApplyHandler.closeModal();
          return { success: true, message: 'Candidatura enviada com sucesso!' };
        } else {
          // Pode ter dado erro, tenta continuar
          continue;
        }
      }

      // Clica para próxima etapa
      await U.clickElement(actionBtn);
      await U.humanDelay(1000, 400);
    }

    await ApplyHandler.closeModal();
    return { success: false, message: `Formulário não concluído após ${stepCount} etapas` };
  },

  /**
   * Exibe o diálogo de perguntas adicionais para o usuário
   *
   * @param {Array} unansweredQuestions - Lista de perguntas sem resposta
   * @param {Object} config - Config atual (para obter jobTitle)
   * @returns {Promise<{cancelled, answers, shouldSave}>}
   */
  async handleUnansweredQuestions(unansweredQuestions, config) {
    const QP = window.LinkedInBotQuestionPrompt;

    if (!QP) {
      // Módulo não carregado — pula sem cancelar (comportamento de segurança)
      window.LinkedInBotUtils?.log('QuestionPrompt não carregado — pulando perguntas adicionais', 'warn');
      return { cancelled: false, answers: new Map(), shouldSave: false };
    }

    const jobTitle = config.currentJobTitle || 'Vaga';
    return QP.askQuestions(unansweredQuestions, jobTitle);
  },

  /**
   * Persiste as respostas do usuário no chrome.storage.local
   * para que sejam reutilizadas automaticamente em futuras vagas.
   *
   * @param {Map} answers
   * @param {Object} F - FormHandler
   * @param {Object} config - Config atual (atualizado in-place com as novas respostas)
   */
  async saveAnswersToStorage(answers, F, config) {
    const U = window.LinkedInBotUtils;
    try {
      const stored = await chrome.storage.local.get(['customAnswers']);
      const existing = stored.customAnswers || {};
      const updated = { ...existing };

      for (const [selectEl, { text: answerText }] of answers) {
        const label = F.getFieldLabel(selectEl);
        if (label && answerText) {
          updated[label] = answerText;
          U.log(`Resposta salva: "${label}" → "${answerText}"`, 'info');
        }
      }

      await chrome.storage.local.set({ customAnswers: updated });

      // Atualiza config em memória para que a mesma execução use as novas respostas
      config.customAnswers = updated;

      U.log('Respostas adicionais salvas com sucesso ✅', 'success');
    } catch (err) {
      U.log(`Erro ao salvar respostas: ${err.message}`, 'error');
    }
  },

  /**
   * Palavras-chave que identificam o botão Easy Apply (candidatura interna do LinkedIn)
   */
  EASY_APPLY_KEYWORDS: [
    'candidatura simplificada',
    'easy apply',
  ],

  /**
   * Palavras-chave que identificam candidatura EXTERNA (abre outro site).
   * Botões com esses textos devem ser IGNORADOS.
   */
  EXTERNAL_APPLY_KEYWORDS: [
    'candidatar-se',          // "Candidatar-se" = external no LinkedIn PT-BR
    'apply on company',
    'apply on employer',
    'apply externally',
    'apply on ',              // "Apply on Inhire", "Apply on Greenhouse"…
    'candidatar no site',
    'site da empresa',
  ],

  /**
   * Verifica se um botão é um botão Easy Apply legítimo (candidatura interna).
   * Retorna false para botões de candidatura externa.
   *
   * @param {HTMLButtonElement} btn
   * @returns {boolean}
   */
  isEasyApplyButton(btn) {
    if (!btn || btn.disabled) return false;

    const text = (btn.textContent || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
    const combined = `${text} ${aria}`;

    // Deve conter palavra-chave de Easy Apply
    const hasEasyApplyKw = ApplyHandler.EASY_APPLY_KEYWORDS.some(kw => combined.includes(kw));
    if (!hasEasyApplyKw) return false;

    // NÃO deve conter palavra-chave de candidatura externa
    const hasExternalKw = ApplyHandler.EXTERNAL_APPLY_KEYWORDS.some(kw => combined.includes(kw));
    return !hasExternalKw;
  },

  /**
   * Verifica se a vaga atual usa candidatura EXTERNA (não Easy Apply).
   * Deve ser chamado ANTES de tentar clicar em qualquer botão de candidatura.
   *
   * @returns {boolean}
   */
  isExternalApplication() {
    const U = window.LinkedInBotUtils;

    const detailPanel =
      document.querySelector('.scaffold-layout__detail') ||
      document.querySelector('.jobs-search__job-details--container') ||
      document;

    // Procura botão de candidatura no painel de detalhes
    const candidateBtns = detailPanel.querySelectorAll(
      'button[data-live-test-job-apply-button], ' +
      'button#jobs-apply-button-id, ' +
      '.jobs-apply-button--top-card button, ' +
      'button.jobs-apply-button'
    );

    for (const btn of candidateBtns) {
      if (btn.disabled) continue;
      const text = (btn.textContent || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
      const combined = `${text} ${aria}`;

      const isExternal = ApplyHandler.EXTERNAL_APPLY_KEYWORDS.some(kw => combined.includes(kw));
      if (isExternal) {
        U.log(`Candidatura externa detectada: "${btn.textContent.trim()}"`, 'warn');
        return true;
      }
    }

    return false;
  },

  /**
   * Encontra o botão Easy Apply na página.
   * NUNCA retorna botões de candidatura externa.
   */
  async findEasyApplyButton() {
    const U = window.LinkedInBotUtils;

    // Prioriza o painel de detalhes da vaga (coluna direita)
    const detailPanel =
      document.querySelector('.scaffold-layout__detail') ||
      document.querySelector('.jobs-search__job-details--container') ||
      document.querySelector('.job-view-layout') ||
      document;

    // ── Varredura rigorosa: valida texto em TODOS os botões ───────────
    for (const btn of detailPanel.querySelectorAll('button')) {
      if (ApplyHandler.isEasyApplyButton(btn)) {
        U.log(
          `Easy Apply encontrado: "${btn.textContent.trim()}" | aria="${btn.getAttribute('aria-label')}"`,
          'success'
        );
        return btn;
      }
    }

    // Debug — loga os botões encontrados para diagnóstico
    U.log('Easy Apply NÃO encontrado. Botões no painel:', 'warn');
    let logCount = 0;
    detailPanel.querySelectorAll('button').forEach((btn, i) => {
      const t = btn.textContent.trim().replace(/\s+/g, ' ').substring(0, 60);
      const a = btn.getAttribute('aria-label') || '';
      if ((t || a) && logCount < 15) {
        console.log(`  [btn ${i}] text="${t}" | aria="${a}" | disabled=${btn.disabled}`);
        logCount++;
      }
    });

    return null;
  },

  /**
   * Aguarda o modal do Easy Apply aparecer
   */
  async waitForModal() {
    const U = window.LinkedInBotUtils;
    try {
      const { element } = await U.waitForAnyElement(ApplyHandler.SELECTORS.modal, 8000);
      return element;
    } catch {
      // Tenta seletores mais amplos
      try {
        return await U.waitForElement('div[role="dialog"]', 5000);
      } catch {
        return null;
      }
    }
  },

  /**
   * Encontra o botão de ação adequado para o estado atual
   */
  async findActionButton(modal) {
    // Tenta botão "Enviar candidatura" primeiro
    for (const sel of ApplyHandler.SELECTORS.submitBtn) {
      const btn = modal.querySelector(sel);
      if (btn && !btn.disabled && btn.offsetParent !== null) return btn;
    }

    // Botão "Revisar"
    for (const sel of ApplyHandler.SELECTORS.reviewBtn) {
      const btn = modal.querySelector(sel);
      if (btn && !btn.disabled && btn.offsetParent !== null) return btn;
    }

    // Botão "Próxima etapa"
    for (const sel of ApplyHandler.SELECTORS.nextBtn) {
      const btn = modal.querySelector(sel);
      if (btn && !btn.disabled && btn.offsetParent !== null) return btn;
    }

    // Busca genérica por botão primário visível no modal
    const primaryBtns = modal.querySelectorAll('button.artdeco-button--primary, button[data-easy-apply-next-button]');
    for (const btn of primaryBtns) {
      if (!btn.disabled && btn.offsetParent !== null) return btn;
    }

    return null;
  },

  /**
   * Verifica se um botão é o botão de envio final
   */
  isSubmitButton(btn) {
    const text = (btn.textContent || '').toLowerCase();
    const ariaLabel = (btn.getAttribute('aria-label') || '').toLowerCase();
    const combined = text + ' ' + ariaLabel;
    return (
      combined.includes('enviar') ||
      combined.includes('submit') ||
      combined.includes('send application')
    );
  },

  /**
   * Verifica se a candidatura foi enviada com sucesso
   */
  async checkSuccess(modal) {
    const U = window.LinkedInBotUtils;
    await U.humanDelay(500, 200);

    // Verifica mensagem de sucesso no modal
    for (const sel of ApplyHandler.SELECTORS.successMsg) {
      const el = modal.querySelector(sel) || document.querySelector(sel);
      if (el) {
        const text = el.textContent.toLowerCase();
        if (
          text.includes('candidatura enviada') ||
          text.includes('applied') ||
          text.includes('application submitted') ||
          text.includes('sucesso')
        ) {
          return true;
        }
      }
    }

    // Verifica se o modal fechou (sinal de sucesso)
    const modalExists = document.querySelector(ApplyHandler.SELECTORS.modal.join(', '));
    if (!modalExists || modalExists.offsetParent === null) {
      return true;
    }

    return false;
  },

  /**
   * Fecha o modal atual (sucesso ou cancelamento)
   */
  async closeModal() {
    const U = window.LinkedInBotUtils;

    // Tenta botão fechar
    for (const sel of ApplyHandler.SELECTORS.closeBtn) {
      const btn = document.querySelector(sel);
      if (btn && btn.offsetParent !== null) {
        await U.clickElement(btn);
        await U.humanDelay(500, 200);
        return;
      }
    }

    // Pressiona ESC como fallback
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await U.humanDelay(300, 100);
  },

  /**
   * Verifica se a vaga atual já foi candidatada
   * Usa apenas indicadores muito específicos para evitar falsos positivos
   */
  isAlreadyApplied() {
    const U = window.LinkedInBotUtils;

    // Seletores específicos do estado "já candidatado" (NÃO incluir classes do botão de candidatura)
    const indicators = [
      '.jobs-application-outcome-callout--applied',   // Badge de confirmação pós-envio
      '[data-test-job-applied-badge]',                // Atributo de teste do LinkedIn
      '.artdeco-inline-feedback--success',            // Feedback de sucesso após envio
    ];

    for (const sel of indicators) {
      if (document.querySelector(sel)) {
        U.log(`Já candidatado (seletor: ${sel})`, 'warn');
        return true;
      }
    }

    // Verifica texto apenas em área muito específica (footer do top-card)
    // Evita o header que contém o texto "Candidatura simplificada"
    const footerArea = document.querySelector(
      '.jobs-unified-top-card__footer-wrapper, ' +
      '.job-details-jobs-unified-top-card__primary-description-without-tagline, ' +
      '.jobs-s-apply__application-status'
    );
    if (footerArea) {
      const text = footerArea.textContent.toLowerCase();
      if (text.includes('candidatura enviada') || text.includes('application submitted')) {
        U.log('Já candidatado (texto no footer)', 'warn');
        return true;
      }
    }

    return false;
  }
};

window.LinkedInBotApplyHandler = ApplyHandler;
