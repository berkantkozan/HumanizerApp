chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'KALEM_SHOW_RESULT') {
    const existing = document.getElementById('kalem-studio-overlay');
    if (existing) existing.remove();

    const panel = document.createElement('div');
    panel.id = 'kalem-studio-overlay';
    panel.style.cssText =
      'position:fixed;bottom:20px;right:20px;z-index:2147483647;max-width:440px;background:#151518;color:#F4F4F0;border:1px solid #27272A;border-radius:12px;padding:16px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.55;box-shadow:0 18px 40px rgba(0,0,0,0.35);';

    const header = document.createElement('div');
    header.style.cssText =
      'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:600;font-size:13px;';
    header.textContent =
      msg.aiSignal !== null ? `Kalem Studio · AI Signal: ${msg.aiSignal}%` : 'Kalem Studio';

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close';
    closeBtn.style.cssText =
      'background:transparent;border:1px solid #3F3F46;color:#D4D4D8;border-radius:6px;padding:2px 8px;cursor:pointer;font-size:12px;';
    closeBtn.onclick = () => panel.remove();
    header.appendChild(closeBtn);

    const body = document.createElement('textarea');
    body.value = msg.humanizedText;
    body.rows = 6;
    body.style.cssText =
      'width:100%;background:#0D0D0F;color:#F4F4F0;border:1px solid #27272A;border-radius:8px;padding:10px;font-size:13px;resize:vertical;box-sizing:border-box;';

    const copyBtn = document.createElement('button');
    copyBtn.textContent = 'Copy Humanized Text';
    copyBtn.style.cssText =
      'margin-top:10px;width:100%;background:#2563EB;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-weight:500;cursor:pointer;font-size:13px;';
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
