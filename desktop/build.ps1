param([switch]$Check,[switch]$LoginCheck,[switch]$Personal)
if (($Check -and $LoginCheck) -or ($Personal -and ($Check -or $LoginCheck))) {throw 'Build each variant separately.'}
$ErrorActionPreference = 'Stop'
$root=Split-Path -Parent $PSScriptRoot
$pkg=Join-Path $PSScriptRoot 'packages'
$folder=if($Check){'desktop\check'}elseif($LoginCheck){'desktop\login-check'}elseif($Personal){'准点选课-个人版'}else{'准点选课-统一认证版'}
$out=Join-Path $root $folder
$assets=Join-Path $out 'assets'
New-Item -ItemType Directory -Force -Path $pkg,$assets | Out-Null
$source=Join-Path $pkg 'WebView2.nupkg'
if (!(Test-Path -LiteralPath $source)) {
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile $source
}
if ((Get-FileHash $source).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') { throw 'Unexpected WebView2 package hash' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead($source)
try {
    foreach ($name in 'lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt') {
        $entry=$zip.GetEntry($name)
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $out $entry.Name),$true)
    }
} finally { $zip.Dispose() }
foreach($file in 'manifest.json','demo.html','demo.js','popup.html','engine.js','queue.js','worker.js','exchange.js','panel.js') {
    Copy-Item -LiteralPath (Join-Path $root "extension\$file") -Destination $assets -Force
}
$flags=@('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/r:System.Windows.Forms.dll','/r:System.Drawing.dll',"/r:$out\Microsoft.Web.WebView2.Core.dll","/r:$out\Microsoft.Web.WebView2.WinForms.dll","/out:$out\准点选课.exe")
$utf8=[Text.UTF8Encoding]::new($false)
$flags+=@('/r:System.Security.dll','/r:System.Web.Extensions.dll',"/resource:$PSScriptRoot\login-form.js,LoginForm.js")
if($Personal){$flags+='/define:PERSONAL'}
if($LoginCheck){$flags+='/define:LOGIN_CHECK'}
$panel=Join-Path $assets 'panel.js'
$code="const desktopPicker=true;"+[Environment]::NewLine+[IO.File]::ReadAllText($panel)
if($Personal) {
    $preset=Join-Path $PSScriptRoot 'personal'
    $code=[IO.File]::ReadAllText((Join-Path $preset 'plan.js'))+[Environment]::NewLine+$code
    $demo=Join-Path $assets 'demo.js'
    $data=[IO.File]::ReadAllText((Join-Path $preset 'courses.js'))
    [IO.File]::WriteAllText($demo,$data+[Environment]::NewLine+[IO.File]::ReadAllText($demo),$utf8)
}
$code=$code.Replace('  document.body.append(host);',"  document.body.append(host);"+[Environment]::NewLine+"  open.click();")
if($Check) {
    $flags+='/define:CHECK'
    $manifest=Join-Path $assets 'manifest.json'
    $json=Get-Content -LiteralPath $manifest -Raw -Encoding utf8 | ConvertFrom-Json
    $json.content_scripts[0].matches=@('https://course-sandbox.test/test.html')
    [IO.File]::WriteAllText($manifest,($json | ConvertTo-Json -Depth 9),$utf8)
    $html=[IO.File]::ReadAllText((Join-Path $assets 'demo.html')) -replace '<script src="(engine|queue|exchange|panel).js"></script>',''
    [IO.File]::WriteAllText((Join-Path $assets 'test.html'),$html,$utf8)
    $test=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'check.js'))
    $code=$code.Replace('  queue.restore().then(()=>{','  queue.restore().then(()=>{'+$test+[Environment]::NewLine)
}
[IO.File]::WriteAllText($panel,$code,$utf8)
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" @flags "$PSScriptRoot\CourseWindow.cs" "$PSScriptRoot\SavedLogin.cs"
if($LASTEXITCODE -ne 0){throw 'Compilation failed'}
if(!$Check -and !$LoginCheck) {
    $docs=if($Personal){$preset}else{$PSScriptRoot}
    $archive=if($Personal){'USST-CoursePicker-Personal-Windows-x64.zip'}else{'USST-CoursePicker-Windows-x64.zip'}
    Copy-Item -LiteralPath (Join-Path $docs '使用说明.txt') -Destination $out -Force
    Compress-Archive -LiteralPath $out -DestinationPath (Join-Path $root $archive) -Force
}
Get-Item -LiteralPath (Join-Path $out '准点选课.exe') | Select-Object FullName,Length
