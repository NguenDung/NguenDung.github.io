<#
.SYNOPSIS
  Securely upload OWNER_EMAIL, RESEND_API_KEY, and ADMIN_SECRET to the
  suiikawaii-community-api Cloudflare Worker in a single atomic request.
  Secrets are read interactively in memory (never written to disk or git).
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Push-Location $PSScriptRoot
try {
  $wrangler = Join-Path $PSScriptRoot 'node_modules\.bin\wrangler.cmd'
  if (-not (Test-Path $wrangler)) {
    Write-Host 'Installing Worker dependencies...' -ForegroundColor Cyan
    npm install
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
  }

  Write-Host ''
  Write-Host '=== SuiiKawaii Community API — Secure Secret Setup ===' -ForegroundColor Cyan
  Write-Host 'Tip: Leave any field blank to skip updating that secret.' -ForegroundColor DarkGray
  Write-Host ''

  $ownerEmail = (Read-Host '1) OWNER_EMAIL (Gmail for comment/reply alerts & Resend account)').Trim()

  $resendSecure = Read-Host '2) RESEND_API_KEY (re_... from https://resend.com/api-keys, hidden)' -AsSecureString
  $adminSecure  = Read-Host '3) ADMIN_SECRET (Author moderation password, hidden — leave blank to auto-generate)' -AsSecureString

  $bstrResend = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($resendSecure)
  $bstrAdmin  = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminSecure)
  try {
    $resendKey = ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstrResend)).Trim()
    $adminKey  = ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstrAdmin)).Trim()
  } finally {
    if ($bstrResend -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstrResend) }
    if ($bstrAdmin  -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstrAdmin) }
  }

  $generatedAdmin = $false
  if (-not $adminKey) {
    $bytes = New-Object byte[] 24
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $adminKey = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
    $generatedAdmin = $true
  }

  $payload = @{}
  if ($ownerEmail) { $payload['OWNER_EMAIL'] = $ownerEmail }
  if ($resendKey)  { $payload['RESEND_API_KEY'] = $resendKey }
  if ($adminKey)   { $payload['ADMIN_SECRET'] = $adminKey }

  if ($payload.Count -eq 0) {
    Write-Host 'No secrets entered. Exiting without changes.' -ForegroundColor Yellow
    return
  }

  Write-Host ''
  Write-Host ("Uploading {0} secret(s) to suiikawaii-community-api via stdin..." -f $payload.Count) -ForegroundColor Cyan
  $env:WRANGLER_HIDE_BANNER = 'true'
  $jsonBody = $payload | ConvertTo-Json -Compress
  $jsonBody | & $wrangler secret bulk
  if ($LASTEXITCODE -ne 0) { throw 'wrangler secret bulk failed. Make sure you ran wrangler login.' }

  Write-Host ''
  Write-Host 'Uploaded secrets confirmed on Worker:' -ForegroundColor Green
  & $wrangler secret list

  if ($generatedAdmin) {
    Write-Host ''
    Write-Host 'Generated ADMIN_SECRET (save this in your password manager — shown once):' -ForegroundColor Yellow
    Write-Host "  $adminKey" -ForegroundColor White
  }

  Write-Host ''
  Write-Host 'Done! Your Worker now sends comment email alerts & verifies Author mode.' -ForegroundColor Green
} finally {
  $jsonBody = $null
  $payload = $null
  $resendKey = $null
  $adminKey = $null
  Pop-Location
}
