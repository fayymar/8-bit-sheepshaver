param($method,$log,[switch]$noquit)
$u='C:\Program Files\Unity\Hub\Editor\6000.6.12f1\Editor\Unity.exe'
$sw=[Diagnostics.Stopwatch]::StartNew()
$a=@('-batchmode','-nographics','-quit','-projectPath','D:\games\sheep_shaver\_sandbox_v4\smoke','-executeMethod',$method,'-logFile',"D:\games\sheep_shaver\_sandbox_v4\logs\$log.log")
$p=Start-Process $u -ArgumentList $a -Wait -PassThru
"exit=$($p.ExitCode) sec=$([int]$sw.Elapsed.TotalSeconds)"
