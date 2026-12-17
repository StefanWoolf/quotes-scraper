$ErrorActionPreference = 'Stop'
$connection = [Net.Sockets.TcpClient]::new()
try {
    if (-not $connection.ConnectAsync('LAB_IPV4', 22).Wait(8000)) {
        throw 'SSH connection to the Multipass VM timed out.'
    }
    $stream = $connection.GetStream()
    $fromSsh = [Console]::OpenStandardInput()
    $toSsh = [Console]::OpenStandardOutput()
    $upload = $fromSsh.CopyToAsync($stream)
    $download = $stream.CopyToAsync($toSsh)
    $completed = [Threading.Tasks.Task]::WhenAny([Threading.Tasks.Task[]] @($upload, $download)).GetAwaiter().GetResult()
    [void] $completed.GetAwaiter().GetResult()
    if ($completed -eq $upload) {
        $connection.Client.Shutdown([Net.Sockets.SocketShutdown]::Send)
        [void] $download.GetAwaiter().GetResult()
    }
    $toSsh.Flush()
} finally {
    $connection.Dispose()
}
