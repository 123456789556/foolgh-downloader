/* 壳桥适配：安卓壳调原生 __FoolBridge；浏览器调试时走降级实现。
   统一异步接口，上层不直接碰原生字符串。 */
(function (global) {
  const native = global.__FoolBridge || null;
  const hasShell = !!native;

  function parseDownload(ret) {
    if (typeof ret !== 'string') return { err: '桥返回空' };
    if (ret.startsWith('ok:')) return { ok: true, id: ret.slice(3) };
    return { err: ret.replace(/^err:/, '') };
  }

  const bridge = {
    hasShell,
    platform() { return hasShell ? native.platform() : 'browser'; },

    download(url, name, mime) {
      return new Promise((resolve) => {
        if (!hasShell) {
          // 浏览器降级：直接触发下载，拿不到真实进度。
          const a = document.createElement('a');
          a.href = url;
          a.download = name || 'download';
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
          resolve({ ok: true, id: 'web-' + Date.now() });
          return;
        }
        try {
          resolve(parseDownload(native.download(url, name || '', mime || '')));
        } catch (e) {
          resolve({ err: e && e.message ? e.message : '下载桥异常' });
        }
      });
    },

    queryDownload(id) {
      return new Promise((resolve) => {
        if (!hasShell) {
          resolve({ status: 2, total: 0, done: 0, reason: '' });
          return;
        }
        try {
          const raw = native.queryDownload(String(id));
          resolve(JSON.parse(raw || '{"status":-1}'));
        } catch (e) {
          resolve({ status: -1, reason: e && e.message ? e.message : '查询失败' });
        }
      });
    },

    installApk(path) {
      if (hasShell) {
        try { native.installApk(path); } catch (e) { /* 上层记日志 */ }
      }
    },

    exit() {
      if (hasShell) { try { native.exit(); } catch (e) {} }
    }
  };

  global.FoolBridge = bridge;
})(window);
