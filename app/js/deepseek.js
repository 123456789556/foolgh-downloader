/* DeepSeek 接入：文本 + 识图（deepseek-flash）。OpenAI 兼容 Chat Completions。
   Key 只从本机配置读，不硬编码。 */
(function (global) {
  const ENDPOINT = 'https://api.deepseek.com/chat/completions';

  async function chat(messages, cfg) {
    if (!cfg.apiKey) return { err: '还没填 DeepSeek Key，先去设置填' };
    const body = {
      model: cfg.model || 'deepseek-flash',
      messages,
      temperature: 0.2
    };

    let resp;
    try {
      resp = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + cfg.apiKey
        },
        body: JSON.stringify(body)
      });
    } catch (e) {
      return { err: '连不上模型接口：' + (e && e.message ? e.message : e) };
    }

    if (!resp.ok) {
      let msg = '模型返回 ' + resp.status;
      try {
        const err = await resp.json();
        if (err && err.error && err.error.message) msg = err.error.message;
      } catch (e) { /* 保留状态码 */ }
      return { err: msg };
    }

    let data;
    try { data = await resp.json(); } catch (e) { return { err: '模型返回不是 JSON' }; }
    const text = data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : '';
    return { text: text || '' };
  }

  // 让模型把自然需求换成 GitHub 检索词；可选附截图一起理解。
  // 返回 { keywords, repos }；模型给不出结构化结果时，退回纯关键词。
  async function planSearch(text, imageDataUrl, cfg) {
    const content = [];
    if (imageDataUrl) {
      content.push({ type: 'image_url', image_url: { url: imageDataUrl } });
    }
    content.push({ type: 'text', text: text || '' });

    const messages = [
      {
        role: 'system',
        content: '你是 GitHub 仓库检索助手。把用户的需求提炼成 1-3 个适合在 GitHub 搜索框用的关键词或主题词；'
          + '如果用户直接点出了已知仓库，给出 owner/name。'
          + '只输出 JSON：{"keywords":"空格分隔的词","repos":["owner/name"]}，不要解释，不要围栏。'
      },
      { role: 'user', content }
    ];

    const r = await chat(messages, cfg);
    if (r.err) return r;

    let keywords = '';
    let repos = [];
    const raw = (r.text || '').trim();
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenced ? fenced[1].trim() : raw;
    try {
      const obj = JSON.parse(candidate);
      keywords = obj.keywords || '';
      repos = Array.isArray(obj.repos) ? obj.repos : [];
    } catch (e) {
      keywords = raw.replace(/\s+/g, ' ').trim();
    }
    return { keywords, repos };
  }

  global.FoolDeepSeek = { chat, planSearch };
})(window);
