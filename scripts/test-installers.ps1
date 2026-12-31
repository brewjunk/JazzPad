# Installs JazzPad, looks at everything the installer promises, uninstalls it and looks for leftovers.
# Only for a machine that is thrown away: it changes default programs and needs administrator rights.
#   $env:JAZZPAD_TEST_MACHINE = '1'; scripts\test-installers.ps1 <installer> <built defaults_seam test>
param([Parameter(Mandatory)][string]$Installer, [Parameter(Mandatory)][string]$DefaultsTest)
$ErrorActionPreference = 'Stop'
if ($env:JAZZPAD_TEST_MACHINE -ne '1') { throw 'Only for a test machine.' }

$script:failures = 0
function Assert-That([string]$What, [bool]$Holds, $Detail = '') {
  if ($Holds) { Write-Host "ok     $What" } else { $script:failures++; Write-Host "FAILED $What  $Detail" }
}
function Wait-Until([scriptblock]$Condition, [int]$Seconds = 30) {
  $end = (Get-Date).AddSeconds($Seconds)
  do { if (& $Condition) { return $true }; Start-Sleep -Milliseconds 300 } while ((Get-Date) -lt $end)
  return $false
}
# Nothing if the key does not exist. The value without a name is the default one.
function Get-Value([string]$Key, [string]$Name = '') {
  $found = Get-Item -LiteralPath "Registry::$Key" -ErrorAction Ignore
  if ($found) { $found.GetValue($Name) }
}
function Find-Traces {
  foreach ($root in 'HKCU\Software\Classes', 'HKLM\Software\Classes', 'HKCU\Software\JazzPad', 'HKLM\Software\JazzPad',
      'HKCU\Software\RegisteredApplications', 'HKLM\Software\RegisteredApplications') {
    # Windows itself notes the names of programs that ran in MuiCache.
    cmd /c "reg query $root /s /f jazzpad 2>nul" | Where-Object { $_ -match 'jazzpad' -and $_ -notmatch 'MuiCache|FriendlyAppName|ApplicationCompany' }
  }
}
function Get-Window { Get-Process jazzpad -ErrorAction Ignore | Where-Object MainWindowTitle | Select-Object -First 1 }
function Close-JazzPad {
  Get-Process jazzpad -ErrorAction Ignore | Stop-Process -Force
  [void](Wait-Until { -not (Get-Process jazzpad -ErrorAction Ignore) })
}

$isMsi = $Installer -like '*.msi'
$hive = if ($isMsi) { 'HKLM' } else { 'HKCU' }
$folder = if ($isMsi) { "$env:ProgramFiles\JazzPad" } else { "$env:LOCALAPPDATA\JazzPad" }
$app = "$folder\jazzpad.exe"
$untouched = '.bat', '.cmd', '.vbs', '.reg', '.md', '.html', '.svg', '.txt', '.xml', '.js'
$before = @{}; foreach ($type in $untouched) { $before[$type] = Get-Value "HKEY_CLASSES_ROOT\$type" }
Assert-That 'the machine has no JazzPad yet' (-not (Find-Traces))
# One type that has a program already, which uninstalling must bring back.
[void](New-Item 'HKCU:\Software\Classes\.lua' -Force -Value 'txtfile')

# What the .exe leaves behind: the folder of one user, where an installation for everyone must not go.
$left = 'HKCU:\Software\JazzPad\JazzPad'
if ($isMsi) { [void](New-Item $left -Force -Value "$env:LOCALAPPDATA\JazzPad") }

$install = if ($isMsi) { Start-Process msiexec -ArgumentList '/i', "`"$Installer`"", '/qn', '/l*v', 'install.log' -Wait -PassThru }
  else { Start-Process $Installer -ArgumentList '/S' -Wait -PassThru }
Assert-That 'installs' ($install.ExitCode -eq 0) $install.ExitCode
Assert-That 'the program is there' (Test-Path $app)
if ($isMsi) {
  Assert-That 'not in the folder of one user' (-not (Test-Path "$env:LOCALAPPDATA\JazzPad"))
  Remove-Item 'HKCU:\Software\JazzPad' -Recurse
}
$menus = "$env:APPDATA\Microsoft\Windows\Start Menu", "$env:ProgramData\Microsoft\Windows\Start Menu"
Assert-That 'is in the Start menu' ([bool](Get-ChildItem $menus -Recurse -Filter 'JazzPad.lnk' -ErrorAction Ignore))
foreach ($kind in 'txt', 'log', 'code') {
  $icon = (Get-Value "$hive\Software\Classes\JazzPad.$kind\DefaultIcon") -replace ',0$'
  Assert-That "has the $kind icon" ($icon -and (Test-Path $icon)) $icon
  $command = Get-Value "$hive\Software\Classes\JazzPad.$kind\shell\open\command"
  Assert-That "opens $kind files with the program" ($command -eq "`"$app`" `"%1`"") $command
}
$types = (Get-Item -LiteralPath "Registry::$hive\Software\JazzPad\Capabilities\FileAssociations").Property
Assert-That 'offers 39 types in Windows settings' ($types.Count -eq 39) $types.Count
foreach ($type in $untouched) { Assert-That "leaves $type alone" ((Get-Value "HKEY_CLASSES_ROOT\$type") -eq $before[$type]) }

$work = New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "installed $PID")
$new = Get-Value "$hive\Software\Classes\.jazzpad\ShellNew" 'Command'
Assert-That 'is in the New menu' ($new -eq "`"$app`" --new `"%1`"") $new
Start-Process $app -ArgumentList '--new', "`"$work\New JazzPad File.jazzpad`""
Assert-That 'creates a new file' (Wait-Until { Test-Path "$work\Untitled" })
Assert-That 'opens its window' (Wait-Until { (Get-Window).MainWindowTitle -like 'Untitled*JazzPad' } 60) (Get-Window).MainWindowTitle

& $DefaultsTest --ignored --exact an_installed_jazzpad_becomes_the_default --nocapture | Out-Host
Assert-That '"Make default" works' ($LASTEXITCODE -eq 0)
Set-Content "$work\double click.toml" 'a = 1'
Start-Process "$work\double click.toml"
Assert-That 'a double-click opens the file' (Wait-Until { (Get-Window).MainWindowTitle -like 'double click.toml*' }) (Get-Window).MainWindowTitle
Assert-That 'in the same window' (@(Get-Process jazzpad).Count -eq 1)
Close-JazzPad

if ($isMsi) {
  $remove = Start-Process msiexec -ArgumentList '/x', "`"$Installer`"", '/qn', '/l*v', 'uninstall.log' -Wait -PassThru
  Assert-That 'uninstalls' ($remove.ExitCode -eq 0) $remove.ExitCode
} else { Start-Process "$folder\uninstall.exe" -ArgumentList '/S' -Wait }
Assert-That 'the program is gone' (Wait-Until { -not (Test-Path $folder) }) (Get-ChildItem $folder -ErrorAction Ignore)
[void](Wait-Until { -not (Find-Traces) } 10)
Assert-That 'the registry is clean' (-not (Find-Traces)) ((Find-Traces) -join "`n")
Assert-That 'the earlier program is back' ((Get-Value 'HKCU\Software\Classes\.lua') -eq 'txtfile') (Get-Value 'HKCU\Software\Classes\.lua')
foreach ($type in $untouched) { Assert-That "$type is as before" ((Get-Value "HKEY_CLASSES_ROOT\$type") -eq $before[$type]) }
Assert-That 'the files of the user are still there' (Test-Path "$work\double click.toml")

Write-Host "`n$script:failures failed"
exit [int]($script:failures -gt 0)
