/* 下载任务状态机：排队 → 下载中 → 完成 / 失败。轮询原生桥进度，记录持久化到本机。 */
(function (global) {
  const POLL_MS = 1500;
  const tasks = [];
  const timers = {};
  let onChange = null;

  function fmtSize(n) {
    if (!n || n <= 0) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  function persist() {
    FoolStorage.setTasks(tasks.map((t) => ({
      id: t.id, name: t.name, url: t.url, urls: t.urls, urlIdx: t.urlIdx,
      kind: t.kind, mime: t.mime,
      status: t.status, total: t.total, done: t.done, reason: t.reason,
      createdAt: t.createdAt, localPath: t.localPath
    })));
  }

  function load() {
    tasks.length = 0;
    FoolStorage.getTasks().forEach((t) => {
      if (!Array.isArray(t.urls) || !t.urls.length) t.urls = [t.url];
      t.urlIdx = t.urlIdx || 0;
      tasks.push(t);
    });
  }

  function find(id) { return tasks.find((t) => t.id === id); }

  function poll(id) {
    const t = find(id);
    if (!t) return;
    FoolBridge.queryDownload(id).then((q) => {
      if (!find(id)) return;
      t.total = q.total || 0;
      t.done = q.done || 0;
      t.localPath = q.localPath || t.localPath || '';
      // DownloadManager 状态：2 成功 / 1 运行中 / 4 失败 / 16 暂停 / 0 等待
      if (q.status === 2) {
        t.status = 'done';
        t.reason = '';
        clearTimeout(timers[id]);
      } else if (q.status === 4) {
        t.status = 'failed';
        t.reason = q.reason || '下载失败';
        clearTimeout(timers[id]);
      } else if (q.status === -1) {
        t.status = 'failed';
        t.reason = q.reason || '查询不到任务';
        clearTimeout(timers[id]);
      } else {
        t.status = 'downloading';
        timers[id] = setTimeout(() => poll(id), POLL_MS);
      }
      persist();
      if (onChange) onChange();
    });
  }

  async function enqueue(candidates, name, kind, mime) {
    const list = Array.isArray(candidates) ? candidates.slice() : [candidates];
    const id = String(Date.now()) + '-' + Math.floor(Math.random() * 1000);
    const task = {
      id, name: name || FoolGitHub.guessFileName(list[0]), urls: list, url: list[0],
      kind: kind || 'unknown', mime: mime || '', status: 'queued', total: 0, done: 0,
      reason: '', createdAt: Date.now(), localPath: '', urlIdx: 0
    };
    tasks.push(task);
    persist();
    if (onChange) onChange();

    await startTask(task);
    return task;
  }

  async function startTask(task) {
    const r = await FoolBridge.download(task.url, task.name, task.mime);
    if (r.err) {
      // 当前候选失败：还有下一条就切镜像重试，否则记失败。
      if (task.urlIdx + 1 < task.urls.length) {
        task.urlIdx += 1;
        task.url = task.urls[task.urlIdx];
        persist();
        if (onChange) onChange();
        await startTask(task);
        return;
      }
      task.status = 'failed';
      task.reason = r.err;
      persist();
      if (onChange) onChange();
      return;
    }
    task.id = r.id;
    poll(task.id);
  }

  function remove(id) {
    clearTimeout(timers[id]);
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx >= 0) tasks.splice(idx, 1);
    persist();
    if (onChange) onChange();
  }

  function install(id) {
    const t = find(id);
    if (!t || t.status !== 'done') return false;
    if (!t.localPath) return false;
    FoolBridge.installApk(t.localPath);
    return true;
  }

  function setOnChange(fn) { onChange = fn; }
  function list() { return tasks.slice(); }

  global.FoolDownload = { enqueue, remove, install, list, load, setOnChange, fmtSize };
})(window);
