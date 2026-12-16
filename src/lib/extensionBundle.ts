import JSZip from 'jszip';

export interface ExtensionFileEntry {
  path: string;
  content: string;
  descriptionTr: string;
  descriptionEn: string;
}

export function getExtensionFiles(apiOrigin: string): ExtensionFileEntry[] {
  const cleanOrigin = apiOrigin.replace(/\/$/, '');

  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'Kalem Studio — Turkish & Multilingual AI Humanizer',
      version: '1.0.0',
      description:
        'Humanize selected text directly inside any webpage, Google Docs, or Overleaf using Kalem Studio.',
      permissions: ['contextMenus', 'activeTab', 'storage'],
      host_permissions: [`${cleanOrigin}/*`],
      background: {
        service_worker: 'background.js',
      },
      action: {
        default_popup: 'popup.html',
        default_title: 'Kalem Studio Humanizer',
      },
      content_scripts: [
        {
          matches: ['<all_urls>'],
          js: ['content.js'],
        },
      ],
    },
    null,
    2
  );

  const backgroundJs = `const API_BASE = '${cleanOrigin}';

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
    const res = await fetch(\`\${API_BASE}/api/humanize\`, {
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
  } catch (err) {
    chrome.tabs.sendMessage(tab.id, {
      type: 'KALEM_SHOW_ERROR',
      message: 'Could not connect to Kalem Studio API.',
    });
  }
});
`;

  const contentJs = `chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'KALEM_SHOW_RESULT') {
    const existing = document.getElementById('kalem-studio-overlay');
    if (existing) existing.remove();

    const panel = document.createElement('div');
    panel.id = 'kalem-studio-overlay';
    panel.style.cssText = [
      'position:fixed',
      'bottom:20px',
      'right:20px',
      'z-index:2147483647',
      'max-width:440px',
      'background:#151518',
      'color:#F4F4F0',
      'border:1px solid #27272A',
      'border-radius:12px',
      'padding:16px',
      'font-family:system-ui,-apple-system,sans-serif',
      'font-size:14px',
      'line-height:1.55',
      'box-shadow:0 18px 40px rgba(0,0,0,0.35)',
    ].join(';');

    const header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:600;font-size:13px;';
    header.textContent = msg.aiSignal !== null
      ? \`Kalem Studio · AI Signal: \${msg.aiSignal}%\`
      : 'Kalem Studio';

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close';
    closeBtn.style.cssText = 'background:transparent;border:1px solid #3F3F46;color:#D4D4D8;border-radius:6px;padding:2px 8px;cursor:pointer;font-size:12px;';
    closeBtn.onclick = () => panel.remove();
    header.appendChild(closeBtn);

    const body = document.createElement('textarea');
    body.value = msg.humanizedText;
    body.rows = 6;
    body.style.cssText = 'width:100%;background:#0D0D0F;color:#F4F4F0;border:1px solid #27272A;border-radius:8px;padding:10px;font-size:13px;resize:vertical;box-sizing:border-box;';

    const copyBtn = document.createElement('button');
    copyBtn.textContent = 'Copy Humanized Text';
    copyBtn.style.cssText = 'margin-top:10px;width:100%;background:#2563EB;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-weight:500;cursor:pointer;font-size:13px;';
    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(body.value);
      copyBtn.textContent = 'Copied!';
    };

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(copyBtn);
    document.body.appendChild(panel);
  }
});
`;

  const popupHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Kalem Studio</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; width: 360px; margin: 0; padding: 14px; background: #F8F8F6; color: #18181B; }
      h1 { font-size: 16px; margin: 0 0 10px; font-weight: 700; }
      textarea { width: 100%; box-sizing: border-box; border: 1px solid #D4D4D0; border-radius: 8px; padding: 8px; font-size: 13px; resize: vertical; background: #fff; }
      .row { display: flex; gap: 8px; margin: 8px 0; }
      select, button { flex: 1; padding: 8px 10px; border-radius: 8px; font-size: 13px; }
      select { border: 1px solid #D4D4D0; background: #fff; }
      button { background: #1D4ED8; color: #fff; border: none; font-weight: 600; cursor: pointer; }
      button:disabled { opacity: 0.6; cursor: wait; }
      .meta { font-size: 12px; color: #52525B; margin-top: 6px; }
    </style>
  </head>
  <body>
    <h1>Kalem Studio</h1>
    <textarea id="source" rows="5" placeholder="Paste text to humanize..."></textarea>
    <div class="row">
      <select id="register">
        <option value="academic">Academic</option>
        <option value="editorial">Editorial</option>
        <option value="technical">Technical</option>
        <option value="conversational">Natural</option>
      </select>
      <button id="run">Humanize</button>
    </div>
    <textarea id="output" rows="5" placeholder="Humanized output..." readonly></textarea>
    <div class="meta" id="meta">MIT Open Source · ${cleanOrigin}</div>
    <script src="popup.js"></script>
  </body>
</html>
`;

  const popupJs = `const API_BASE = '${cleanOrigin}';

document.getElementById('run').addEventListener('click', async () => {
  const source = document.getElementById('source').value.trim();
  const register = document.getElementById('register').value;
  const outputEl = document.getElementById('output');
  const metaEl = document.getElementById('meta');
  const btn = document.getElementById('run');

  if (!source) return;
  btn.disabled = true;
  btn.textContent = 'Rewriting...';

  try {
    const res = await fetch(\`\${API_BASE}/api/humanize\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: source, language: 'auto', register, depth: 'balanced', preserveCitations: true }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    outputEl.value = data.humanizedText;
    metaEl.textContent = \`AI Signal: \${data.sourceMetrics.estimatedAiSignalPct}% -> \${data.outputMetrics.estimatedAiSignalPct}%\`;
  } catch (err) {
    metaEl.textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Humanize';
  }
});
`;

  return [
    {
      path: 'manifest.json',
      content: manifestJson,
      descriptionTr: 'Manifest V3 eklenti tanımı ve izinler',
      descriptionEn: 'Manifest V3 extension configuration and permissions',
    },
    {
      path: 'background.js',
      content: backgroundJs,
      descriptionTr: 'Sağ tık menüsü ve API iletişimi',
      descriptionEn: 'Context menu handler and API bridge',
    },
    {
      path: 'content.js',
      content: contentJs,
      descriptionTr: 'Sayfa içi yüzer sonuç penceresi',
      descriptionEn: 'In-page floating result overlay',
    },
    {
      path: 'popup.html',
      content: popupHtml,
      descriptionTr: 'Tarayıcı araç çubuğu arayüzü',
      descriptionEn: 'Toolbar popup interface',
    },
    {
      path: 'popup.js',
      content: popupJs,
      descriptionTr: 'Açılır pencere istemci mantığı',
      descriptionEn: 'Popup client script',
    },
  ];
}

export async function downloadExtensionZip(apiOrigin: string): Promise<void> {
  const zip = new JSZip();
  const files = getExtensionFiles(apiOrigin);
  for (const file of files) {
    zip.file(file.path, file.content);
  }
  zip.file(
    'LICENSE',
    'MIT License - Copyright (c) 2026 Kalem Studio Contributors'
  );
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kalem-studio-extension-mv3.zip';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
