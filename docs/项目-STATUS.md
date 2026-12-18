# 傻瓜 GitHub 下载器 · STATUS

> 更新：2026-12-18　阶段：前端三屏 + 壳骨架已落地，集成编译与真机下载待验

## 已完成

| 块 | 落点 | 状态 |
| --- | --- | --- |
| 下载器主页 | `app/index.html` 屏 home + `main.js` 主页编排 | 界面通，下载走任务状态机 |
| AI 找工具 | 屏 finder；`deepseek.js` 提炼检索词；`github.js` 搜索 | 界面通，检索词→GitHub 链路通 |
| 下载列表 | 屏 list；`download.js` 轮询进度、记录持久化 | 界面通，状态机闭环 |
| 设置 | Key / 模型名 / 镜像源，存本机 localStorage | 界面通 |
| WebView 壳 | `MainActivity.java`：AssetLoader 稳定 origin、安全区、返回键层级、文件选择桥、下载桥、安装桥、SAF 保存桥 | 代码落地，未本机编译 |
| 前端构建 | `tools/build_web.js` 内联单文件到 `android/app/src/main/assets/index.html` | 已跑通，产物 34399 字节 |
| CI | `.github/workflows/android-apk.yml`：JDK17、SDK34、内联前端、Gradle 8.7、debug 签名、Release | 首次 push 触发过一次，卡在旧版签名 secret 检查；已改为免证书 |

## 实测门禁（本次本机）

- JS 语法检查：7 个 `.js` 文件 `node --check` 全部退出码 0。
- 界面探针：横向溢出 0；触控目标 <44px 的 0；`box-shadow` 非 none 的 0；圆角全部落在 12/10/8/50% 阶梯内。
- GitHub 搜索接口：浏览器直连 `api.github.com/search/repositories` 返回 200，实测查到 `sindresorhus/Gifski` 等 3 条真实仓库。
- 泄露体检：仓内无本机绝对路径、无 GitHub 账号、无私钥、无硬编码 Key。
- DeepSeek 接口预检：浏览器直连 `api.deepseek.com` 到达，返回 401（未授权），不是跨域拦截；带上有效 Key 即可调用。

## 未验证（如实标注，不假绿）

1. **壳工程未本机编译**：本机工具链 Gradle 8.2，AGP 8.5.2 最低要求 8.7，编译在版本校验处被拦下，未走到 Java 编译。CI 用 Gradle 8.7 出包，本机不编成不影响云端出包；要本机编再升工具链或补 wrapper。
2. **DeepSeek 真实调用未测**：手上没有 Key，没带有效凭据发过真实请求。CORS 预检已排除（浏览器直连到达、401 未授权）；带 Key 后再验返回格式。
3. **真机下载未测**：DownloadManager 落盘、进度回调、apk 安装、解压都还没在手机上跑过。
4. **解压与文件夹选择**：zip 解压桥、系统文件夹选择器第一批留了占位，未接实现。

## 已知缺口（第一批不做）

- 镜像测速排序；多模型切换；账号收藏；离线缓存模型；桌面 exe。
- 仓库卡片第一批取源码包（main 分支 archive zip）；Release 安装包要去该仓库 Releases 页取链接。

## 签名策略

本工具不发布、不商业化，不出自有签名证书：release 包复用 AGP 内置 debug 证书签名，不配置 p12、不读仓库 secret。CI 不再做签名校验，只核对 APK 存在且非空。

## 下一步建议

1. 手动触发一次 CI，看云端能否编出 APK；产物在 Actions 产物里取。
2. 填 DeepSeek Key 后跑通一次「描述需求 → 出卡片 → 下载」全链路。
3. 接 zip 解压桥和文件夹选择；补真机截图取证。
