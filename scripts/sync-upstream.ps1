[CmdletBinding()]
param(
  [string]$UpstreamUrl,
  [string]$UpstreamBranch = "main",
  [string]$LocalBranch = "main",
  [string]$VariantSuffix = "567",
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

function Set-VariantVersion([string]$Suffix) {
  $packagePath = "package.json"
  $package = Get-Content -Raw $packagePath | ConvertFrom-Json
  $base = [regex]::Match([string]$package.version, '^\d+\.\d+\.\d+').Value
  if (-not $base) { throw "package.json version 不是三段式 semver：$($package.version)" }
  $version = "$base-$Suffix"
  $package.version = $version
  $package | ConvertTo-Json -Depth 100 | Set-Content -Encoding utf8 $packagePath
  $tauriPath = "src-tauri/tauri.conf.json"
  $tauri = Get-Content -Raw $tauriPath | ConvertFrom-Json
  $tauri.version = $version
  $tauri | ConvertTo-Json -Depth 100 | Set-Content -Encoding utf8 $tauriPath
  $cargoPath = "src-tauri/Cargo.toml"
  $cargo = Get-Content -Raw $cargoPath
  $cargo = [regex]::Replace($cargo, '(?m)^(version\s*=\s*")[^"]+(")', "`$1$version`$2", 1)
  Set-Content -Encoding utf8 $cargoPath $cargo
  $lockPath = "src-tauri/Cargo.lock"
  if (Test-Path $lockPath) {
    $lock = Get-Content -Raw $lockPath
    $lock = [regex]::Replace($lock, '(?ms)(name = "ccgui-next"\s+version = ")[^"]+(")', "`$1$version`$2", 1)
    Set-Content -Encoding utf8 $lockPath $lock
  }
  Write-Host "自用版本号：$version（使用合法 semver 预发布形式）" -ForegroundColor Cyan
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

  Set-VariantVersion $VariantSuffix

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
      & pnpm exec tauri build
      $bundleExit = $LASTEXITCODE
      $msi = @(Get-ChildItem "src-tauri/target/release/bundle/msi/*.msi" -ErrorAction SilentlyContinue)
      $nsis = @(Get-ChildItem "src-tauri/target/release/bundle/nsis/*-setup.exe" -ErrorAction SilentlyContinue)
      if ($bundleExit -ne 0 -and ($msi.Count -gt 0 -or $nsis.Count -gt 0) -and -not $env:TAURI_SIGNING_PRIVATE_KEY) {
        Write-Warning "安装包已经生成，但未配置 TAURI_SIGNING_PRIVATE_KEY；跳过更新器签名，保留未签名本地安装包。"
      } elseif ($bundleExit -ne 0) {
        throw "pnpm exec tauri build 失败，退出码 $bundleExit"
      }
      if ($msi.Count -eq 0 -and $nsis.Count -eq 0) { throw "Tauri 构建未生成 MSI 或 NSIS 安装包" }
      Write-Host "安装包已生成：MSI=$($msi.Count)，NSIS=$($nsis.Count)" -ForegroundColor Green
    }
  }

  $pending = git status --porcelain
  if ($pending) {
    Write-Host "提交同步和自用版本变更..." -ForegroundColor Cyan
    Invoke-Git @("add", "-u")
    Invoke-Git @("commit", "-m", "chore: sync upstream and mark private variant")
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
