[CmdletBinding()]
param(
  [string]$UpstreamUrl,
  [string]$UpstreamBranch = "main",
  [string]$LocalBranch = "main",
  [switch]$NoPush,
  [switch]$SkipChecks,
  [switch]$RunVitest,
  [switch]$BuildInstaller
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Invoke-Git([string[]]$GitArgs) {
  & git @GitArgs
  if ($LASTEXITCODE -ne 0) { throw "git $($GitArgs -join ' ') 失败，退出码 $LASTEXITCODE" }
}

function Invoke-CommandChecked([string]$File, [string[]]$CommandArgs) {
  & $File @CommandArgs
  if ($LASTEXITCODE -ne 0) { throw "$File $($CommandArgs -join ' ') 失败，退出码 $LASTEXITCODE" }
}

function Get-RemoteUrl([string]$Name) {
  $value = (& git remote get-url $Name 2>$null)
  if ($LASTEXITCODE -ne 0) { return $null }
  return ($value | Select-Object -First 1).Trim()
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw "找不到 git" }
if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) { throw "找不到 pnpm" }

$current = (& git branch --show-current).Trim()
if ($current -ne $LocalBranch) {
  Invoke-Git @("switch", $LocalBranch)
}

$dirty = (& git status --porcelain)
if ($dirty) {
  Write-Host "工作区有未提交修改，已停止同步：" -ForegroundColor Yellow
  $dirty | Write-Host
  throw "请先提交、暂存或清理工作区"
}

$originUrl = Get-RemoteUrl "origin"
if (-not $originUrl) { throw "没有配置 origin 远程仓库" }

$upstreamExisting = Get-RemoteUrl "upstream"
if ($upstreamExisting) {
  if ($UpstreamUrl -and $UpstreamUrl -ne $upstreamExisting) {
    Invoke-Git @("remote", "set-url", "upstream", $UpstreamUrl)
    $upstreamExisting = $UpstreamUrl
  }
} elseif ($UpstreamUrl) {
  Invoke-Git @("remote", "add", "upstream", $UpstreamUrl)
  $upstreamExisting = $UpstreamUrl
} else {
  throw "首次运行请用 -UpstreamUrl 指定原始开源仓库地址"
}

Write-Host "上游仓库：$upstreamExisting" -ForegroundColor Cyan
Write-Host "本地分支：$LocalBranch；上游分支：$UpstreamBranch" -ForegroundColor Cyan

$backup = "sync-backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
Invoke-Git @("branch", $backup, $LocalBranch)
Write-Host "已创建备份分支：$backup" -ForegroundColor DarkCyan

try {
  Invoke-Git @("fetch", "upstream", "--prune")
  $target = "upstream/$UpstreamBranch"
  & git show-ref --verify --quiet "refs/remotes/$target"
  if ($LASTEXITCODE -ne 0) { throw "找不到 $target，请检查上游分支名" }

  Write-Host "合并上游更新..." -ForegroundColor Cyan
  & git merge --no-edit $target
  if ($LASTEXITCODE -ne 0) {
    Write-Host "发生合并冲突。请解决冲突后执行 git add、git commit，再重新运行检查和推送。" -ForegroundColor Yellow
    git status --short
    exit 2
  }

  if (-not $SkipChecks) {
    Write-Host "安装锁定依赖..." -ForegroundColor Cyan
    Invoke-CommandChecked "pnpm" @("install", "--frozen-lockfile")
    Write-Host "运行生产构建..." -ForegroundColor Cyan
    Invoke-CommandChecked "pnpm" @("build")
    Write-Host "运行 Node 测试..." -ForegroundColor Cyan
    Invoke-CommandChecked "pnpm" @("test:node")
    if ($RunVitest) {
      Write-Host "运行 Vitest..." -ForegroundColor Cyan
      Invoke-CommandChecked "pnpm" @("exec", "vitest", "run")
    }
    if ($BuildInstaller) {
      Write-Host "构建本机安装程序..." -ForegroundColor Cyan
      Invoke-CommandChecked "pnpm" @("exec", "tauri", "build")
    }
  }

  if (-not $NoPush) {
    Write-Host "推送到 origin/$LocalBranch..." -ForegroundColor Cyan
    Invoke-Git @("push", "origin", $LocalBranch)
  }

  Write-Host "同步完成。备份分支：$backup" -ForegroundColor Green
} catch {
  Write-Host "同步未完成：$($_.Exception.Message)" -ForegroundColor Red
  Write-Host "当前改动保留在工作区；如需回到同步前状态：git reset --hard $backup" -ForegroundColor Yellow
  exit 1
}
