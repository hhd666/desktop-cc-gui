# PDF 预览与插件说明

## PDF 预览

PDF 文件现在沿用 CCGUI 原有的文件页签打开流程。宿主读取 `.pdf` 文件时返回完整的 Base64 数据，前端使用内置的 PDF.js Canvas 查看器渲染，而不会把 PDF 当作可编辑文本或普通二进制文件处理。

当前支持：

- 文件树和聊天文件链接直接打开 PDF；
- 连续滚动、页码跳转、上一页/下一页；
- 单页和双页布局；
- 缩放和 Ctrl + 滚轮缩放；
- PDF 内置书签目录；
- 全文白色占位，当前页前后 3 页优先渲染，其他页面按滚动位置再渲染；
- 300KB 和约 8MB 测试 PDF。

宿主侧改动位置：

- `src-tauri/src/files.rs`：识别 PDF 并读取完整文件，限制为 64MB；
- `src/lib/ipc.ts`：`FileContent.kind` 增加 `pdf`；
- `src/features/files/PdfFileView.tsx`：PDF.js Canvas 查看器和分段渲染逻辑；
- `src/features/files/EditorPane.tsx`：将 `pdf` 路由到 PDF 查看器；
- `package.json` / `pnpm-lock.yaml`：加入 `pdfjs-dist`。

这部分突破了插件规范，因为插件扩展点无法接管宿主 `BinaryFileView` 或读取当前文件页签的完整文件内容。`plugins/file-preview-pdf` 仍保留为独立的 PDF 选择预览插件，但直接打开文件时以宿主内置预览为准。

## Word 预览

`.docx` 文件复用同一文件页签流程：宿主读取完整数据，前端使用 `docx-preview` 按 Word 页面结构渲染。当前为只读预览，支持页面尺寸、页边距、页眉页脚、标题、段落、列表、表格和图片；复杂版式、宏、嵌入对象和旧 `.doc` 格式不保证完全还原。

相关位置：

- `src-tauri/src/files.rs`：识别 `.docx` 并返回完整数据；
- `src/lib/ipc.ts`：`FileContent.kind` 增加 `word`；
- `src/features/files/WordFileView.tsx`：DOCX 转 HTML、清理和展示；
- `src/features/files/EditorPane.tsx`：将 `word` 路由到 Word 查看器；
- `package.json` / `pnpm-lock.yaml`：加入 `docx-preview`。

## Excel 预览

`.xlsx`、`.xls`、`.xlsm` 和 `.csv` 文件也复用文件页签流程。前端使用 SheetJS 解析工作簿，支持工作表切换和表格滚动预览。为避免极大表格阻塞界面，单个工作表最多显示 5000 行、100 列，并在界面中提示截断。

相关位置：

- `src-tauri/src/files.rs`：识别表格扩展名并返回完整数据；
- `src/lib/ipc.ts`：`FileContent.kind` 增加 `spreadsheet`；
- `src/features/files/SpreadsheetFileView.tsx`：工作簿解析、工作表切换和表格显示；
- `src/features/files/EditorPane.tsx`：将 `spreadsheet` 路由到表格查看器；
- `package.json` / `pnpm-lock.yaml`：加入 `xlsx`。

## PPT 预览

`.pptx` 文件通过同一文件页签流程打开，前端解压 OOXML 并显示幻灯片中的文本框和图片，支持上一页/下一页。当前是只读基础预览，动画、视频、复杂 SmartArt、嵌入对象和旧 `.ppt` 格式暂不保证完整还原。

相关位置：

- `src-tauri/src/files.rs`：识别 `.pptx` 并返回完整数据；
- `src/lib/ipc.ts`：`FileContent.kind` 增加 `presentation`；
- `src/features/files/PresentationFileView.tsx`：PPTX 解压、关系解析和幻灯片显示；
- `src/features/files/EditorPane.tsx`：将 `presentation` 路由到演示文稿查看器；
- `package.json` / `pnpm-lock.yaml`：加入 `jszip`。

## 三色按钮右侧布局插件

`plugins/window-controls-right` 是一个 Tier-0 声明式插件：

- 将仿 Mac 的最小化、最大化/还原、关闭按钮移动到右侧栏顶部区域；
- 侧栏展开和收起时保持布局；
- 不包含 JavaScript，不调用 Tauri，不修改宿主源码；
- 通过 `manifest.json`、`styles.css`、`README.md` 和 `LICENSE` 安装和维护。

两个插件都可以从 CCGUI 的“插件 → 从本地目录安装”加载。
