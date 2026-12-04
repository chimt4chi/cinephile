$ErrorActionPreference = "Stop"

# Capacitor 8 needs Java 21
if (-not $env:JAVA_HOME -or ($env:JAVA_HOME -like "*17*")) {
    $jdk = Get-ChildItem "C:\Program Files\Microsoft" -Directory -Filter "jdk-21*" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($jdk) {
        $env:JAVA_HOME = $jdk.FullName
        Write-Host "Set JAVA_HOME to Java 21: $env:JAVA_HOME"
    }
}

Write-Host "==> Building web assets..."
npm run build
if ($LASTEXITCODE -ne 0) { throw "Web build failed" }

Write-Host "==> Syncing Capacitor with Android..."
npx cap sync android
if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed" }

Write-Host "==> Compiling Android APK with Gradle..."
Push-Location android
try {
    .\gradlew.bat assembleDebug
    if ($LASTEXITCODE -ne 0) {
        throw "Gradle build failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$sourceApk = "android\app\build\outputs\apk\debug\app-debug.apk"
if (Test-Path $sourceApk) {
    Copy-Item -Path $sourceApk -Destination "Cinephile.apk" -Force
    $sizeMb = [math]::Round(((Get-Item "Cinephile.apk").Length / 1MB), 2)
    Write-Host "==> Done: Cinephile.apk ($sizeMb MB). One APK for phones, tablets and Android TV."
} else {
    Write-Error "APK not found at: $sourceApk"
}
