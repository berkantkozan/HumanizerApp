const API_BASE = 'http://localhost:3000';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'kalem-humanize-selection',
    title: 'Humanize with Kalem Studio',
    contexts: ['selection'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'kalem-humanize-selection' || !info.selectionText || !tab?.id) return;
  try {
    const res = await fetch(`${API_BASE}/api/humanize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: info.selectionText,
        language: 'auto',
        register: 'academic',
        depth: 'balanced',
        preserveCitations: true,
      }),
    });
    const data = await res.json();
    if (data.humanizedText) {
      chrome.tabs.sendMessage(tab.id, {
        type: 'KALEM_SHOW_RESULT',
        humanizedText: data.humanizedText,
        aiSignal: data.outputMetrics?.estimatedAiSignalPct ?? null,
      });
    }
  } catch {
    chrome.tabs.sendMessage(tab.id, {
      type: 'KALEM_SHOW_ERROR',
      message: 'Could not reach Kalem Studio server.',
    });
  }
});
