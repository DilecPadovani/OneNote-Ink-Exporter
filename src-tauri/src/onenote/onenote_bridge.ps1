# Windows PowerShell 5.1. Only GetHierarchy and GetHyperlinkToObject; never modifies notes.
param([Parameter(Mandatory=$true)][string]$RequestFile,
      [Parameter(Mandatory=$true)][string]$OutputFile)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$app = $null
try {
    $req = [System.IO.File]::ReadAllText($RequestFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    $app = New-Object -ComObject OneNote.Application
    $payload = ''
    switch ($req.operation) {
        'hierarchy' {
            # hsPages = 4, xs2013 = 2. Returns structure/titles, not page-content XML.
            $app.GetHierarchy('', 4, [ref]$payload, 2)
        }
        'hyperlink' {
            $app.GetHyperlinkToObject([string]$req.id, '', [ref]$payload)
        }
        default { throw 'Unknown bridge operation' }
    }
    [System.IO.File]::WriteAllText($OutputFile, [string]$payload, (New-Object System.Text.UTF8Encoding($false)))
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    if ($_.Exception.InnerException) { [Console]::Error.WriteLine($_.Exception.InnerException.Message) }
    exit 1
} finally {
    if ($null -ne $app) { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) }
}
