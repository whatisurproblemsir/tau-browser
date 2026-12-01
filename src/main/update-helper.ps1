# Tau update helper. Runs hidden while Tau is closed for a silent update:
# shows a small progress window, waits for the installer, then starts Tau again.
# Inputs (environment): TAU_PID, TAU_EXE, TAU_INSTALLER, TAU_INSTDIR, TAU_EXPECTED_BYTES, TAU_LANG
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase

$ko = $env:TAU_LANG -eq 'ko'
$T = @{
  title   = $(if ($ko) { 'Tau 업데이트 설치 중' } else { 'Installing Tau update' })
  closing = $(if ($ko) { 'Tau를 닫는 중' } else { 'Closing Tau' })
  install = $(if ($ko) { '완료되면 Tau가 다시 열립니다' } else { 'Tau will reopen when it''s done' })
  done    = $(if ($ko) { 'Tau를 다시 여는 중' } else { 'Reopening Tau' })
}

[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        Topmost="True" ShowInTaskbar="True" ResizeMode="NoResize"
        Width="360" Height="118" Title="Tau" WindowStartupLocation="Manual">
  <Border CornerRadius="14" Background="#F2161619" BorderBrush="#22FFFFFF" BorderThickness="1" Margin="8">
    <Border.Effect><DropShadowEffect BlurRadius="22" ShadowDepth="4" Opacity="0.45" Color="#000000"/></Border.Effect>
    <Grid Margin="20,16,20,16">
      <Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/><RowDefinition Height="*"/></Grid.RowDefinitions>
      <Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
      <TextBlock x:Name="Title" Grid.Row="0" Grid.Column="0" Foreground="#F4F4F5" FontFamily="Segoe UI Variable Display, Segoe UI" FontSize="14" FontWeight="SemiBold"/>
      <TextBlock x:Name="Pct" Grid.Row="0" Grid.Column="1" Foreground="#F4F4F5" FontFamily="Segoe UI Variable Display, Segoe UI" FontSize="14" FontWeight="SemiBold" Text="0%"/>
      <TextBlock x:Name="Sub" Grid.Row="1" Grid.ColumnSpan="2" Margin="0,3,0,0" Foreground="#A1A1AA" FontFamily="Segoe UI Variable Text, Segoe UI" FontSize="12"/>
      <Grid Grid.Row="2" Grid.ColumnSpan="2" VerticalAlignment="Bottom" Height="4">
        <Border CornerRadius="2" Background="#2A2A31"/>
        <Border x:Name="Bar" CornerRadius="2" HorizontalAlignment="Left" Width="0">
          <Border.Background>
            <LinearGradientBrush StartPoint="0,0" EndPoint="1,0">
              <GradientStop Color="#A78BFA" Offset="0"/><GradientStop Color="#818CF8" Offset="1"/>
            </LinearGradientBrush>
          </Border.Background>
        </Border>
      </Grid>
    </Grid>
  </Border>
</Window>
"@

$win = [Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$titleEl = $win.FindName('Title'); $pctEl = $win.FindName('Pct'); $subEl = $win.FindName('Sub'); $bar = $win.FindName('Bar')
$titleEl.Text = $T.title; $subEl.Text = $T.closing
$area = [System.Windows.SystemParameters]::WorkArea
$win.Left = $area.Left + ($area.Width - $win.Width) / 2
$win.Top = $area.Bottom - $win.Height - 28

$expected = [double]($env:TAU_EXPECTED_BYTES -as [double]); if (-not $expected -or $expected -lt 1) { $expected = 300MB }
$start = Get-Date
$state = @{ phase = 'closing'; shown = 0.0; target = 0.0; sawDrop = $false; sawInstaller = $false; installStart = $null; finishAt = $null; launched = $false; cachedBytes = 0.0; lastBytesAt = [DateTime]::MinValue }

function DirBytes {
  if (-not $env:TAU_INSTDIR -or -not (Test-Path $env:TAU_INSTDIR)) { return 0 }
  $now = Get-Date
  if (($now - $state.lastBytesAt).TotalSeconds -lt 1.5 -and $state.cachedBytes -gt 0) { return $state.cachedBytes }
  $s = (Get-ChildItem -LiteralPath $env:TAU_INSTDIR -Recurse -File -Force | Measure-Object -Property Length -Sum).Sum
  $state.lastBytesAt = $now
  $state.cachedBytes = if ($s) { [double]$s } else { 0.0 }
  return $state.cachedBytes
}
function InstallerRunning {
  if ($env:TAU_INSTALLER -and (Get-Process -Name $env:TAU_INSTALLER -ErrorAction SilentlyContinue)) { return $true }
  if (Get-Process -Name 'Tau-Setup*' -ErrorAction SilentlyContinue) { return $true }
  return $false
}

$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(250)
$timer.Add_Tick({
  $now = Get-Date
  switch ($state.phase) {
    'closing' {
      $state.target = [Math]::Min(5, ($now - $start).TotalSeconds * 2)
      if (-not (Get-Process -Id ([int]$env:TAU_PID) -ErrorAction SilentlyContinue)) { $state.phase = 'install'; $state.installStart = $now; $subEl.Text = $T.install }
      elseif (($now - $start).TotalSeconds -gt 60) { $state.phase = 'install'; $state.installStart = $now; $subEl.Text = $T.install }
    }
    'install' {
      $elapsed = ($now - $state.installStart).TotalSeconds
      $bytes = DirBytes
      $running = InstallerRunning
      if ($running) { $state.sawInstaller = $true }
      if (-not $state.sawDrop -and $bytes -lt $expected * 0.3) { $state.sawDrop = $true }
      # Real signal: old files are removed, then new ones written. Fallback: time.
      $timeEst = 5 + 85 * (1 - [Math]::Exp(-$elapsed / 12))
      if ($state.sawDrop) { $est = [Math]::Max(8 + 87 * [Math]::Min(1, $bytes / $expected), $timeEst * 0.5) } else { $est = $timeEst }
      $state.target = [Math]::Max($state.target, [Math]::Min(95, $est))
      if (($state.sawInstaller -and -not $running) -or ($elapsed -gt 12 -and -not $running) -or ($elapsed -gt 300)) {
        $state.phase = 'done'; $state.finishAt = $now; $state.target = 100; $subEl.Text = $T.done
      }
    }
    'done' {
      if (-not $state.launched -and $state.shown -ge 99.5) {
        if ((Test-Path -LiteralPath $env:TAU_EXE) -and -not (InstallerRunning)) {
          $state.launched = $true
          if (-not (Get-Process -Name 'Tau' -ErrorAction SilentlyContinue)) { Start-Process -FilePath $env:TAU_EXE }
        }
      }
      if ($state.launched -and ($now - $state.finishAt).TotalSeconds -gt 1.6) { $timer.Stop(); $win.Close() }
    }
  }
  # Ease the shown value toward the target so the bar moves smoothly.
  $state.shown = $state.shown + ($state.target - $state.shown) * 0.35
  if ($state.target -ge 100 -and $state.shown -gt 99.4) { $state.shown = 100 }
  $p = [Math]::Floor($state.shown)
  $pctEl.Text = "$p%"
  $track = $bar.Parent.ActualWidth
  if ($track -gt 0) { $bar.Width = $track * $state.shown / 100 }
})

$win.Add_Loaded({ $timer.Start() })
[void]$win.ShowDialog()
if ($env:TAU_HELPER_FILE -and (Test-Path -LiteralPath $env:TAU_HELPER_FILE)) {
  Remove-Item -LiteralPath $env:TAU_HELPER_FILE -Force -ErrorAction SilentlyContinue
}
