# Run from PowerShell 7. No secrets are passed as command-line arguments.
param([switch]$ConfigureOnly,[switch]$IsolatedTest)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
$root=Join-Path $repo 'DeliveryApp'
$project=Join-Path $root 'DeliveryApp.csproj'
$secretId=([xml](Get-Content $project -Raw)).Project.PropertyGroup.UserSecretsId
$path=Join-Path $env:APPDATA "Microsoft/UserSecrets/$secretId/secrets.json"
$settings=Get-Content $path -Raw|ConvertFrom-Json
$key=$settings.'Stripe:SecretKey'
if (!$key) { $key=$settings.Stripe.SecretKey }
if ($key -cnotmatch '^sk_test_[A-Za-z0-9]+$') { throw 'A Stripe sandbox key is required.' }
$cli=Join-Path $repo 'Local/Tools/stripe-tools/stripe.exe'
if (!(Test-Path $cli)) { $cli=(Get-Command stripe.exe -CommandType Application).Source }
function Start-DeliveryListener([bool]$configure) {
    $start=[Diagnostics.ProcessStartInfo]::new($cli)
    $start.UseShellExecute=$false
    $start.CreateNoWindow=$true
    $start.RedirectStandardOutput=$true
    $start.RedirectStandardError=$true
    $start.Environment['STRIPE_API_KEY']=$key
    $start.Environment['STRIPE_DEVICE_NAME']='delivery-app-local'
    $start.Environment['STRIPE_CLI_TELEMETRY_OPTOUT']='1'
    $start.Arguments='listen --skip-update --events checkout.session.completed --forward-to http://localhost:52847/stripe/webhook'
    if ($IsolatedTest) { $start.Arguments=$start.Arguments.Replace('localhost:52847','localhost:52848') }
    if ($configure) { $start.Arguments+=' --print-secret' }
    $process=[Diagnostics.Process]::Start($start)

    try {
        if ($configure) {
            $errors=$process.StandardError.ReadToEndAsync()
            $result=$process.StandardOutput.ReadToEndAsync()
            if (!$process.WaitForExit(45000) -or $process.ExitCode -ne 0) { throw 'Stripe CLI could not connect to the sandbox.' }
            $secret=$result.Result.Trim()
            if ($secret -cnotmatch '^whsec_[A-Za-z0-9_]+$') { throw 'No valid signing secret was returned.' }
            if ($settings.'Stripe:WebhookSecret' -cne $secret) {
                @{Stripe=@{WebhookSecret=$secret}} | ConvertTo-Json -Compress | dotnet user-secrets set --project $project | Out-Null
                if ($LASTEXITCODE) { throw 'Could not save the local webhook secret.' }
            }
            Write-Output 'RouteFlow webhook signing configured.'
            return
        }
        Write-Output "RouteFlow listener PID $($process.Id). Press Ctrl+C to stop."
        # Drain both streams. Stripe's raw readiness message includes the signing secret.
        $streams=@($process.StandardOutput,$process.StandardError)
        $reads=@($streams[0].ReadLineAsync(),$streams[1].ReadLineAsync())
        while (!$process.HasExited) {
            for ($i=0;$i -lt 2;$i++) {
                if (!$reads[$i].IsCompleted) { continue }
                $line=$reads[$i].Result
                if ($null -eq $line) { continue }
                if ($line -match 'Ready!') { Write-Output 'Stripe sandbox listener ready.' }
                if ($line -match '\[(\d{3})\].*stripe/webhook') { Write-Output "Webhook HTTP $($Matches[1])" }
                $reads[$i]=$streams[$i].ReadLineAsync()
            }
            Start-Sleep -Milliseconds 150
        }
        if ($process.ExitCode -ne 0) { throw 'Stripe forwarding stopped. Check connectivity.' }
    } finally {
        if (!$process.HasExited) { $process.Kill();$process.WaitForExit() }
        $process.Dispose()
    }
}
Start-DeliveryListener $true
if (!$ConfigureOnly) { Start-DeliveryListener $false }
