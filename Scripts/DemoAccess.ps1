# Local demonstration only. Windows protects each credential for its creating user.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form = New-Object Windows.Forms.Form
$form.Text = 'RouteFlow - local demo access'
$form.ClientSize = New-Object Drawing.Size(455,240)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$info = New-Object Windows.Forms.Label
$info.SetBounds(16,15,425,44)
$info.Text = 'Choose a demo password to copy. Paste it into the local sign-in form. Clipboard history may retain copied values.'
$form.Controls.Add($info)
$index = 0
foreach ($role in 'Admin','Client','Driver') {
    $path = Join-Path (Join-Path (Split-Path $PSScriptRoot -Parent) 'Local') "$role.local.xml"
    if (!(Test-Path -LiteralPath $path)) { continue }
    $account = Import-Clixml -LiteralPath $path
    $button = New-Object Windows.Forms.Button
    $button.Text = "Copy password for " + $account.UserName
    $button.Tag = $account
    $button.SetBounds(16,(60 + 42*$index),423,36)
    $button.Add_Click({
        $script:copied = $this.Tag.GetNetworkCredential().Password
        [Windows.Forms.Clipboard]::SetText($script:copied)
        $info.Text = 'Copied. Paste into the local sign-in form before closing this window.'
    })
    $form.Controls.Add($button)
    $index++
}
if ($index -eq 0) { $info.Text = 'No local credentials found. Follow the setup steps in README.md.' }
$form.Add_FormClosed({
    if ($script:copied -and [Windows.Forms.Clipboard]::GetText() -ceq $script:copied) {
        [Windows.Forms.Clipboard]::Clear()
    }
    $script:copied = $null
})
[void]$form.ShowDialog()
$form.Dispose()
