# 澄源 —— 一键启动（构建前端 + 启动后端，单端口访问）
#
#   .\start.ps1            构建前端并启动后端（http://127.0.0.1:8000）
#   .\start.ps1 -Dev       开发模式：Vite 开发服务器（5173）+ 后端（8000）带热重载
#   .\start.ps1 -NoBuild   跳过前端构建，直接用已有的 frontend\dist
#
# 首次运行会自动：
#   1. 安装后端依赖（backend\requirements.txt）
#   2. 安装前端依赖（frontend\package.json）
#   3. 构建前端产物
#   4. 初始化 SQLite 数据库、播种药品字典 / 关联规则 / 演示数据
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"

$Dev = $args -contains "-Dev"
$NoBuild = $args -contains "-NoBuild"

# ── Python 解释器（优先项目内 venv）
$python = "python"
if (Test-Path (Join-Path $backend ".venv\Scripts\python.exe")) {
    $python = Join-Path $backend ".venv\Scripts\python.exe"
}

Write-Host "`n=== 澄源 · 水产养殖药残监测 ===" -ForegroundColor Cyan
Write-Host "后端目录: $backend"
Write-Host "前端目录: $frontend`n"

# ── 1. 后端依赖
Push-Location $backend
try {
    & $python -c "import fastapi, uvicorn, openpyxl" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[1/4] 安装后端依赖 ..." -ForegroundColor Yellow
        & $python -m pip install -r requirements.txt --quiet
    } else {
        Write-Host "[1/4] 后端依赖已就绪" -ForegroundColor DarkGray
    }
} finally { Pop-Location }

# ── 2. 前端依赖
Push-Location $frontend
try {
    if (-not (Test-Path "node_modules")) {
        Write-Host "[2/4] 安装前端依赖 ..." -ForegroundColor Yellow
        npm install --silent
    } else {
        Write-Host "[2/4] 前端依赖已就绪" -ForegroundColor DarkGray
    }
} finally { Pop-Location }

# ── 3. 前端构建
if ($Dev) {
    Write-Host "[3/4] 开发模式：跳过构建" -ForegroundColor DarkGray
} elseif ($NoBuild) {
    Write-Host "[3/4] 跳过前端构建" -ForegroundColor DarkGray
} else {
    Write-Host "[3/4] 构建前端 ..." -ForegroundColor Yellow
    Push-Location $frontend
    try { npm run build } finally { Pop-Location }
}

# ── 4. 启动后端（首次自动初始化数据库并播种演示数据）
Write-Host "[4/4] 启动后端 http://127.0.0.1:8000`n" -ForegroundColor Cyan
Push-Location $backend
try {
    if ($Dev) {
        $job = Start-Job -ScriptBlock {
            Set-Location $using:frontend
            npm run dev
        }
        Write-Host "Vite 开发服务器: http://127.0.0.1:5173  (Ctrl+C 停止)" -ForegroundColor Green
        & $python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
    } else {
        & $python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
    }
} finally { Pop-Location }
