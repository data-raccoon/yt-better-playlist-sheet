# Builds a distributable zip of the extension into dist\.
# Usage:
#   Set-Location "C:\Users\stevr\OneDrive\1 - Project\2026 AI-Learn\initiatives\yt-lists"
#   .\package.ps1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ext = Join-Path $root "extension"
$dist = Join-Path $root "dist"
$manifest = Get-Content (Join-Path $ext "manifest.json") -Raw | ConvertFrom-Json
$version = $manifest.version

New-Item -ItemType Directory -Force -Path $dist | Out-Null
$zip = Join-Path $dist "yt-lists-$version.zip"

# Stage a clean copy so the private key and build artifacts never ship.
$stage = Join-Path $dist "stage"
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $stage | Out-Null
Copy-Item (Join-Path $ext "manifest.json") $stage
Copy-Item (Join-Path $ext "content.js") $stage
Copy-Item (Join-Path $ext "icons") (Join-Path $stage "icons") -Recurse

if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip
Remove-Item -Recurse -Force $stage

Write-Output "Packaged $zip"
Write-Output "Install: edge://extensions -> Developer mode -> Load unpacked -> select an extracted copy of extension\ (or the zip contents)."
