$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:HUSKY = '0'
if (!(Test-Path .aster-tools/node.exe)) {
  npm.cmd install --prefix .aster-tools --ignore-scripts --no-save --no-fund --no-audit node-win-x64@24.22.3 npm@11.21.3
  if ($LASTEXITCODE) {throw 'Node bootstrap failed'}
  Copy-Item -LiteralPath .aster-tools/node_modules/node-win-x64/bin/node.exe,.aster-tools/node_modules/npm/bin/npm.cmd,.aster-tools/node_modules/npm/bin/npx.cmd -Destination .aster-tools
}
$env:Path = "$PSScriptRoot\.aster-tools;$env:Path"
npm.cmd ci --no-fund --no-audit
if ($LASTEXITCODE) {throw 'Dependency installation failed'}
npm.cmd run aster:build
if ($LASTEXITCODE) {throw 'Build failed'}
