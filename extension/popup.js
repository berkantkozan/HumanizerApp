const API_BASE = 'http://localhost:3000';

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
    const res = await fetch(`${API_BASE}/api/humanize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: source,
        language: 'auto',
        register,
        depth: 'balanced',
        preserveCitations: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    outputEl.value = data.humanizedText;
    metaEl.textContent = `AI Signal: ${data.sourceMetrics.estimatedAiSignalPct}% -> ${data.outputMetrics.estimatedAiSignalPct}%`;
  } catch (err) {
    metaEl.textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Humanize';
  }
});
