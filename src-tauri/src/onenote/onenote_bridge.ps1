
# OneNote COM Bridge - Windows PowerShell 5.1

param(
    [Parameter(Mandatory=$true)][string]$RequestFile,
    [Parameter(Mandatory=$true)][string]$OutputFile
)

$ErrorActionPreference = 'Stop'
$app = $null

try {
    # Read request from Rust
    $req = Get-Content -LiteralPath $RequestFile -Raw -Encoding UTF8 |
        ConvertFrom-Json

    # Connect to OneNote
    $app = New-Object -ComObject OneNote.Application
    $payload = ''

    switch ($req.operation) {

        'hierarchy' {
            $app.GetHierarchy('', 4, [ref]$payload, 2)
        }

        'hyperlink' {
            $app.GetHyperlinkToObject(
                [string]$req.id, '', [ref]$payload
            )
        }

        'publish' {
            $id = [string]$req.id
            $target = [string]$req.path
            $format = [int]$req.format

            # 0 = .one, 1 = .onepkg
            try {
                $app.Publish($id, $target, $format, '')
            }
            catch {
                throw "Publish failed. ID='$id', Format=$format, Target='$target'. Error: $($_.Exception.Message)"
            }

            # Run after $app.Publish(...)

            $deadline = [DateTime]::UtcNow.AddMinutes(5)
            $lastSize = -1L
            $stableChecks = 0
            $ready = $false

            while ([DateTime]::UtcNow -lt $deadline) {
                try {
                    if (Test-Path -LiteralPath $target -PathType Leaf) {
                        $fs = [System.IO.File]::Open(
                            $target,
                            [System.IO.FileMode]::Open,
                            [System.IO.FileAccess]::Read,
                            [System.IO.FileShare]::ReadWrite
                        )

                        try {
                            $size = $fs.Length

                            if ($size -ge 12) {
                                $header = New-Object byte[] 12
                                $read = $fs.Read($header, 0, 12)

                                if ($read -eq 12) {
                                    $signature = [System.Text.Encoding]::ASCII.GetString(
                                        $header, 0, 4
                                    )
                                    $expected = [System.BitConverter]::ToUInt32(
                                        $header, 8
                                    )

                                    if ($signature -eq 'MSCF' -and
                                        $expected -ge 36 -and
                                        $size -ge $expected -and
                                        $size -eq $lastSize) {
                                        $stableChecks++
                                    }
                                    else {
                                        $stableChecks = 0
                                    }

                                    if ($stableChecks -ge 6) {
                                        $ready = $true
                                        break
                                    }
                                }
                            }

                            $lastSize = $size
                        }
                        finally {
                            $fs.Dispose()
                        }
                    }
                }
                catch [System.IO.IOException] {
                    $stableChecks = 0
                }

                Start-Sleep -Milliseconds 500
            }

            if (-not $ready) {
                throw "OneNote export did not become ready: $target"
            }


            # Wait briefly for OneNote to create the file
            for ($i = 0; $i -lt 40; $i++) {
                if (Test-Path -LiteralPath $target -PathType Leaf) {
                    break
                }
                Start-Sleep -Milliseconds 500
            }

            if (-not (Test-Path -LiteralPath $target -PathType Leaf)) {
                throw "Publish did not create the file: $target"
            }

            $payload = $target
        }

        default {
            throw "Unknown bridge operation: $($req.operation)"
        }
    }

    # Send result back to Rust
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($OutputFile, $payload, $utf8)

} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1

} finally {
    if ($null -ne $app) {
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
    }
}
