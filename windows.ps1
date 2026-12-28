$ErrorActionPreference = 'Stop'
$tools = Join-Path $PSScriptRoot '.tools'
$bin = Join-Path $tools 'xpack-windows-build-tools-4.4.1-3\bin'
if (-not (Get-Command make.exe -ErrorAction SilentlyContinue)) {
    if (-not (Test-Path (Join-Path $bin 'make.exe'))) {
        New-Item -ItemType Directory -Force -Path $tools | Out-Null
        $archive = Join-Path $tools 'make.zip'
        Invoke-WebRequest 'https://github.com/xpack-dev-tools/windows-build-tools-xpack/releases/download/v4.4.1-3/xpack-windows-build-tools-4.4.1-3-win32-x64.zip' -OutFile $archive
        if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne '113d4dfdbbc56dc9b865c9f75d38cd0da82f0d7094187e6f7a803fe6eef1d218') {
            throw 'Unexpected GNU Make archive checksum'
        }
        Expand-Archive -LiteralPath $archive -DestinationPath $tools -Force
    }
    $env:Path = "$bin;$env:Path"
}
make --version
