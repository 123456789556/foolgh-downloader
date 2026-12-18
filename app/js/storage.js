/* 本机配置与任务记录：localStorage 持久化。壳内 origin 稳定（appassets），重启不丢。 */
(function (global) {
  const CONFIG_KEY = 'foolgh.config';
  const TASKS_KEY = 'foolgh.tasks';

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  const DEFAULTS = {
    apiKey: '',
    model: 'deepseek-flash',
    mirrors: []
  };

  const storage = {
    getConfig() {
      const cfg = Object.assign({}, DEFAULTS, read(CONFIG_KEY, {}));
      if (!Array.isArray(cfg.mirrors)) cfg.mirrors = [];
      return cfg;
    },
    setConfig(patch) {
      const cfg = Object.assign({}, this.getConfig(), patch || {});
      write(CONFIG_KEY, cfg);
      return cfg;
    },
    getTasks() {
      const t = read(TASKS_KEY, []);
      return Array.isArray(t) ? t : [];
    },
    setTasks(tasks) {
      write(TASKS_KEY, tasks || []);
    }
  };

  global.FoolStorage = storage;
})(window);
