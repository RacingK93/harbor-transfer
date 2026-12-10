param([switch]$FrameworkDependent)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$localSdk = Join-Path $projectRoot '.tools\dotnet\dotnet.exe'
$dotnetCommand = if (Test-Path -LiteralPath $localSdk) { $localSdk } else { 'dotnet' }
$variant = if ($FrameworkDependent) { 'framework-dependent' } else { 'portable' }
$outputDirectory = Join-Path $projectRoot "release\dotnet\$variant"
$selfContained = (-not $FrameworkDependent).ToString().ToLower()
& $dotnetCommand publish (Join-Path $projectRoot 'dotnet\Harbor\Harbor.csproj') -c Release -r win-x64 --self-contained $selfContained -p:PublishSingleFile=true "-p:EnableCompressionInSingleFile=$selfContained" -o $outputDirectory
if ($LASTEXITCODE -ne 0) { throw 'Harbor 发布失败' }
Write-Host "发布完成：$outputDirectory\Harbor.exe"
