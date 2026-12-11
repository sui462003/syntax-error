// Service Worker MV3 chỉ dùng cho tính năng tạo Profile từ file Guideline bằng Gemini API (BYOK).
// Tuyệt đối KHÔNG gửi bất kỳ dữ liệu annotation/LiDAR nào của CVAT ra ngoài.
async function pickAvailableFlashModel(apiKey) {
  const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
  const r = await fetch(listUrl);
  if (!r.ok) return null;
  const data = await r.json().catch(() => ({}));
  const models = (data.models || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''));
  const preferred = [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-3-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
  ];
  for (const p of preferred) {
    if (models.includes(p)) return p;
  }
  return models.find((m) => /flash/i.test(m) && !/embedding|tts|image|audio/i.test(m)) || models[0] || null;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'QC_GEMINI_GENERATE') return false;

  (async () => {
    const apiKey = String(msg.apiKey || '').trim();
    if (!apiKey) throw new Error('Chưa nhập Gemini API Key');
    let model = String(msg.model || 'gemini-3.5-flash-lite').trim().replace(/^models\//, '');

    const parts = [];
    if (msg.pdfBase64) {
      parts.push({
        inline_data: {
          mime_type: msg.pdfMime || 'application/pdf',
          data: msg.pdfBase64,
        },
      });
    }
    parts.push({ text: String(msg.prompt || '') });

    const makeBody = (useSchema) => ({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        ...(useSchema && msg.responseSchema ? { responseSchema: msg.responseSchema } : {}),
      },
    });

    const callModel = async (targetModel, useSchema) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeBody(useSchema)),
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, json };
    };

    let res = await callModel(model, true);
    // Nếu model cũ bị Google ngừng hỗ trợ (404), tự động dò model Flash khả dụng mới nhất của API key
    if (!res.ok && res.status === 404) {
      const fallbackModel = await pickAvailableFlashModel(apiKey);
      if (fallbackModel && fallbackModel !== model) {
        model = fallbackModel;
        res = await callModel(model, true);
      }
    }
    // Nếu model không chấp nhận responseSchema chặt, tự thử lại ở chế độ JSON chuẩn
    if (!res.ok && res.status === 400 && msg.responseSchema) {
      res = await callModel(model, false);
    }

    if (!res.ok) {
      const errMsg = res.json?.error?.message || `HTTP ${res.status}`;
      throw new Error(`Gemini API lỗi (${res.status}): ${errMsg}`);
    }

    const text = res.json?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();
    if (!text) throw new Error('Gemini API trả về nội dung rỗng');
    sendResponse({ ok: true, text, usedModel: model });
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });

  return true;
});
