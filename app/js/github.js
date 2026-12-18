/* GitHub 检索与链接解析、镜像拼接。直连 GitHub 公开接口，无 token 时限流 10 次/分。 */
(function (global) {

  // 从任意链接里抠 owner/repo；抠不出返回 null。
  function parseRepo(raw) {
    if (!raw) return null;
    const m = raw.match(/github\.com[/:]([^/]+)\/([^/]+)/);
    if (!m) return null;
    let repo = m[2].replace(/\.git$/, '');
    return { owner: m[1], repo };
  }

  // 判断链接形态：release 资产 / archive 压缩包 / 仓库页 / 未知。
  function linkKind(raw) {
    if (/\/releases\/download\//.test(raw)) return 'release';
    if (/\/archive\//.test(raw) || /codeload\.github\.com/.test(raw)) return 'archive';
    if (/github\.com\/[^/]+\/[^/]+\/?$/.test(raw)) return 'repo';
    return 'unknown';
  }

  // 镜像前缀 + 原 URL；前缀结尾补斜杠。
  function withMirror(prefix, raw) {
    if (!prefix) return raw;
    const p = prefix.endsWith('/') ? prefix : prefix + '/';
    return p + raw.replace(/^https?:\/\//, '');
  }

  // 下载候选顺序：内置镜像依次在前，直连兜底。
  function candidates(raw, mirrors) {
    const list = [];
    (mirrors || []).forEach((m) => { if (m && m.trim()) list.push(withMirror(m.trim(), raw)); });
    list.push(raw); // 直连兜底
    return list;
  }

  function guessFileName(raw) {
    try {
      const u = new URL(raw);
      const seg = u.pathname.split('/').filter(Boolean);
      const last = seg[seg.length - 1];
      return decodeURIComponent(last || 'download');
    } catch (e) {
      return 'download';
    }
  }

  async function searchRepositories(q, opts) {
    opts = opts || {};
    const perPage = opts.perPage || 10;
    const url = 'https://api.github.com/search/repositories?q='
      + encodeURIComponent(q) + '&sort=stars&order=desc&per_page=' + perPage;

    const headers = { 'Accept': 'application/vnd.github+json' };
    if (opts.token) headers['Authorization'] = 'Bearer ' + opts.token;

    let resp;
    try {
      resp = await fetch(url, { headers });
    } catch (e) {
      return { err: '网络连不上 GitHub：' + (e && e.message ? e.message : e) };
    }

    if (resp.status === 403 || resp.status === 429) {
      return { err: 'GitHub 限流了（无 token 10 次/分），稍后再试' };
    }
    if (!resp.ok) {
      return { err: 'GitHub 返回 ' + resp.status };
    }

    let data;
    try { data = await resp.json(); } catch (e) { return { err: '返回内容不是 JSON' }; }

    const items = Array.isArray(data.items) ? data.items : [];
    const repos = items.map((it) => ({
      name: it.full_name,
      stars: it.stargazers_count || 0,
      desc: it.description || '（无简介）',
      language: it.language || '—',
      updated: it.updated_at ? it.updated_at.slice(0, 10) : '—',
      htmlUrl: it.html_url,
      cloneUrl: it.clone_url
    }));
    return { repos, total: data.total_count || repos.length };
  }

  global.FoolGitHub = {
    parseRepo, linkKind, withMirror, candidates, guessFileName, searchRepositories
  };
})(window);
