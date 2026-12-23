param(
    [string]$Owner = '',
    [string]$Repository = 'ai-sense'
)
$ErrorActionPreference = 'Stop'
if ($Repository -notmatch '^[A-Za-z0-9_.-]+$' -or ($Owner -and $Owner -notmatch '^[A-Za-z0-9-]+$')) { throw 'Invalid GitHub owner or repository name.' }
$projectPath = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Push-Location -LiteralPath $projectPath
try {
    $githubUserLogin = gh api user --jq .login
    if ($LASTEXITCODE -ne 0 -or -not $githubUserLogin) { throw 'GitHub authentication/network access is unavailable. Run gh auth login, then retry from a network-enabled terminal.' }
    if (-not $Owner) { $Owner = $githubUserLogin.Trim() }
    $fullName = "$Owner/$Repository"
    node --test tests/core.test.mjs tests/api.test.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Tests failed.' }
    node scripts/build-offline-demo.mjs --pages
    if ($LASTEXITCODE -ne 0) { throw 'Pages build failed.' }
    $pending = git status --porcelain
    if ($LASTEXITCODE -ne 0 -or $pending) { throw 'Commit the prepared source and Pages output before publication.' }
    $remoteUrl = git remote get-url origin 2>$null
    $hasRemote = $LASTEXITCODE -eq 0
    if ($hasRemote -and $remoteUrl -notin @("https://github.com/$fullName.git", "https://github.com/$fullName", "git@github.com:$fullName.git")) { throw 'The existing origin points to a different repository. No remote has been changed.' }
    $repoInfo = gh api "repos/$fullName" 2>$null
    if ($LASTEXITCODE -ne 0) {
        gh repo create $fullName --public --description 'AI Sense: breath research platform and synthetic-data demonstration'
        if ($LASTEXITCODE -ne 0) { throw 'Repository creation failed. Check authentication, network and owner permissions.' }
    } else {
        $repositoryMetadata = $repoInfo | ConvertFrom-Json
        if ($repositoryMetadata.private) { throw 'A private repository with this name already exists. Its visibility was not changed.' }
    }
    if (-not $hasRemote) {
        git remote add origin "https://github.com/$fullName.git"
        if ($LASTEXITCODE -ne 0) { throw 'Could not add origin.' }
    }
    git push -u origin main
    if ($LASTEXITCODE -ne 0) { throw 'Push failed; no force push was attempted.' }
    $pagesConfiguration = Join-Path ([IO.Path]::GetTempPath()) ('ai-sense-pages-' + [guid]::NewGuid().ToString('N') + '.json')
    try {
        '{"build_type":"legacy","source":{"branch":"main","path":"/docs"}}' | Set-Content -LiteralPath $pagesConfiguration -Encoding utf8
        gh api "repos/$fullName/pages" --silent 2>$null
        $verb = if ($LASTEXITCODE -eq 0) { 'PUT' } else { 'POST' }
        gh api --method $verb "repos/$fullName/pages" --input $pagesConfiguration
        if ($LASTEXITCODE -ne 0) { throw 'Code was pushed, but GitHub Pages configuration failed.' }
        Write-Output "Repository: https://github.com/$fullName"
        Write-Output 'Pages configuration saved. Check Settings > Pages or the pages-build-deployment workflow for the confirmed live URL.'
    } finally {
        if (Test-Path -LiteralPath $pagesConfiguration) { Remove-Item -LiteralPath $pagesConfiguration }
    }
} finally {
    Pop-Location
}
