# PDF 文件预览

这是一个 CCGUI Tier-1 插件，在中心区域提供只读 PDF 预览。CCGUI 宿主现在也支持直接在文件页签中打开 PDF；本插件用于独立选择文件预览。

## 使用

1. 在 CCGUI 的「插件」页面选择「从本地目录安装」。
2. 选择本目录（包含 `manifest.json` 的目录）。
3. 打开「PDF 预览」中心页签。
4. 点击「选择 PDF」，选择 `pdf` 文件后在插件自己的 canvas 查看器中预览。

PDF.js 已完整打包进 `main.js`，不依赖宿主的 PDF iframe 或外部网络资源。文件通过 `assets:directory` 受控授权读取，插件不会直接访问文件系统，也不会修改原文件。支持页码切换和缩放。宿主文件页签中的完整预览逻辑见 `docs/pdf-preview-and-plugins.zh-CN.md`。
