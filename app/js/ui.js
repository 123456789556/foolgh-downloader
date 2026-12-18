/* 界面装配：屏切换、日志、卡片渲染、设置弹层、配图、返回键层级。 */
(function (global) {
  const $ = (id) => document.getElementById(id);

  let currentScreen = 'home';
  let thumbDataUrl = '';

  const screens = () => Array.from(document.querySelectorAll('.screen'));

  function switchScreen(name) {
    currentScreen = name;
    screens().forEach((s) => s.classList.toggle('active', s.dataset.screen === name));
    document.querySelectorAll('.tab').forEach((t) =>
      t.classList.toggle('active', t.dataset.tab === name));
  }

  function log(msg, level) {
    const box = $('logBox');
    if (!box) return;
    const line = document.createElement('div');
    line.className = 'line' + (level === 'err' ? ' err' : '');
    const t = new Date();
    const stamp = String(t.getHours()).padStart(2, '0') + ':'
      + String(t.getMinutes()).padStart(2, '0') + ':'
      + String(t.getSeconds()).padStart(2, '0');
    line.innerHTML = '<span class="t mono">' + stamp + '</span><span></span>';
    line.lastChild.textContent = msg;
    box.appendChild(line);
    box.scrollTop = box.scrollHeight;
  }

  // ---------- 找工具结果 ----------
  function renderFinder(repos) {
    const wrap = $('finderResults');
    const empty = $('finderEmpty');
    wrap.innerHTML = '';
    if (!repos || !repos.length) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    repos.forEach((r) => {
      const card = document.createElement('div');
      card.className = 'repo-card';
      const meta = document.createElement('div');
      meta.className = 'repo-meta';
      meta.innerHTML = '<span class="num">★ ' + r.stars + '</span>'
        + '<span>' + r.language + '</span><span>更新 ' + r.updated + '</span>';
      const name = document.createElement('div');
      name.className = 'repo-name';
      name.textContent = r.name;
      const desc = document.createElement('div');
      desc.className = 'repo-desc';
      desc.textContent = r.desc;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-primary';
      btn.textContent = '获取';
      btn.addEventListener('click', () => global.onPickRepo && global.onPickRepo(r));
      card.appendChild(name);
      card.appendChild(meta);
      card.appendChild(desc);
      card.appendChild(btn);
      wrap.appendChild(card);
    });
  }

  // ---------- 下载列表 ----------
  function renderTasks() {
    const wrap = $('taskList');
    wrap.innerHTML = '';
    const tasks = FoolDownload.list();
    if (!tasks.length) {
      const empty = document.createElement('div');
      empty.className = 'card empty';
      empty.textContent = '还没有下载任务。';
      wrap.appendChild(empty);
      return;
    }
    tasks.forEach((t) => {
      const card = document.createElement('div');
      card.className = 'task-card';

      const name = document.createElement('div');
      name.className = 'file-name';
      name.textContent = t.name;

      const meta = document.createElement('div');
      meta.className = 'task-meta';
      const pct = t.total > 0 ? Math.round(t.done / t.total * 100) : (t.status === 'done' ? 100 : 0);
      meta.innerHTML = '<span class="num">' + FoolDownload.fmtSize(t.done) + ' / '
        + FoolDownload.fmtSize(t.total) + '</span><span class="num">' + pct + '%</span>';

      const bar = document.createElement('div');
      bar.className = 'progress';
      bar.innerHTML = '<i style="width:' + pct + '%"></i>';

      const actions = document.createElement('div');
      actions.className = 'task-actions';

      const isApk = /\.apk$/i.test(t.name);
      if (t.status === 'done' && isApk) {
        const bInstall = document.createElement('button');
        bInstall.type = 'button';
        bInstall.className = 'btn-primary';
        bInstall.textContent = '安装';
        bInstall.addEventListener('click', () => {
          if (!FoolDownload.install(t.id)) log('还没拿到安装包本地路径，稍候重试', 'err');
        });
        actions.appendChild(bInstall);
      }
      if (t.status === 'done') {
        const bOpen = document.createElement('button');
        bOpen.type = 'button';
        bOpen.className = 'btn-outline';
        bOpen.textContent = '文件夹';
        bOpen.addEventListener('click', () => log('打开文件目录：第一批待壳补路径'));
        actions.appendChild(bOpen);
      }
      const bRemove = document.createElement('button');
      bRemove.type = 'button';
      bRemove.className = 'btn-outline';
      bRemove.textContent = '移除';
      bRemove.addEventListener('click', () => {
        FoolDownload.remove(t.id);
        log('已移除记录：' + t.name);
      });
      actions.appendChild(bRemove);

      if (t.status === 'failed') {
        const reason = document.createElement('div');
        reason.className = 'repo-desc err';
        reason.textContent = '失败：' + (t.reason || '未知');
        card.appendChild(reason);
      }

      card.appendChild(name);
      card.appendChild(meta);
      card.appendChild(bar);
      card.appendChild(actions);
      wrap.appendChild(card);
    });
  }

  // ---------- 配图 ----------
  function bindPickImage(onChange) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/gif,image/webp';
    input.hidden = true;
    document.body.appendChild(input);

    $('btnPickImage').addEventListener('click', () => input.click());
    $('btnClearImage').addEventListener('click', () => {
      thumbDataUrl = '';
      $('thumbWrap').classList.add('hidden');
      onChange && onChange('');
    });
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        thumbDataUrl = reader.result;
        $('thumbImg').src = thumbDataUrl;
        $('thumbWrap').classList.remove('hidden');
        onChange && onChange(thumbDataUrl);
      };
      reader.readAsDataURL(f);
    });
  }

  function clearThumb() {
    thumbDataUrl = '';
    $('thumbWrap').classList.add('hidden');
  }

  // ---------- 设置弹层 ----------
  function fillSettings(cfg) {
    $('apiKey').value = cfg.apiKey || '';
    $('modelName').value = cfg.model || 'deepseek-flash';
    $('mirrors').value = (cfg.mirrors || []).join('\n');
  }

  function openSettings() { $('settingsMask').classList.remove('hidden'); }
  function closeSettings() { $('settingsMask').classList.add('hidden'); }

  // ---------- 返回键层级 ----------
  function foolBack() {
    if (!$('settingsMask').classList.contains('hidden')) { closeSettings(); return true; }
    if (currentScreen !== 'home') { switchScreen('home'); return true; }
    return false; // 主页：退出应用
  }
  global.foolBack = foolBack;

  global.FoolUI = {
    switchScreen, log, renderFinder, renderTasks, bindPickImage,
    clearThumb, fillSettings, openSettings, closeSettings,
    getThumb: () => thumbDataUrl
  };
})(window);
