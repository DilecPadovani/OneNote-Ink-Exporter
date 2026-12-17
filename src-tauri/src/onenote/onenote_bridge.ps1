
# OneNote COM Bridge - Windows PowerShell 5.1

param(
    [Parameter(Mandatory=$true)][string]$RequestFile,
    [Parameter(Mandatory=$true)][string]$OutputFile
)

$ErrorActionPreference = 'Stop'
$app = $null
$publishMutex = $null
$ownsPublishMutex = $false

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

            if ($format -notin @(0, 1)) {
                throw "Unsupported export format: $format"
            }

            if (Test-Path -LiteralPath $target) {
                throw "Export target already exists: $target"
            }

            # Coordinate bridge processes until the exported file passes readiness checks.
            $publishMutex = [System.Threading.Mutex]::new($false, 'Local\NoteExport_OneNotePublish')
            try {
                $ownsPublishMutex = $publishMutex.WaitOne([TimeSpan]::FromMinutes(5))
            }
            catch [System.Threading.AbandonedMutexException] {
                # WaitOne transfers ownership when the previous process exits unexpectedly.
                $ownsPublishMutex = $true
            }
            if (-not $ownsPublishMutex) {
                throw "Timed out waiting for the OneNote Publish lock"
            }

            # Measure OneNote's export time
            $sw = [System.Diagnostics.Stopwatch]::StartNew()

            [Console]::Error.WriteLine("Starting OneNote Publish...")

            $app.Publish($id, $target, $format, '')

            [Console]::Error.WriteLine(
                "Publish returned after $($sw.Elapsed.TotalSeconds) seconds"
            )

            # Check that the exported file is ready
            $deadline = [DateTime]::UtcNow.AddSeconds(60)
            $lastSize = -1L
            $stableChecks = 0
            $ready = $false

            while ([DateTime]::UtcNow -lt $deadline) {

                if (Test-Path -LiteralPath $target -PathType Leaf) {
                    $fs = $null

                    try {
                        $fs = [System.IO.File]::Open(
                            $target,
                            [System.IO.FileMode]::Open,
                            [System.IO.FileAccess]::Read,
                            [System.IO.FileShare]::ReadWrite
                        )

                        $size = $fs.Length
                        $valid = $false

                        if ($format -eq 0) {
                            # Native .one file: check size stability
                            $valid = $size -ge 16
                        }
                        else {
                            # .onepkg: verify CAB header and declared size
                            if ($size -ge 36) {
                                $header = New-Object byte[] 12
                                $read = $fs.Read($header, 0, 12)

                                if ($read -eq 12) {
                                    $signature = [System.Text.Encoding]::ASCII.GetString(
                                        $header, 0, 4
                                    )

                                    $expected = [System.BitConverter]::ToUInt32(
                                        $header, 8
                                    )

                                    $valid = (
                                        $signature -eq 'MSCF' -and
                                        $expected -ge 36 -and
                                        $size -ge $expected
                                    )
                                }
                            }
                        }

                        if ($valid -and $size -eq $lastSize) {
                            $stableChecks++
                        }
                        else {
                            $stableChecks = 0
                        }

                        $lastSize = $size

                        if ($stableChecks -ge 3) {
                            $ready = $true
                        }
                    }
                    catch [System.IO.IOException] {
                        $stableChecks = 0
                    }
                    finally {
                        if ($null -ne $fs) {
                            $fs.Dispose()
                        }
                    }

                    if ($ready) {
                        break
                    }
                }

                Start-Sleep -Milliseconds 500
            }

            if (-not $ready) {
                throw "OneNote export did not become ready: $target"
            }

            [Console]::Error.WriteLine(
                "Export ready after $($sw.Elapsed.TotalSeconds) seconds"
            )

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
    if ($null -ne $publishMutex) {
        try {
            if ($ownsPublishMutex) { $publishMutex.ReleaseMutex() }
        } finally {
            $publishMutex.Dispose()
        }
    }
    if ($null -ne $app) {
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
    }
}
