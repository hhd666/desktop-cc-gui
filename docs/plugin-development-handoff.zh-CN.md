# CCGUI 插件开发交接文档

本文用于在新的对话或新的开发任务中快速恢复 CCGUI 插件开发上下文。

## 1. 规范文档位置

插件开发的主规范是：

[`docs/plugin-development-guide.zh-CN.md`](./plugin-development-guide.zh-CN.md)

重点章节：

- 第 2 节：Tier-0 / Tier-1 / Tier-2 信任层级
- 第 4 节：插件仓库结构和发布文件名
- 第 5 节：`manifest.json` 字段规范
- 第 6 节：Plugin SDK API
- 第 7 节：权限和安全边界
- 第 8 节：声明式插件（Tier-0）规范
- 第 9 节：构建、校验和发布

宿主内置的插件生成指南位于：

[`src-tauri/resources/skills/ccgui-plugin-creator/SKILL.md`](../src-tauri/resources/skills/ccgui-plugin-creator/SKILL.md)

SDK 类型、权限和扩展点的实际定义位于：

- `packages/plugin-sdk/src/manifest.ts`
- `packages/plugin-sdk/src/context.ts`
- `packages/plugin-sdk/spec/permissions.json`
- `packages/plugin-sdk/plugin.d.ts`

如果文档和实现出现差异，以当前仓库的 SDK 类型、权限文件和宿主加载器为准。

## 2. 开始任务前的工作顺序

1. 先阅读 `docs/plugin-development-guide.zh-CN.md`，尤其是第 8 节。
2. 查找现有扩展点和宿主 DOM：

   ```powershell
   rg -n "register|data-|aria-label|className" src packages/plugin-sdk
   ```

3. 判断需求是否已有正式扩展点。
4. 能用 Tier-0 CSS/JSON 完成时，优先使用 Tier-0。
5. 只有需要状态、事件、文件读写、网络或自定义 React UI 时才使用 Tier-1 JS。
6. 明确插件不能直接修改主程序源码，也不能直接调用 Tauri IPC。

## 3. Tier 选择

### Tier-0 声明式插件

适用于：

- 主题和布局调整
- CSS 样式修改
- 静态状态栏文字
- 声明式命令或设置项

目录最少只需要：

```text
plugin-directory/
├── manifest.json
└── styles.css
```

Tier-0 不包含 `main.js`，不需要构建工具。宿主会自动读取并注入 `styles.css`。

### Tier-1 JS 插件

适用于：

- 设置页
- 面板页签
- 侧栏导航入口
- Markdown 渲染器
- 文件链接菜单
- 存储、事件、受控资源访问等运行时逻辑

目录通常为：

```text
plugin-directory/
├── manifest.json
├── main.js
└── styles.css       # 可选
```

`main.js` 必须是自包含 ESM，默认导出同步的 `activate(ctx)` 函数；不能依赖未经宿主提供的外部模块。

## 4. manifest.json 编写要求

最小可用示例：

```json
{
  "id": "my-plugin",
  "name": "我的插件",
  "version": "1.0.0",
  "minAppVersion": "1.2.7",
  "author": "hhd666",
  "description": "插件功能说明",
  "tier": "declarative",
  "license": "MIT",
  "permissions": []
}
```

要求：

- `id` 使用小写字母、数字、连字符，可使用点分段；长度不超过 64。
- `version` 和 `minAppVersion` 使用三段式 semver，例如 `1.0.0`。
- `tier` 只能是 `declarative` 或 `js`。
- `permissions` 必填，并且只声明实际使用的权限。
- 样式-only Tier-0 插件可以使用空权限数组 `[]`。
- `README.md` 和 `LICENSE` 是完整插件仓库应包含的文件。
- 如果没有真实 GitHub 仓库，不要伪造 `repo` 字段；本地插件可以省略。

## 5. CSS 插件规范

允许：

- 覆盖语义 token
- 调整布局、间距、颜色、顺序和安全的定位属性
- 使用宿主已有的稳定属性，例如 `data-*`、`aria-label` 和语义 class

禁止：

- `@import`
- 远程 `url(http...)` 或外部资源
- `!important`（除文档明确允许的 token 特例）
- 超过 1000 的 `z-index`
- 全屏 `position: fixed` 遮罩
- 隐藏发送按钮、输入框、侧栏等宿主核心 UI
- 通过 CSS 伪造需要业务逻辑的功能

注意事项：

- 插件 `styles.css` 会由宿主注入到受控的 `ccgui-plugins` CSS layer。
- 不要假设任意高 specificity 都能覆盖宿主 utility layer。
- 如果要覆盖宿主 utility，优先使用不冲突的布局属性、margin、order 或结构性选择器。
- 选择器应尽量限定作用范围，避免影响设置页、其他侧栏或其他插件。
- `:has()` 可用于识别宿主已有结构，但应准备好宿主 DOM 变更后的维护工作。

## 6. JS 插件安全规范

不得：

- 使用 `window.__TAURI__`
- 直接调用 Tauri IPC
- 直接访问文件系统、环境变量或其他插件目录
- 未声明权限就访问网络、执行命令或读取工作区
- 使用 `eval`、`new Function` 或远程动态导入
- 修改宿主 React store 或直接篡改宿主 DOM 来绕过扩展点

必须：

- 使用 `ctx.ui`、`ctx.storage`、`ctx.documentStorage` 等 SDK 能力
- 每个注册、监听器、定时器都提供 disposer 或清理逻辑
- 权限声明和实际 API 使用一一对应
- 插件卸载后不能残留 UI、监听器或定时器

## 7. 文件预览类插件的判断原则

在开发 Word、表格、PPT、PDF 等预览功能前，先检查 SDK 是否有正式的文件预览扩展点：

- 如果只有 `registerFileLinkMenuItem`，它只能增加文件链接菜单项，不能接管宿主编辑器。
- 如果没有文件类型到预览组件的正式注册 API，不应通过 JS 直接扫描或替换宿主 DOM。
- 可以在插件中注册独立页面/面板，再通过受控 SDK API 获取允许访问的文件内容。
- 预览功能应按文件类型拆分插件，避免一个插件申请过多权限。

## 8. 本地安装和迭代

在 CCGUI 中：

1. 打开“插件”页面。
2. 选择“从本地目录安装”。
3. 选择包含 `manifest.json` 的插件目录。
4. 验证插件是否加载和是否出现错误。
5. 修改后再次选择同一个目录安装，宿主会按插件 ID 更新并热重载。
6. 卸载时从插件页面移除插件。

当前示例插件目录：

[`plugins/window-controls-right`](../plugins/window-controls-right)

## 9. 自查清单

### 目录和文件

- [ ] `manifest.json` 位于插件目录根部
- [ ] Tier-0 没有 `main.js` 或其他 JavaScript
- [ ] 存在 `styles.css`（如果插件需要样式）
- [ ] 存在 `README.md`
- [ ] 存在 `LICENSE`
- [ ] 没有把 `node_modules`、`.git` 或临时文件带入插件目录

### Manifest

- [ ] `id` 合法且稳定
- [ ] `version` 是三段式 semver
- [ ] `tier` 正确
- [ ] `permissions` 已声明且最小化
- [ ] 没有伪造不存在的 `repo`
- [ ] 文案长度和描述与实际功能一致

### CSS

- [ ] 无 `@import`
- [ ] 无远程 `url()`
- [ ] 无不必要的 `!important`
- [ ] 无全屏 fixed 遮罩
- [ ] 无超大 z-index
- [ ] 不隐藏宿主核心控件
- [ ] 选择器限定在目标页面或目标结构
- [ ] 已检查展开、收起、窄窗口和不同语言标签

### JS（仅 Tier-1）

- [ ] 无直接 Tauri/DOM 绕过
- [ ] 所有 API 都来自 SDK
- [ ] 所有副作用都可清理
- [ ] 权限与 API 使用一致
- [ ] 插件卸载后无残留

## 10. 推荐测试命令

在主项目根目录 `D:/AjsProjects/CCGUI/desktop-cc-gui` 执行：

```powershell
# TypeScript 检查和生产构建
pnpm build

# Node 层测试
pnpm test:node

# 插件运行时、加载器和插件生成指南测试
pnpm exec vitest run `
  src/features/plugins/runtime/loader.test.ts `
  src/features/plugins/runtime/context.test.ts `
  src/features/plugins/skill/creator-skill-docs.test.ts
```

对纯 Tier-0 插件，还要手动执行以下静态检查：

```powershell
$plugin = Resolve-Path .\plugins\your-plugin
$manifest = Get-Content "$plugin\manifest.json" -Raw | ConvertFrom-Json
$css = Get-Content "$plugin\styles.css" -Raw

# 检查文件、manifest 字段、权限和 CSS 黑名单
Test-Path "$plugin\manifest.json"
Test-Path "$plugin\styles.css"
Test-Path "$plugin\README.md"
Test-Path "$plugin\LICENSE"
$css -match '@import|url\s*\(|!important|z-index\s*:\s*([1-9]\d{3,})'
```

最后检查主程序是否被误改：

```powershell
git status --short
git diff --name-only -- src src-tauri
```

插件-only 任务完成时，第二条命令应无输出；变更应只出现在插件目录或文档目录。

## 11. 当前窗口按钮插件的经验

`plugins/window-controls-right` 是本项目的 Tier-0 CSS 示例：

- 宿主没有提供“右侧栏标题栏”注册点，因此不能用 `register*` API 创建该位置。
- CSS 只能重新定位宿主已经渲染的三色按钮，不能真正把 DOM 节点重新挂载到右侧栏。
- 通过 `aria-label="关闭"` 识别窗口控制组，并使用 `order` 调整按钮顺序。
- 右侧栏收起按钮需要额外预留空间，否则固定到右上角的三色按钮会与展开按钮重叠。
- 这类布局插件需要重点测试：左侧栏展开/收起、右侧栏展开/收起、窄窗口和不同语言。

