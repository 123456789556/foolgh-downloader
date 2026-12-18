/* 把 app/ 下的多文件前端内联成单文件 index.html，打进安卓壳 assets。
   无第三方依赖；node tools/build_web.js。
   产物：android/app/src/main/assets/index.html（CI 产物，.gitignore 已挡）。 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const appDir = path.join(root, 'app');
const outDir = path.join(root, 'android', 'app', 'src', 'main', 'assets');
const version = process.env.FOOL_VERSION_NAME || '0.0.0-dev.1';

let html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');

// 内联样式表
html = html.replace(
  /<link rel="stylesheet" href="([^"]+)">/g,
  (_, href) => {
    const css = fs.readFileSync(path.join(appDir, href), 'utf8');
    return '<style>\n' + css + '\n</style>';
  }
);

// 内联脚本
html = html.replace(
  /<script src="([^"]+)"><\/script>/g,
  (_, src) => {
    const js = fs.readFileSync(path.join(appDir, src), 'utf8');
    return '<script>\n' + js + '\n</script>';
  }
);

// 版本号注入
html = html.replace(/<meta name="myonl-version"[^>]*>/, '');
html = html.replace('<title>', '<meta name="foolgh-version" content="' + version + '">\n<title>');

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
console.log('build_web: 单文件已生成，版本 ' + version + '，' + html.length + ' 字节');
