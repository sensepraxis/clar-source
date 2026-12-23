# 启动后端开发服务器（http://127.0.0.1:8000）
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

$python = "python"
if (Test-Path "$PSScriptRoot\.venv\Scripts\python.exe") {
    $python = "$PSScriptRoot\.venv\Scripts\python.exe"
}

Write-Host "启动澄源后端 http://127.0.0.1:8000" -ForegroundColor Cyan
& $python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
