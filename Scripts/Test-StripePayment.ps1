# PowerShell 7. Run only with a synthetic unpaid order in the local demo database.
param([Parameter(Mandatory)][ValidateRange(1,2147483647)][int]$OrderId,[switch]$WebhookOnly)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
$root=Join-Path $repo 'DeliveryApp'
$server=$null
$test=$null
Push-Location $root
try {
    $url='http://localhost:52848'
    if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains 52848) {
        throw 'The isolated test port is already in use.'
    }
    $out=Join-Path $root 'obj/payment-run'
    dotnet build DeliveryApp.csproj --no-restore -c Release -o $out -p:UseAppHost=false -v:q
    if ($LASTEXITCODE) { throw 'Payment test build failed.' }
    $start=[Diagnostics.ProcessStartInfo]::new('dotnet')
    $start.UseShellExecute=$false
    $start.CreateNoWindow=$true
    $start.WorkingDirectory=$root
    $start.Environment['ASPNETCORE_ENVIRONMENT']='Development'
    $start.Environment['DOTNET_ENVIRONMENT']='Development'
    $start.Environment['ConnectionStrings__DefaultConnection']='Server=(localdb)\MSSQLLocalDB;Database=RouteFlowPortfolioPreview;Trusted_Connection=True;TrustServerCertificate=True'
    $start.Environment['Logging__LogLevel__Default']='None'
    $start.Arguments='"'+(Join-Path $out 'DeliveryApp.dll')+'" --urls '+$url
    $server=[Diagnostics.Process]::Start($start)
    $ready=$false
    for($i=0;$i -lt 25;$i++){
        if ($server.HasExited) { throw 'The isolated payment server exited.' }
        try {
            $ready=(Invoke-WebRequest "$url/Account/Login" -UseBasicParsing -TimeoutSec 4).StatusCode -eq 200
            if($ready){ break }
        } catch { Start-Sleep -Milliseconds 400 }
    }
    if (!$ready -or $server.HasExited) { throw 'Payment server unavailable.' }
    $node=[Diagnostics.ProcessStartInfo]::new('node','payment.cjs')
    $node.WorkingDirectory=Join-Path $repo 'Tests'
    $node.UseShellExecute=$false
    $node.Environment['ISOLATED_PAYMENT_TEST']='1'
    $node.Environment['DELIVERYAPP_TEST_URL']=$url
    $node.Environment['PAYMENT_ORDER']=[string]$OrderId
    $node.Environment['WEBHOOK_ONLY']=$WebhookOnly.IsPresent ? '1' : ''
    if (!$node.Environment['DEMO_Client']) {
        $node.Environment['DEMO_Client']=(Import-Clixml -LiteralPath (Join-Path $repo 'Local/Client.local.xml')).GetNetworkCredential().Password
    }
    $test=[Diagnostics.Process]::Start($node)
    if (!$test.WaitForExit(240000) -or $test.ExitCode -ne 0) { throw 'Payment browser check failed or timed out.' }
} finally {
    foreach ($child in @($test,$server)) {
        if ($null -ne $child) {
            if (!$child.HasExited) { $child.Kill($true); $child.WaitForExit() }
            $child.Dispose()
        }
    }
    Pop-Location
}
