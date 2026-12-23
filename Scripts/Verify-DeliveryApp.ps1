# Verify the DeliveryApp project without changing database records.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$projectDirectory = Join-Path (Split-Path $PSScriptRoot -Parent) 'DeliveryApp'
$projectFile = Join-Path $projectDirectory 'DeliveryApp.csproj'
$solutionFile = Join-Path $projectDirectory 'DeliveryApp.sln'
if (!(Test-Path -LiteralPath $projectFile) -or !(Test-Path -LiteralPath $solutionFile)) {
    throw 'DeliveryApp solution or project file is missing.'
}
$dotnet = Get-Command dotnet -CommandType Application -ErrorAction Stop
[xml]$project = Get-Content -LiteralPath $projectFile -Raw
$framework = [string]$project.Project.PropertyGroup.TargetFramework
if ($project.Project.Sdk -ne 'Microsoft.NET.Sdk.Web' -or $framework -notmatch '^net(\d+\.\d+)$') {
    throw 'Expected an ASP.NET Core web project with one .NET target framework.'
}
$runtime = [regex]::Escape($Matches[1])
$runtimes = & $dotnet.Source --list-runtimes
if (!($runtimes -match "^Microsoft.AspNetCore.App $runtime\.")) {
    throw "Install the ASP.NET Core $($Matches[1]) runtime before running DeliveryApp."
}
Write-Host "DeliveryApp: ASP.NET Core web project ($framework)"
$previousEnvironment = $env:ASPNETCORE_ENVIRONMENT
$server = $null
$listener = $null
$log = [IO.Path]::GetTempFileName()
$errorLog = [IO.Path]::GetTempFileName()
Push-Location -LiteralPath $projectDirectory
try {
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    & $dotnet.Source restore $solutionFile
    if ($LASTEXITCODE -ne 0) { throw 'Package restore failed.' }
    & $dotnet.Source build $solutionFile --no-restore --configuration Debug
    if ($LASTEXITCODE -ne 0) { throw 'Solution build failed.' }
    $assembly = Join-Path $projectDirectory "bin\Debug\$framework\DeliveryApp.dll"
    & $dotnet.Source $assembly --verify-database
    if ($LASTEXITCODE -ne 0) { throw 'Database verification failed. See README.md for setup.' }

    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = $listener.LocalEndpoint.Port
    $listener.Stop()
    $url = "http://127.0.0.1:$port"
    $server = Start-Process -FilePath $dotnet.Source -ArgumentList @('"' + $assembly + '"', '--urls', $url) -WorkingDirectory $projectDirectory -WindowStyle Hidden -PassThru -RedirectStandardOutput $log -RedirectStandardError $errorLog
    $response = $null
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        if ($server.HasExited) { throw 'The application exited during startup.' }
        try {
            $response = Invoke-WebRequest -Uri "$url/Account/Login" -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200) { break }
        } catch { Start-Sleep -Milliseconds 500 }
    }
    if (!$response -or $response.StatusCode -ne 200 -or $response.Content -notmatch 'RouteFlow' -or $response.Content -notmatch 'name="Email"') {
        throw 'The login page did not return the expected application content.'
    }
    Write-Host 'PASS: restore, build, SQL connectivity, migrations and website HTTP 200.' -ForegroundColor Green
}
finally {
    if ($listener) { $listener.Stop() }
    if ($server -and !$server.HasExited) { Stop-Process -Id $server.Id -Force; $server.WaitForExit() }
    Remove-Item -LiteralPath $log, $errorLog -ErrorAction SilentlyContinue
    $env:ASPNETCORE_ENVIRONMENT = $previousEnvironment
    Pop-Location
}
