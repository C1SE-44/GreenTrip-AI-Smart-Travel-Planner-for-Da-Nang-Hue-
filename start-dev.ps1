$root = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $root) { $root = $PSScriptRoot }
if (-not $root) { $root = Get-Location }

$bePort = 8000
$fePort = 5175

function Test-PortListening {
    param([int]$Port)
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return [bool]$conn
}

# Tu dong chon cong trong cho Frontend (uu tien 5175, tranh dung 5173 cua du an khac)
while (Test-PortListening -Port $fePort) {
    $fePort++
}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  GreenTrip AI - Khoi dong Backend & Frontend" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Cyan

# Tim Python trong .venv (uu tien venv cuc bo -> backend\.venv -> repo\backend\.venv)
$parentDir = Split-Path -Parent $root
$pythonCandidates = @(
    (Join-Path $root ".venv\Scripts\python.exe"),
    (Join-Path $root "backend\.venv\Scripts\python.exe"),
    (Join-Path $parentDir "repo\backend\.venv\Scripts\python.exe")
)
$pythonExe = $pythonCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $pythonExe) { $pythonExe = "python" }

# 1. Khoi dong Backend FastAPI
if (Test-PortListening -Port $bePort) {
    Write-Host "[1/2] Backend dang chay san tai cong $bePort (bo qua khoi dong lai)." -ForegroundColor Yellow
} else {
    Write-Host "[1/2] Dang khoi dong Backend FastAPI (Port $bePort)..." -ForegroundColor Yellow
    Write-Host "      Python: $pythonExe" -ForegroundColor DarkGray
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root'; Write-Host '=== GreenTrip Backend FastAPI (:$bePort) ===' -ForegroundColor Green; & '$pythonExe' -m uvicorn app.main:app --app-dir backend --reload --host 0.0.0.0 --port $bePort"
    Start-Sleep -Seconds 2
}

# 2. Khoi dong Frontend Vite
Write-Host "[2/2] Dang khoi dong Frontend Vite (Port $fePort)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; `$env:VITE_BACKEND_TARGET='http://localhost:$bePort'; Write-Host '=== GreenTrip Frontend Vite (:$fePort) ===' -ForegroundColor Cyan; npm run dev -- --port $fePort --strictPort"

# Cho Frontend san sang roi moi mo trinh duyet
Write-Host "Dang cho Frontend san sang tai cong $fePort..." -ForegroundColor DarkGray
for ($i = 0; $i -lt 20; $i++) {
    if (Test-PortListening -Port $fePort) { break }
    Start-Sleep -Seconds 1
}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  DA KHOI CHAY XONG! Vui long mo:" -ForegroundColor Green
Write-Host "  - Frontend: http://localhost:$fePort" -ForegroundColor White
Write-Host "  - Planner:  http://localhost:$fePort/planner" -ForegroundColor White
Write-Host "  - Backend:  http://localhost:$bePort/docs" -ForegroundColor White
Write-Host "========================================================" -ForegroundColor Cyan

Start-Process "http://localhost:$fePort/planner"
Start-Sleep -Seconds 2
