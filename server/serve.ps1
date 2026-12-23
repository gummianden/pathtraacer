# A small web server for this folder. It answers only this computer, and sends nothing anywhere.
param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sep = [IO.Path]::DirectorySeparatorChar
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.json'='application/json'; '.jpg'='image/jpeg'; '.png'='image/png'; '.woff2'='font/woff2'; '.wasm'='application/wasm'; '.md'='text/plain; charset=utf-8'; '.txt'='text/plain; charset=utf-8' }
$listener = $null
foreach ($port in 8420..8429) {
  $try = New-Object System.Net.HttpListener
  $try.Prefixes.Add("http://localhost:$port/")
  try { $try.Start(); $listener = $try; break } catch { $try.Close() }
}
if ($null -eq $listener) { Write-Host 'Ports 8420 to 8429 are all in use. Close another copy of the studio and try again.'; exit 1 }
$url = "http://localhost:$port/"
Write-Host "The studio is running at $url"
Write-Host 'Keep this window open while you work. Close it to stop.'
if (-not $NoBrowser) { Start-Process $url }
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
    $hidden = @($rel -split '[\\/]' | Where-Object { $_.StartsWith('.') }).Count -gt 0
    $known = @('localhost', '127.0.0.1') -contains $ctx.Request.Url.Host
    if ($known -and -not $hidden -and $file.StartsWith($root + $sep) -and [IO.File]::Exists($file)) {
      $ext = [IO.Path]::GetExtension($file).ToLowerInvariant()
      if ($types.ContainsKey($ext)) { $res.ContentType = $types[$ext] } else { $res.ContentType = 'application/octet-stream' }
      $res.Headers.Add('Cache-Control', 'no-cache')
      $res.Headers.Add('X-Content-Type-Options', 'nosniff')
      $res.Headers.Add('X-Frame-Options', 'DENY')
      $bytes = [IO.File]::ReadAllBytes($file)
      $res.ContentLength64 = $bytes.Length
      if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
    } else { $res.StatusCode = 404 }
  } catch { } finally { try { $res.Close() } catch { } }
}
