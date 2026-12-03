
[CmdletBinding()]
param(
    [switch]$SkipFrontendBuild
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Invoke-CommandChecked([string]$File, [string[]]$CommandArgs) {
    & $File @CommandArgs

    if ($LASTEXITCODE -ne 0) {
        throw "$File $($CommandArgs -join ' ') 失败，退出码 $LASTEXITCODE"
    }
}

# 检查运行环境
if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    throw "找不到 pnpm，请先安装 pnpm"
}

if (-not (Test-Path "src-tauri/tauri.conf.json")) {
    throw "请在项目根目录运行此脚本，未找到 src-tauri/tauri.conf.json"
}

Write-Host "开始构建 Windows 安装包..." -ForegroundColor Cyan

# 安装包构建
if (-not $SkipFrontendBuild) {
    Write-Host "执行 Tauri 完整生产构建..." -ForegroundColor Cyan
} else {
    Write-Host "跳过前端构建，使用已有前端构建产物..." -ForegroundColor Yellow
}

Invoke-CommandChecked "pnpm" @(
    "exec",
    "tauri",
    "build"
)

# 检查安装包
$msi = @(
    Get-ChildItem "src-tauri/target/release/bundle/msi/*.msi" `
        -ErrorAction SilentlyContinue
)

$nsis = @(
    Get-ChildItem "src-tauri/target/release/bundle/nsis/*-setup.exe" `
        -ErrorAction SilentlyContinue
)

if ($msi.Count -eq 0 -and $nsis.Count -eq 0) {
    throw "Tauri 构建未生成 MSI 或 NSIS 安装包"
}

Write-Host ""
Write-Host "安装包构建完成！" -ForegroundColor Green

Write-Host "MSI 安装包：$($msi.Count) 个" -ForegroundColor Cyan
foreach ($file in $msi) {
    Write-Host "  $($file.FullName)"
}

Write-Host "NSIS 安装包：$($nsis.Count) 个" -ForegroundColor Cyan
foreach ($file in $nsis) {
    Write-Host "  $($file.FullName)"
}
