/**
 * Utilitários gerais para a extensão LinkedIn Easy Apply Bot
 */

const Utils = {
  /**
   * Aguarda um elemento aparecer no DOM
   */
  waitForElement(selector, timeout = 10000, root = document) {
    return new Promise((resolve, reject) => {
      const existing = root.querySelector(selector);
      if (existing) return resolve(existing);

      const observer = new MutationObserver(() => {
        const el = root.querySelector(selector);
        if (el) {
          observer.disconnect();
          resolve(el);
        }
      });

      observer.observe(root.body || root, { childList: true, subtree: true });

      setTimeout(() => {
        observer.disconnect();
        reject(new Error(`Timeout: elemento "${selector}" não encontrado`));
      }, timeout);
    });
  },

  /**
   * Aguarda múltiplos elementos com qualquer dos seletores
   */
  waitForAnyElement(selectors, timeout = 10000, root = document) {
    return new Promise((resolve, reject) => {
      for (const sel of selectors) {
        const existing = root.querySelector(sel);
        if (existing) return resolve({ element: existing, selector: sel });
      }

      const observer = new MutationObserver(() => {
        for (const sel of selectors) {
          const el = root.querySelector(sel);
          if (el) {
            observer.disconnect();
            resolve({ element: el, selector: sel });
            return;
          }
        }
      });

      observer.observe(root.body || root, { childList: true, subtree: true });

      setTimeout(() => {
        observer.disconnect();
        reject(new Error(`Timeout: nenhum elemento encontrado para ${selectors.join(', ')}`));
      }, timeout);
    });
  },

  /**
   * Delay com variação aleatória para simular comportamento humano
   * @param {number} base - Tempo base em ms
   * @param {number} variance - Variação máxima em ms
   */
  humanDelay(base = 1000, variance = 500) {
    const delay = base + Math.random() * variance;
    return new Promise(resolve => setTimeout(resolve, delay));
  },

  /**
   * Simula digitação humana em um campo de texto
   */
  async humanType(element, text) {
    element.focus();
    element.value = '';
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));

    await Utils.humanDelay(100, 100);

    // Usa nativeInputValueSetter para compatibilidade com React
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    )?.set;

    const nativeTextareaSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype, 'value'
    )?.set;

    const setter = element.tagName === 'TEXTAREA' ? nativeTextareaSetter : nativeInputValueSetter;

    if (setter) {
      setter.call(element, text);
    } else {
      element.value = text;
    }

    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
  },

  /**
   * Clica em um elemento com delay
   */
  async clickElement(element) {
    await Utils.humanDelay(300, 200);
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await Utils.humanDelay(200, 100);
    element.click();
  },

  // ─── Logs de Desenvolvedor ─────────────────────────────────────────

  /**
   * Ativa ou desativa os logs de desenvolvedor globalmente.
   * Controlado pela configuração "Logs de desenvolvedor" nas opções.
   * @param {boolean} enabled
   */
  setDebugMode(enabled) {
    window.__linkedInBotDebug = !!enabled;
  },

  /**
   * Loga mensagem no console com prefixo da extensão.
   * Só exibe se "Logs de desenvolvedor" estiver ativado nas opções.
   * @param {string} message
   * @param {'info'|'success'|'warn'|'error'} type
   */
  log(message, type = 'info') {
    if (!window.__linkedInBotDebug) return;
    const prefix = '[LinkedIn Bot]';
    const styles = {
      info:    'color: #0077b5; font-weight: bold',
      success: 'color: #00a550; font-weight: bold',
      warn:    'color: #f5a623; font-weight: bold',
      error:   'color: #e74c3c; font-weight: bold',
    };
    console.log(`%c${prefix} ${message}`, styles[type] || styles.info);
  },

  // ─── Currículos ───────────────────────────────────────────────────

  /**
   * Seleciona o currículo mais adequado para uma vaga baseado em keywords.
   * Pontua cada currículo contando quantas de suas keywords aparecem no título.
   * Em caso de empate ou sem match, retorna o primeiro currículo como fallback.
   *
   * @param {string} jobTitle - Título da vaga atual
   * @param {Array<{id, name, keywords, fileData, fileName, fileType}>} resumes
   * @returns {{ id, name, keywords, fileData, fileName, fileType } | null}
   */
  selectResumeForJob(jobTitle, resumes) {
    if (!resumes || resumes.length === 0) return null;

    const normalTitle = Utils.normalizeText(jobTitle);
    let bestScore = -1;
    let bestResume = null;

    for (const resume of resumes) {
      const keywords = resume.keywords || [];
      const score = keywords.filter(kw =>
        normalTitle.includes(Utils.normalizeText(kw))
      ).length;

      if (score > bestScore) {
        bestScore = score;
        bestResume = resume;
      }
    }

    // Fallback: nenhuma keyword bateu → retorna o primeiro currículo
    if (bestScore === 0) return resumes[0];

    return bestResume;
  },

  // ─── Helpers ──────────────────────────────────────────────────────

  /**
   * Verifica se a string contém alguma palavra-chave (case-insensitive)
   */
  containsKeyword(text, keywords) {
    const lower = text.toLowerCase();
    return keywords.some(kw => lower.includes(kw.toLowerCase()));
  },

  /**
   * Extrai texto de um elemento de forma segura
   */
  getText(element) {
    return element?.textContent?.trim() || '';
  },

  /**
   * Normaliza texto (remove acentos, lowercase)
   */
  normalizeText(text) {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim();
  }
};

window.LinkedInBotUtils = Utils;
