param($method,$log,$version='6000.3.30f1',$project='D:\games\sheep_shaver\_sandbox_v4\lts\smoke',[switch]$create)
$u="C:\Program Files\Unity\Hub\Editor\$version\Editor\Unity.exe"
$logDir='D:\games\sheep_shaver\_sandbox_v4\logs'
$sw=[Diagnostics.Stopwatch]::StartNew()
$a=@('-batchmode','-nographics','-quit','-logFile',"$logDir\$log.log")
if($create){$a+=@('-createProject',$project)}else{$a+=@('-projectPath',$project)}
if($method){$a+=@('-executeMethod',$method)}
$p=Start-Process $u -ArgumentList $a -Wait -PassThru
"exit=$($p.ExitCode) sec=$([int]$sw.Elapsed.TotalSeconds)"
