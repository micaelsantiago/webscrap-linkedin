/**
 * PlatformRegistry — Registro e detecção automática de plataformas de vagas
 *
 * Feature 3: Fábrica que detecta qual plataforma está ativa com base na URL atual.
 *
 * Para adicionar uma nova plataforma:
 *   PlatformRegistry.register(window.MeuSitePlatform);
 *
 * A ordem de registro define a prioridade: plataformas registradas primeiro
 * são verificadas primeiro em detectPlatform().
 */

const PlatformRegistry = {
  _platforms: [],

  /**
   * Registra uma plataforma no registry.
   * @param {{ name: string, isCompatible(url): boolean, ...}} platform
   */
  register(platform) {
    this._platforms.push(platform);
  },

  /**
   * Encontra a primeira plataforma compatível com a URL fornecida.
   * @param {string} url
   * @returns {Object|null} - instância de plataforma ou null
   */
  detectPlatform(url) {
    return this._platforms.find(p => p.isCompatible(url)) || null;
  },

  /**
   * Detecta a plataforma com base na URL atual (window.location.href).
   * @returns {Object|null}
   */
  detect() {
    return this.detectPlatform(window.location.href);
  },

  /**
   * Retorna a lista de todas as plataformas registradas.
   * @returns {string[]} - nomes das plataformas
   */
  listRegistered() {
    return this._platforms.map(p => p.name);
  },
};

// ─── Registro das plataformas built-in ───────────────────────────
// LinkedIn é a plataforma principal; adicione outras abaixo na ordem desejada.

PlatformRegistry.register(window.LinkedInBotLinkedInPlatform);

// Exemplo de como adicionar suporte a Indeed no futuro:
// PlatformRegistry.register(window.LinkedInBotIndeedPlatform);

// Exemplo de como adicionar suporte a Glassdoor no futuro:
// PlatformRegistry.register(window.LinkedInBotGlassdoorPlatform);

window.LinkedInBotPlatformRegistry = PlatformRegistry;
