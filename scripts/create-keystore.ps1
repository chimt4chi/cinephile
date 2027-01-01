# Creates the release signing key (once) and the values to store as GitHub secrets.
#   powershell -ExecutionPolicy Bypass -File scripts/create-keystore.ps1
#
# Every Cinephile release must be signed with this key. If it is lost, installed apps can no
# longer update in place (users would have to uninstall first). Back it up somewhere safe.
$ErrorActionPreference = "Stop"

$keystore = "android\app\cinephile-release.keystore"
$propsFile = "android\keystore.properties"
$secretsFile = "keystore-secrets.txt"
$alias = "cinephile"

if (Test-Path $keystore) {
    Write-Error "$keystore already exists. Refusing to overwrite the release key."
}

$keytool = "keytool"
if ($env:JAVA_HOME -and (Test-Path "$env:JAVA_HOME\bin\keytool.exe")) { $keytool = "$env:JAVA_HOME\bin\keytool.exe" }
else {
    $jdk = Get-ChildItem "C:\Program Files\Microsoft" -Directory -Filter "jdk-21*" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($jdk) { $keytool = Join-Path $jdk.FullName "bin\keytool.exe" }
}

# 32 random URL-safe characters; PKCS12 uses the same password for the store and the key
$bytes = New-Object byte[] 24
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$password = [Convert]::ToBase64String($bytes).Replace('+', 'A').Replace('/', 'B').Replace('=', '')

& $keytool -genkeypair -v -storetype PKCS12 -keystore $keystore -alias $alias `
    -keyalg RSA -keysize 4096 -validity 10000 `
    -storepass $password -keypass $password `
    -dname "CN=Cinephile, O=Cinephile, C=IN" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "keytool failed" }

Set-Content -Path $propsFile -Encoding ASCII -Value @"
storeFile=cinephile-release.keystore
storePassword=$password
keyAlias=$alias
keyPassword=$password
"@

$base64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path $keystore)))
$certLine = (& $keytool -list -v -keystore $keystore -storepass $password -alias $alias | Select-String "SHA256:").Line
$certSha = ($certLine -replace '.*SHA256:\s*', '' -replace ':', '').Trim().ToLower()

Set-Content -Path $secretsFile -Encoding ASCII -Value @"
Add these at GitHub > chimt4chi/cinephile-app > Settings > Secrets and variables > Actions.

Secrets (Repository secrets):
  CINEPHILE_KEYSTORE_BASE64 = (the long line below)
  CINEPHILE_KEYSTORE_PASSWORD = $password
  CINEPHILE_KEY_ALIAS = $alias
  CINEPHILE_KEY_PASSWORD = $password

Variable (Variables tab, optional but recommended):
  CINEPHILE_CERT_SHA256 = $certSha

CINEPHILE_KEYSTORE_BASE64:
$base64

Delete this file once the secrets are saved. Keep a backup of $keystore and the password.
"@

Write-Host "Created $keystore and $propsFile (both gitignored)."
Write-Host "GitHub secret values written to $secretsFile (gitignored). Delete it after adding the secrets."
Write-Host "Certificate SHA-256: $certSha"
