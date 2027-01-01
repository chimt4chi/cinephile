# Bumps the version, tags it and pushes. GitHub Actions then builds, signs and publishes the
# release, and installed apps pick it up as an over-the-air update.
#   npm run release -- 1.2.0      (or: patch | minor | major)
param(
    [Parameter(Mandatory = $false)]
    [string]$Version = ""
)
$ErrorActionPreference = "Stop"

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne "main") { throw "Releases are cut from main (currently on '$branch')." }
if (git status --porcelain) { throw "Working tree has uncommitted changes. Commit or stash them first." }

git fetch origin main --tags --quiet
$behind = (git rev-list --count HEAD..origin/main).Trim()
if ($behind -ne "0") { throw "main is $behind commit(s) behind origin/main. Pull first." }

$current = (node -p "require('./package.json').version").Trim()
if (-not $Version) {
    Write-Host "Current version: $current"
    $Version = Read-Host "New version (e.g. 1.2.0, or patch / minor / major)"
}
if (-not $Version) { throw "A version is required." }
$Version = $Version.TrimStart('v')

# npm validates the version and refuses to go backwards or repeat the current one
npm version $Version --no-git-tag-version | Out-Null
if ($LASTEXITCODE -ne 0) { throw "npm version failed" }
$new = (node -p "require('./package.json').version").Trim()
$tag = "v$new"
if (git tag --list $tag) { throw "Tag $tag already exists." }

Write-Host "==> Checking the build before tagging..."
npm run lint
if ($LASTEXITCODE -ne 0) { git checkout -- package.json package-lock.json; throw "Lint failed" }
npm test
if ($LASTEXITCODE -ne 0) { git checkout -- package.json package-lock.json; throw "Tests failed" }

git add package.json package-lock.json
git commit -m "chore(release): $tag"
git tag -a $tag -m "Cinephile $tag"
git push origin main
git push origin $tag

Write-Host ""
Write-Host "==> $current -> $new pushed as $tag."
Write-Host "Follow the build: https://github.com/chimt4chi/cinephile-app/actions"
Write-Host "Release page:     https://github.com/chimt4chi/cinephile/releases/tag/$tag"
