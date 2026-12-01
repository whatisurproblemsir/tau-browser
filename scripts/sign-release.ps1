# Creates a local, verified release directory. Does not deploy files.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string]$Identity,
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string]$Issuer,
    [string]$Cosign = 'cosign'
)

$ErrorActionPreference = 'Stop'
if ($Issuer -notmatch '^https://[^?#\s]+$' -or $Identity -match '\s') {
    throw 'Supply the exact public signing identity and its HTTPS OIDC issuer.'
}
$repo = Split-Path -Parent $PSScriptRoot
$package = Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json
if ($package.version -notmatch '^\d+\.\d+\.\d+$' -or $package.displayVersion -notmatch '^(\d+\.\d+(?:\.\d+)?)(?: (?:Alpha|Beta|Preview))?$') {
    throw 'Unexpected Tau release version.'
}
$publicName = "Tau-Setup-$($Matches[1]).exe"
$release = Join-Path $repo 'release'
$source = Get-Item -LiteralPath (Join-Path $release "Tau-Setup-$($package.version).exe")
if ($source.PSIsContainer -or $source.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'The installer must be a regular file.'
}
$stage = Join-Path $release "verified-$($package.version)"
if (Test-Path -LiteralPath $stage) { throw "Verified release already exists at $stage" }
$temporary = Join-Path $release ('.signing-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temporary | Out-Null
try {
    $installer = Join-Path $temporary $publicName
    $bundle = Join-Path $temporary "$publicName.sigstore.json"
    Copy-Item -LiteralPath $source.FullName -Destination $installer
    $expected = (Get-FileHash -Algorithm SHA256 -LiteralPath $source.FullName).Hash
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash -ne $expected) {
        throw 'The staged installer differs from the original build.'
    }

    Write-Output 'The signing identity and signature metadata will be publicly logged by Sigstore.'
    & $Cosign sign-blob $installer --bundle $bundle
    if ($LASTEXITCODE -ne 0) { throw 'Signing did not complete.' }
    & $Cosign verify-blob $installer --bundle $bundle --certificate-identity $Identity --certificate-oidc-issuer $Issuer
    if ($LASTEXITCODE -ne 0) { throw 'Signature verification failed.' }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash -ne $expected) {
        throw 'The installer changed while it was being signed.'
    }
    $files = @(Get-ChildItem -LiteralPath $temporary -Force)
    if ($files.Count -ne 2 -or @($files | Where-Object { $_.PSIsContainer -or $_.Name -notin @($publicName, "$publicName.sigstore.json") }).Count) {
        throw 'Unexpected files present in the staging directory.'
    }

    [IO.Directory]::Move($temporary, $stage)
    Write-Output "Verified local release: $stage"
} finally {
    foreach ($file in @($publicName, "$publicName.sigstore.json")) {
        Remove-Item -LiteralPath (Join-Path $temporary $file) -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -ErrorAction SilentlyContinue }
}
