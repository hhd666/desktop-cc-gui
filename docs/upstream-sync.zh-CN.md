# 上游版本同步

本仓库用 `origin` 保存个人 fork，用 `upstream` 指向原始开源项目。个人功能提交会保留在当前分支，上游更新通过合并进入个人分支。

首次使用：

```powershell
.\scripts\sync-upstream.ps1 -UpstreamUrl "https://github.com/<原作者>/<原仓库>.git"
```

后续运行：

```powershell
.\scripts\sync-upstream.ps1
```

脚本会依次执行：

1. 确认当前分支和工作区状态；
2. 配置或更新 `upstream` 远程仓库；
3. 创建 `sync-backup-YYYYMMDD-HHMMSS` 备份分支；
4. 拉取上游并合并 `upstream/main`；
5. 执行 `pnpm install --frozen-lockfile`、`pnpm build` 和 `pnpm test:node`；
6. 按上游版本生成自用版本号（默认 `上游版本-567`）；
7. 检查通过后推送到 `origin/main`。

发生冲突或检查失败时，脚本会停止，不会覆盖个人修改。解决冲突后可继续提交；如果需要回滚到同步前状态，使用脚本输出的备份分支。

常用参数：

```powershell
# 上游不是 main
.\scripts\sync-upstream.ps1 -UpstreamBranch develop

# 使用其他自用后缀，例如 1.2.7-team
.\scripts\sync-upstream.ps1 -VariantSuffix team

# 只同步和检查，不推送
.\scripts\sync-upstream.ps1 -NoPush

# 额外运行完整 Vitest
.\scripts\sync-upstream.ps1 -RunVitest

# 检查通过后构建本机安装程序
.\scripts\sync-upstream.ps1 -BuildInstaller

# 只合并，不执行构建和测试（不建议日常使用）
.\scripts\sync-upstream.ps1 -SkipChecks
```

安装包规则以项目 `README.md` 为准：macOS 可使用 `pnpm build:mac` 或 `pnpm build:mac:skip-notarize`；Windows/Linux 安装包主要由 `.github/workflows/` 中的 CI 生成。`-BuildInstaller` 使用当前系统的 `pnpm exec tauri build`，适合本机验证，不替代带签名和发布凭据的 CI 发版流程。

版本说明：内部版本使用 `1.2.7-567` 这种合法 semver 预发布形式。`1.2.7_hd5` 和 `1.2.7.567` 都不符合 Cargo/Tauri 的三段式版本校验；如果界面需要 `1.2.7.567` 文案，应单独增加显示标签，不要写入构建版本字段。
