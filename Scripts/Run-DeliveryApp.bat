@echo off
setlocal
pushd "%~dp0..\DeliveryApp" || exit /b 1
where dotnet >nul 2>&1
if errorlevel 1 (
    echo Install the .NET SDK and ASP.NET Core runtime listed in README.md.
    popd
    exit /b 1
)
if not exist DeliveryApp.csproj (
    echo DeliveryApp.csproj was not found.
    popd
    exit /b 1
)
echo Building DeliveryApp...
dotnet build DeliveryApp.sln --configuration Debug
if errorlevel 1 (
    popd
    exit /b 1
)
echo Starting RouteFlow at http://localhost:52847/Account/Login
if /I not "%~1"=="--no-browser" start "" /b powershell.exe -NoProfile -NonInteractive -Command "$u='http://localhost:52847/Account/Login'; for($i=0;$i -lt 40;$i++){try{$r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 2; if($r.StatusCode -eq 200 -and $r.Content -match 'RouteFlow'){Start-Process $u; exit}}catch{}; Start-Sleep -Milliseconds 500}"
dotnet run --project DeliveryApp.csproj --no-build --launch-profile DeliveryApp
set "RESULT=%ERRORLEVEL%"
popd
exit /b %RESULT%
