param([string]$MakeNsis)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
[xml]$project = Get-Content -LiteralPath (Join-Path $projectRoot 'dotnet\Harbor\Harbor.csproj')
$version = $project.Project.PropertyGroup.Version
$source = Join-Path $projectRoot 'release\dotnet\portable\Harbor.exe'
if (-not (Test-Path -LiteralPath $source)) { throw '请先运行 scripts/build-dotnet.ps1 生成独立版' }
if (-not $MakeNsis) {
    $command = Get-Command makensis.exe -ErrorAction SilentlyContinue
    if ($command) { $MakeNsis = $command.Source }
}
if (-not $MakeNsis -or -not (Test-Path -LiteralPath $MakeNsis)) { throw '请安装 NSIS 3，并通过 -MakeNsis 指定 makensis.exe 路径' }
$outputPath = Join-Path $projectRoot "release\Harbor-$version-Windows-x64-Setup.exe"
Push-Location $PSScriptRoot
try {
    & $MakeNsis /INPUTCHARSET UTF8 "/DHARBOR_VERSION=$version" "/DHARBOR_SOURCE=$source" "/DHARBOR_OUTPUT=$outputPath" 'installer.nsi'
    if ($LASTEXITCODE -ne 0) { throw '安装包构建失败' }
}
finally { Pop-Location }
Write-Host "安装包已生成：$outputPath"
