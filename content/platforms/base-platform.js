/**
 * BasePlatform — Interface base para adaptadores de plataforma de vagas
 *
 * Feature 3: Abstração que permite ao bot funcionar em outros sites além do LinkedIn.
 *
 * Para adicionar suporte a um novo site:
 *  1. Crie `content/platforms/meusite-platform.js` com Object.assign(Object.create(BasePlatform), {...})
 *  2. Implemente todos os métodos obrigatórios (os que lançam Error)
 *  3. Registre em platform-registry.js com PlatformRegistry.register(window.MeuSitePlatform)
 *  4. Adicione o arquivo ao manifest.json (content_scripts.js) e a injectContentScripts() no popup.js
 */

const BasePlatform = {
  /** Nome legível da plataforma (usado em logs) */
  name: 'BasePlatform',

  // ─── Métodos obrigatórios (devem ser sobrescritos) ────────────────

  /**
   * Retorna true se esta plataforma é compatível com a URL dada.
   * @param {string} url
   * @returns {boolean}
   */
  isCompatible(url) {
    throw new Error(`[${this.name}] isCompatible() não implementado`);
  },

  /**
   * Retorna array de seletores CSS para os itens de vaga na listagem.
   * @returns {string[]}
   */
  getJobItemSelectors() {
    throw new Error(`[${this.name}] getJobItemSelectors() não implementado`);
  },

  /**
   * Retorna array de seletores CSS para o título da vaga no painel de detalhes.
   * @returns {string[]}
   */
  getJobTitleSelectors() {
    throw new Error(`[${this.name}] getJobTitleSelectors() não implementado`);
  },

  /**
   * Localiza e retorna o botão de candidatura (Easy Apply ou equivalente).
   * Retorna null se não encontrado.
   * @returns {Promise<Element|null>}
   */
  async findApplyButton() {
    throw new Error(`[${this.name}] findApplyButton() não implementado`);
  },

  /**
   * Verifica se o usuário já se candidatou à vaga atual.
   * @returns {boolean}
   */
  isAlreadyApplied() {
    throw new Error(`[${this.name}] isAlreadyApplied() não implementado`);
  },

  /**
   * Navega para a próxima página de resultados.
   * Retorna true se conseguiu navegar, false se não há próxima página.
   * @returns {Promise<boolean>}
   */
  async goToNextPage() {
    throw new Error(`[${this.name}] goToNextPage() não implementado`);
  },

  /**
   * Executa o fluxo completo de candidatura para a vaga atual.
   * @param {Object} config - Configuração do usuário (perfil, currículos, etc.)
   * @returns {Promise<{success: boolean, message: string}>}
   */
  async applyToJob(config) {
    throw new Error(`[${this.name}] applyToJob() não implementado`);
  },

  // ─── Métodos com implementação padrão (podem ser sobrescritos) ────

  /**
   * Extrai o título da vaga atual usando getJobTitleSelectors().
   * Plataformas com lógica diferente podem sobrescrever este método.
   * @returns {string}
   */
  getJobTitle() {
    const selectors = this.getJobTitleSelectors();
    const U = window.LinkedInBotUtils;
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return U ? U.getText(el) : el.textContent?.trim() || '';
    }
    return '';
  },

  /**
   * Fecha o modal de candidatura se estiver aberto.
   * Implementação padrão: sem ação (plataformas podem sobrescrever).
   * @returns {Promise<void>}
   */
  async closeModal() {
    // Implementação padrão vazia — LinkedIn sobrescreve via ApplyHandler
  },
};

window.LinkedInBotBasePlatform = BasePlatform;
