param(
    [ValidateSet('Launch', 'Chain', 'Storage', 'Web', 'Check')]
    [string]$Mode = 'Launch',
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectDir

function Get-RpcResult($Method, $Parameters = @()) {
    $body = @{ jsonrpc = '2.0'; id = 1; method = $Method; params = @($Parameters) } |
        ConvertTo-Json -Depth 10 -Compress
    $response = Invoke-RestMethod -Uri 'http://127.0.0.1:8545' -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 3
    if ($response.error) { throw $response.error.message }
    return $response.result
}

function Test-Service($Name) {
    try {
        switch ($Name) {
            'Chain' { return (Get-RpcResult 'eth_chainId') -eq '0x539' }
            'Storage' {
                # Kubo can reject origin-less HTTP requests even when the node is ready.
                # Probe with the same allowed origin that the frontend uses.
                $version = Invoke-RestMethod -Uri 'http://127.0.0.1:5001/api/v0/version' -Method Post -Headers @{ Origin = 'http://localhost:8000' } -TimeoutSec 3
                return [bool]$version.Version
            }
            'Web' {
                $page = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:8000' -TimeoutSec 3
                return $page.Content -match '<title>VaultChain'
            }
        }
    } catch { return $false }
}

function Test-Port($Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $connection = $client.ConnectAsync('127.0.0.1', $Port)
        return ($connection.Wait(500) -and $client.Connected)
    } catch { return $false }
    finally { $client.Dispose() }
}

function Wait-Service($Name, $Seconds = 60) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-Service $Name) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "$Name did not become ready. Check its terminal for an error."
}

function Start-Terminal($Name) {
    # Visible windows are intentional: these are the three requested demo terminals.
    $arguments = '-NoLogo -NoProfile -NoExit -ExecutionPolicy Bypass -File "{0}" -Mode {1}' -f $PSCommandPath, $Name
    Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -WorkingDirectory $projectDir | Out-Null
}

function Invoke-Npm($Task) {
    & npm.cmd run $Task
    if ($LASTEXITCODE -ne 0) { throw "npm run $Task failed (exit $LASTEXITCODE)." }
}

try {
    $Host.UI.RawUI.WindowTitle = "VaultChain - $Mode"
    foreach ($command in @('node.exe', 'npm.cmd', 'ipfs.exe')) {
        if (-not (Get-Command $command -ErrorAction SilentlyContinue)) {
            throw "$command was not found. Install Node.js/npm and Kubo, then reopen the launcher."
        }
    }
    foreach ($dependency in @('ganache', 'ethers', 'solc', 'http-server')) {
        if (-not (Test-Path -LiteralPath "node_modules/$dependency/package.json")) {
            throw 'Dependencies are missing. Run npm.cmd install in the vaultchain folder first.'
        }
    }

    switch ($Mode) {
        'Check' {
            Write-Host 'Node.js, npm, IPFS and project dependencies are available.'
            foreach ($service in @('Chain', 'Storage', 'Web')) {
                Write-Host "${service} ready: $(Test-Service $service)"
            }
        }
        'Chain' { Invoke-Npm 'chain' }
        'Storage' {
            $repo = $env:IPFS_PATH
            if (-not $repo) { $repo = Join-Path $env:USERPROFILE '.ipfs' }
            $configPath = Join-Path $repo 'config'
            if (-not (Test-Path -LiteralPath $configPath)) {
                & ipfs.exe init
                if ($LASTEXITCODE -ne 0) { throw 'IPFS initialization failed.' }
            }
            # Edit the two CORS fields directly to avoid native JSON argument quoting
            # differences between Windows PowerShell and newer PowerShell versions.
            $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
            if (-not $config.API) { $config | Add-Member -NotePropertyName API -NotePropertyValue ([pscustomobject]@{}) -Force }
            if (-not $config.API.HTTPHeaders) {
                $config.API | Add-Member -NotePropertyName HTTPHeaders -NotePropertyValue ([pscustomobject]@{}) -Force
            }
            $headers = $config.API.HTTPHeaders
            $origins = @(@($headers.'Access-Control-Allow-Origin') + @('http://localhost:8000', 'http://127.0.0.1:8000') |
                Where-Object { $_ } | Select-Object -Unique)
            $methods = @(@($headers.'Access-Control-Allow-Methods') + @('GET', 'POST', 'PUT') |
                Where-Object { $_ } | Select-Object -Unique)
            $headers | Add-Member -NotePropertyName 'Access-Control-Allow-Origin' -NotePropertyValue $origins -Force
            $headers | Add-Member -NotePropertyName 'Access-Control-Allow-Methods' -NotePropertyValue $methods -Force
            $json = $config | ConvertTo-Json -Depth 100
            [System.IO.File]::WriteAllText($configPath, $json, (New-Object System.Text.UTF8Encoding($false)))
            & ipfs.exe daemon
            if ($LASTEXITCODE -ne 0) { throw 'IPFS daemon stopped with an error.' }
        }
        'Web' {
            Wait-Service 'Chain'
            # Restore the browser library if needed, without reinstalling packages.
            if (-not (Test-Path -LiteralPath 'frontend/lib/ethers.umd.min.js')) {
                & node.exe scripts/vendor.js
                if ($LASTEXITCODE -ne 0) { throw 'Browser library setup failed.' }
            }
            $hasContract = $false
            if (Test-Path -LiteralPath 'frontend/js/config.js') {
                $configText = Get-Content -LiteralPath 'frontend/js/config.js' -Raw
                $address = [regex]::Match($configText, 'CONTRACT_ADDRESS = "(0x[a-fA-F0-9]{40})"').Groups[1].Value
                $rightChain = $configText -match 'CHAIN_ID = 1337;'
                if ($address -and $rightChain) {
                    $hasContract = (Get-RpcResult 'eth_getCode' @($address, 'latest')) -ne '0x'
                }
            }
            if ($hasContract) {
                Write-Host 'Reusing the deployed contract and its existing records.'
            } else {
                $env:RPC_URL = 'http://127.0.0.1:8545'
                Invoke-Npm 'deploy'
            }
            Invoke-Npm 'serve'
        }
        'Launch' {
            Write-Host 'Starting VaultChain. Keep the service terminals open during your demo.'
            # Do not start duplicates or silently use a different app on these ports.
            foreach ($service in @(
                @{ Name = 'Chain'; Port = 8545 },
                @{ Name = 'Storage'; Port = 5001 },
                @{ Name = 'Web'; Port = 8000 }
            )) {
                if (Test-Service $service.Name) {
                    Write-Host "$($service.Name) is already running; reusing it."
                } elseif (Test-Port $service.Port) {
                    throw "Port $($service.Port) is occupied by an unexpected service. Close it and try again."
                } else {
                    if ($service.Name -eq 'Storage' -and (Test-Port 8080)) {
                        throw 'Port 8080 is occupied. Close the conflicting service before starting IPFS.'
                    }
                    Start-Terminal $service.Name
                }
            }
            Wait-Service 'Chain'
            Wait-Service 'Storage'
            Wait-Service 'Web'
            Write-Host 'VaultChain is ready at http://localhost:8000'
            if (-not $NoBrowser) { Start-Process 'http://localhost:8000' | Out-Null }
        }
    }
} catch {
    Write-Host "VaultChain startup failed: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
