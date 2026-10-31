$ErrorActionPreference = 'Stop'
# 已下载的 Electron 保留在 D 盘，可用此脚本重新打包，无需 npm 安装。
$sourceFolder = [IO.Path]::GetFullPath($PSScriptRoot)
$buildInfoPath = Join-Path $sourceFolder 'build-info.json'
if (-not (Test-Path -LiteralPath $buildInfoPath)) { $buildInfoPath = Join-Path $sourceFolder 'build-info.example.json' }
$buildInfo = Get-Content -LiteralPath $buildInfoPath -Raw -Encoding utf8 | ConvertFrom-Json
$appVersion = (Get-Content -LiteralPath (Join-Path $sourceFolder 'package.json') -Raw -Encoding utf8 | ConvertFrom-Json).version
$workFolder = 'D:\Codex\work\tongpin-workbench'
$runtimeFolder = Join-Path $workFolder ('electron-' + $buildInfo.electronVersion)
if (-not (Test-Path -LiteralPath (Join-Path $runtimeFolder 'electron.exe'))) { throw '未找到构建记录中的 Electron 运行时' }
$releaseFolder = Join-Path $workFolder ('build-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
if (Test-Path -LiteralPath $releaseFolder) { throw '此时间标记的构建目录已存在，请稍后重试' }
New-Item -ItemType Directory -Path $releaseFolder | Out-Null
Get-ChildItem -LiteralPath $runtimeFolder -Force | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $releaseFolder $_.Name) -Recurse
}
$appResources = Join-Path $releaseFolder 'resources\app'
New-Item -ItemType Directory -Path $appResources -Force | Out-Null
Get-ChildItem -LiteralPath $sourceFolder -Force | Where-Object { $_.Name -ne '.git' } | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $appResources $_.Name) -Recurse
}
$newProgram = Join-Path $releaseFolder '同频工作台.exe'
Rename-Item -LiteralPath (Join-Path $releaseFolder 'electron.exe') -NewName '同频工作台.exe'
$resourceEditor = Join-Path $workFolder 'rcedit-x64.exe'
if (Test-Path -LiteralPath $resourceEditor) {
    & $resourceEditor $newProgram --set-icon (Join-Path $sourceFolder 'assets\app.ico') --set-version-string ProductName '同频工作台' --set-file-version $appVersion --set-product-version $appVersion
    if ($LASTEXITCODE -ne 0) { throw '写入图标资源失败' }
}
Copy-Item -LiteralPath (Join-Path $sourceFolder 'README.md') -Destination (Join-Path $releaseFolder '使用说明.md')
('Tongpin Workbench ' + $appVersion) | Set-Content -LiteralPath (Join-Path $releaseFolder '.tongpin-app') -Encoding utf8
Write-Output ('构建完成：' + $newProgram)
