/**
 * Popup do LinkedIn Easy Apply Bot
 *
 * Feature 1: buildConfig() inclui devLogs de behavior
 * Feature 2: buildConfig() inclui resumes do storage
 * Feature 3: injectContentScripts() inclui os arquivos de plataforma na ordem correta
 */

const UI = {
  mainBtn:      document.getElementById('main-btn'),
  btnIcon:      document.getElementById('btn-icon'),
  btnText:      document.getElementById('btn-text'),
  statusBanner: document.getElementById('status-banner'),
  statusText:   document.getElementById('status-text'),
  alertBox:     document.getElementById('alert-box'),
  statApplied:  document.getElementById('stat-applied'),
  statSkipped:  document.getElementById('stat-skipped'),
  statErrors:   document.getElementById('stat-errors'),
  keywordInput: document.getElementById('keyword-filter'),
  delaySlider:  document.getElementById('delay-slider'),
  delayValue:   document.getElementById('delay-value'),
  maxApps:      document.getElementById('max-apps'),
  maxAppsBadge: document.getElementById('max-apps-badge'),
  autoNextPage: document.getElementById('auto-next-page'),
  openSettings: document.getElementById('open-settings'),
};

let currentTabId = null;
let isRunning = false;

// ─── Injeção programática de scripts ─────────────────────────────
// Necessário quando a aba já estava aberta antes da extensão ser instalada/recarregada

async function injectContentScripts(tabId) {
  // Injeta CSS do overlay
  await chrome.scripting.insertCSS({
    target: { tabId },
    files: ['content/overlay.css'],
  });

  // Feature 3: inclui os arquivos de plataforma na ordem de dependência correta
  // utils → form-handler → question-prompt → apply-handler → base-platform → linkedin-platform → registry → content
  const scripts = [
    'content/utils.js',
    'content/form-handler.js',
    'content/question-prompt.js',
    'content/apply-handler.js',
    'content/platforms/base-platform.js',
    'content/platforms/linkedin-platform.js',
    'content/platforms/platform-registry.js',
    'content/content.js',
  ];

  for (const file of scripts) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [file],
    });
  }
}

// Tenta enviar mensagem; se falhar (content script ausente), injeta e retenta
function sendMessageWithRetry(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) {
        // Content script não está injetado — injeta agora
        injectContentScripts(tabId)
          .then(() => {
            // Aguarda o script inicializar antes de reenviar
            setTimeout(() => {
              chrome.tabs.sendMessage(tabId, message, (resp2) => {
                if (chrome.runtime.lastError) {
                  reject(new Error(chrome.runtime.lastError.message));
                } else {
                  resolve(resp2);
                }
              });
            }, 800);
          })
          .catch(reject);
      } else {
        resolve(response);
      }
    });
  });
}

// ─── Inicialização ────────────────────────────────────────────────

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabId = tab?.id;

  const isLinkedInJobs = tab?.url?.includes('linkedin.com/jobs');

  if (!isLinkedInJobs) {
    setStatus('Acesse linkedin.com/jobs para usar', 'error');
    showAlert('⚠️ Esta extensão funciona apenas na página de vagas do LinkedIn.');
    UI.mainBtn.disabled = true;
    return;
  }

  await loadConfig();

  // Verifica status atual — injeta scripts automaticamente se necessário
  setStatus('Conectando...', 'idle');

  try {
    const response = await sendMessageWithRetry(currentTabId, { action: 'GET_STATUS' });

    if (response?.isRunning) {
      isRunning = true;
      setButtonState('stop');
      setStatus('Bot em execução...', 'running');
      updateStats(response.stats);
    } else {
      setButtonState('start');
      setStatus('Pronto para iniciar', 'idle');
      if (response?.stats) updateStats(response.stats);
    }
  } catch (err) {
    // Falhou mesmo após tentativa de injeção
    setStatus('Pronto para iniciar', 'idle');
    setButtonState('start');
    console.warn('[LinkedIn Bot] Aviso na inicialização:', err.message);
  }

  // Eventos
  UI.mainBtn.addEventListener('click', handleMainButton);
  UI.delaySlider.addEventListener('input', () => {
    UI.delayValue.textContent = UI.delaySlider.value;
    saveConfig();
  });
  UI.maxApps.addEventListener('input', () => {
    updateMaxAppsBadge();
    saveConfig();
  });
  UI.keywordInput.addEventListener('change', saveConfig);
  UI.autoNextPage.addEventListener('change', saveConfig);
  UI.openSettings.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
}

// ─── Ações ────────────────────────────────────────────────────────

async function handleMainButton() {
  if (isRunning) {
    // Para o bot
    chrome.tabs.sendMessage(currentTabId, { action: 'STOP_BOT' }, () => {
      isRunning = false;
      setButtonState('start');
      setStatus('Parado pelo usuário', 'idle');
    });
    return;
  }

  // Inicia o bot
  UI.mainBtn.disabled = true;
  setStatus('Iniciando...', 'running');
  hideAlert();

  const config = await buildConfig();

  try {
    await sendMessageWithRetry(currentTabId, { action: 'START_BOT', config });
    isRunning = true;
    setButtonState('stop');
    setStatus('Bot em execução...', 'running');
  } catch (err) {
    UI.mainBtn.disabled = false;
    setButtonState('start');
    setStatus('Erro ao iniciar', 'error');
    showAlert(`❌ Não foi possível iniciar: ${err.message}. Tente recarregar a página do LinkedIn (F5) e tentar novamente.`);
  }
}

// ─── Configuração ─────────────────────────────────────────────────

async function buildConfig() {
  const stored = await chrome.storage.local.get(['customAnswers', 'userProfile', 'behavior', 'resumes']);
  const profile = stored.userProfile || {};
  const customAnswers = stored.customAnswers || {};
  const behavior = stored.behavior || {};

  const keywords = UI.keywordInput.value
    .split(',')
    .map(k => k.trim())
    .filter(Boolean);

  // 0 = ilimitado
  const maxApplications = parseInt(UI.maxApps.value) || 0;

  return {
    expectedSalary:   profile.expectedSalary || '',
    yearsExperience:  profile.yearsExperience || '',
    phone:            profile.phone || '',
    city:             profile.city || '',
    linkedinUrl:      profile.linkedinUrl || '',
    portfolio:        profile.portfolio || '',
    availability:     profile.availability || 'Imediata',
    cpfCnpj:          profile.cpfCnpj || '',
    customAnswers,
    keywordFilter:    keywords,
    delayBetweenJobs: parseInt(UI.delaySlider.value) * 1000,
    maxApplications,
    autoNextPage:     UI.autoNextPage.checked,
    // Feature 1: logs de desenvolvedor (ativados nas opções)
    devLogs:          behavior.devLogs === true,
    // Feature 2: currículos para seleção automática por título de vaga
    resumes:          stored.resumes || [],
  };
}

async function loadConfig() {
  const stored = await chrome.storage.local.get(['popupConfig']);
  const config = stored.popupConfig || {};

  if (config.keywords) UI.keywordInput.value = config.keywords;
  if (config.delay) {
    UI.delaySlider.value = config.delay;
    UI.delayValue.textContent = config.delay;
  }
  if (config.maxApplications !== undefined) {
    UI.maxApps.value = config.maxApplications > 0 ? config.maxApplications : '';
  }
  if (config.autoNextPage !== undefined) UI.autoNextPage.checked = config.autoNextPage;

  // Atualiza o badge após carregar
  updateMaxAppsBadge();
}

async function saveConfig() {
  await chrome.storage.local.set({
    popupConfig: {
      keywords:        UI.keywordInput.value,
      delay:           UI.delaySlider.value,
      maxApplications: parseInt(UI.maxApps.value) || 0,
      autoNextPage:    UI.autoNextPage.checked,
    }
  });
}

/**
 * Atualiza o badge do limite de candidaturas conforme o valor do input
 */
function updateMaxAppsBadge() {
  const val = parseInt(UI.maxApps.value) || 0;
  if (val > 0) {
    UI.maxAppsBadge.textContent = `máx ${val}`;
    UI.maxAppsBadge.className = 'limit-badge limit-set';
  } else {
    UI.maxAppsBadge.textContent = '∞ Ilimitado';
    UI.maxAppsBadge.className = 'limit-badge limit-infinite';
  }
}

// ─── UI Helpers ───────────────────────────────────────────────────

function setButtonState(state) {
  UI.mainBtn.className = 'btn-main';
  if (state === 'start') {
    UI.mainBtn.classList.add('btn-start');
    UI.btnIcon.textContent = '▶';
    UI.btnText.textContent = 'Iniciar Bot';
  } else if (state === 'stop') {
    UI.mainBtn.classList.add('btn-stop');
    UI.btnIcon.textContent = '■';
    UI.btnText.textContent = 'Parar Bot';
  }
  UI.mainBtn.disabled = false;
}

function setStatus(message, state = 'idle') {
  UI.statusBanner.dataset.state = state;
  UI.statusText.textContent = message;
}

function updateStats(stats = {}) {
  UI.statApplied.textContent = stats.applied || 0;
  UI.statSkipped.textContent = stats.skipped || 0;
  UI.statErrors.textContent  = stats.errors  || 0;
}

function showAlert(msg) {
  UI.alertBox.textContent = msg;
  UI.alertBox.style.display = 'block';
}

function hideAlert() {
  UI.alertBox.style.display = 'none';
}

// ─── Listener de mensagens do content script ──────────────────────

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'STATS_UPDATE') {
    updateStats(msg.stats);
    if (!msg.isRunning && isRunning) {
      isRunning = false;
      setButtonState('start');
      setStatus(`Concluído! ✅ ${msg.stats.applied} candidatura(s)`, 'done');
    }
  }
});

// ─── Start ────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', init);
