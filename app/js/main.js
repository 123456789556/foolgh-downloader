/* 入口装配：把配置、检索、下载、界面串起来。 */
(function (global) {
  const $ = (id) => document.getElementById(id);

  function init() {
    FoolDownload.load();
    FoolDownload.setOnChange(FoolUI.renderTasks);
    FoolUI.renderTasks();
    FoolUI.fillSettings(FoolStorage.getConfig());

    FoolUI.log('已启动，环境：' + FoolBridge.platform());

    bindTabs();
    bindHome();
    bindFinder();
    bindSettings();
    FoolUI.bindPickImage();
  }

  function bindTabs() {
    document.querySelectorAll('.tab').forEach((t) => {
      t.addEventListener('click', () => FoolUI.switchScreen(t.dataset.tab));
    });
  }

  function bindHome() {
    $('btnStart').addEventListener('click', startDownload);
    $('btnToFinder').addEventListener('click', () => FoolUI.switchScreen('finder'));
    $('btnToList').addEventListener('click', () => FoolUI.switchScreen('list'));
    $('btnOpenFolder').addEventListener('click', () =>
      FoolUI.log('打开文件目录：第一批待壳补路径'));
    $('btnPickDir').addEventListener('click', () =>
      FoolUI.log('保存位置选择：第一批默认下载目录，待壳补文件夹选择'));
  }

  function startDownload() {
    const raw = $('repoUrl').value.trim();
    if (!raw) { FoolUI.log('先粘贴一条 GitHub 链接', 'err'); return; }
    const cfg = FoolStorage.getConfig();
    const kind = FoolGitHub.linkKind(raw);
    const candidates = FoolGitHub.candidates(raw, cfg.mirrors);
    const name = FoolGitHub.guessFileName(raw);
    FoolUI.log('开始下载：' + name + '（' + kind + '）');
    FoolDownload.enqueue(candidates, name, kind)
      .then((task) => {
        if (task.status === 'failed') FoolUI.log('下载失败：' + task.reason, 'err');
      });
    FoolUI.switchScreen('list');
  }

  function bindFinder() {
    $('btnSearch').addEventListener('click', search);
    global.onPickRepo = pickRepo;
  }

  async function search() {
    const text = $('needText').value.trim();
    const image = FoolUI.getThumb();
    if (!text && !image) { FoolUI.log('先描述要找的工具', 'err'); return; }

    const cfg = FoolStorage.getConfig();
    FoolUI.log('模型正在理解需求…');
    const plan = await FoolDeepSeek.planSearch(text, image, cfg);
    if (plan.err) { FoolUI.log(plan.err, 'err'); return; }

    let repos = [];
    if (plan.repos && plan.repos.length) {
      repos = plan.repos.map((n) => ({
        name: n, stars: '—', desc: '模型直接给出的仓库',
        language: '—', updated: '—',
        htmlUrl: 'https://github.com/' + n, cloneUrl: ''
      }));
    }

    const q = plan.keywords || text;
    FoolUI.log('检索 GitHub：' + q);
    const res = await FoolGitHub.searchRepositories(q);
    if (res.err) {
      FoolUI.log(res.err, 'err');
      FoolUI.renderFinder(repos);
      return;
    }
    FoolUI.renderFinder(repos.concat(res.repos));
  }

  function pickRepo(repo) {
    // 第一批取源码包（main 分支 archive zip）；安装包要去该仓库 Releases 页。
    const archive = 'https://github.com/' + repo.name + '/archive/refs/heads/main.zip';
    const cfg = FoolStorage.getConfig();
    const candidates = FoolGitHub.candidates(archive, cfg.mirrors);
    const name = repo.name.split('/').pop() + '.zip';
    FoolUI.log('获取源码包：' + repo.name);
    FoolDownload.enqueue(candidates, name, 'archive');
    FoolUI.switchScreen('list');
  }

  function bindSettings() {
    $('btnSettings').addEventListener('click', FoolUI.openSettings);
    $('btnCloseSettings').addEventListener('click', FoolUI.closeSettings);
    $('btnSaveSettings').addEventListener('click', () => {
      const mirrors = $('mirrors').value.split('\n').map((s) => s.trim()).filter(Boolean);
      FoolStorage.setConfig({
        apiKey: $('apiKey').value.trim(),
        model: $('modelName').value.trim() || 'deepseek-flash',
        mirrors
      });
      FoolUI.log('设置已保存（Key 只存本机）');
      FoolUI.closeSettings();
    });
    $('btnClearKey').addEventListener('click', () => {
      FoolStorage.setConfig({ apiKey: '' });
      $('apiKey').value = '';
      FoolUI.log('Key 已清空');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
