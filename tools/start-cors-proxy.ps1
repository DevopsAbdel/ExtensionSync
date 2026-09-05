# Starts the ExtensionSync CORS proxy on http://localhost:8123 hidden in the
# background. Safe to run repeatedly: skipped when the port is already in use.
$ErrorActionPreference = 'SilentlyContinue'
$port = 8123
$node = 'C:\Program Files\nodejs\node.exe'
$script = Join-Path $PSScriptRoot 'cors-proxy-node.js'

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
try {
    $listener.Start()
}
catch {
    exit 0
}
finally {
    $listener.Stop()
}

Start-Process -FilePath $node -ArgumentList "`"$script`" $port" -WindowStyle Hidden