/**
 * Service Worker (background) da extensão LinkedIn Easy Apply Bot
 */

// Estado global do bot por aba
const tabState = new Map();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender.tab?.id;

  switch (msg.action) {
    case 'CONTENT_READY':
      if (tabId) {
        tabState.set(tabId, { ready: true, isRunning: false, stats: {} });
      }
      sendResponse({ ok: true });
      break;

    case 'STATS_UPDATE':
      if (tabId) {
        tabState.set(tabId, {
          ready: true,
          isRunning: msg.isRunning,
          stats: msg.stats
        });
        // Atualiza badge da extensão
        updateBadge(tabId, msg.isRunning, msg.stats);
      }
      break;
  }

  return true;
});

function updateBadge(tabId, isRunning, stats) {
  if (isRunning) {
    chrome.action.setBadgeText({ text: String(stats.applied || 0), tabId });
    chrome.action.setBadgeBackgroundColor({ color: '#0077b5', tabId });
  } else {
    chrome.action.setBadgeText({ text: stats.applied > 0 ? '✓' : '', tabId });
    chrome.action.setBadgeBackgroundColor({ color: '#00875a', tabId });
  }
}
