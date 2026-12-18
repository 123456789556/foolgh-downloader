# 傻瓜 GitHub 下载器

手机端 GitHub 仓库检索 + 镜像下载管理器。输入需求，模型换成检索词，回 GitHub 找仓库；链接走镜像加速下载，记录留在本机。

## 能力

- 粘贴 GitHub 仓库 / Release 资产 / 压缩包链接，经镜像轮询下载，直连兜底。
- 一句话描述需求（可附截图），DeepSeek 提炼检索词，GitHub 搜索接口回候选仓库卡片。
- 下载列表：进度、大小、时间；apk 调起安装；移除记录。
- 模型 Key、模型名、镜像源存在本机，不进仓库。

## 技术栈

- 前端：原生 HTML / CSS / JS，构建内联成单文件（`tools/build_web.js`）。
- 壳：Java WebView，Gradle 构建，CI 出 debug 签名调试包（不发布、不出自有证书）。
- 接口：GitHub Search API（公开）、DeepSeek Chat Completions（`deepseek-flash`，文本 + 识图）。

## 本地跑

前端调试（浏览器，无壳）：

```
node tools/build_web.js
# 或直接用静态服务器打开 app/ 目录，三屏可切换
```

安卓包：CI 跑 `安卓 APK` workflow，或推 `v001.000.000.000.001` 这类 tag 出 Release。

## 接口与限制

- GitHub 无 token 限流 10 次/分；超了会在日志写明限流，不编结果。
- 镜像公共源可用性随时间变，失败自动切下一镜像，再失败走直连；不承诺恒定速度。
- DeepSeek 识图限 JPEG/PNG/GIF/WebP，请求体 48 MiB、单图 32 MiB。
- 第一批不含：桌面 exe、镜像测速排序、多模型切换、账号收藏。

## 红线

- 不 AI 生图；图标与素材只用占位或自备。
- 界面走工作区《界面设计总纲》：中性灰阶 + 钢蓝 `#0e639c`，投影清零，圆角阶梯，数字等宽。
- Key、本机路径不进公开仓库；推之前跑泄露体检。本项目不产出签名私钥。

## 目录

```
app/      前端源码（index.html / css / js）
android/  WebView 壳 + Gradle
tools/    构建脚本
docs/     任务书与状态文档
```
