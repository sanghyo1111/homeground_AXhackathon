@echo off
chcp 65001 >nul
title 영수증 관리 AI - 사내 로컬 LLM 시연 서버 (이 창을 닫으면 서버가 꺼집니다)
cd /d "%~dp0app"
rem 시연용 데이터는 복사본으로(원본 server\data는 건드리지 않음)
if not exist server\data-demo xcopy /e /i /q /y server\data server\data-demo >nul
set LLM_PROVIDER=local
set PORT=8788
set APP_PASSWORD=1234
set ADMIN_PASSWORD=5678
set DATA_DIR=%CD%\server\data-demo
start "" msedge --new-window "http://localhost:8788/"
echo.
echo  [사내 로컬 LLM 시연]  http://localhost:8788
echo  재무팀: 김지영 / 5678   사원: 김형태 / 1234
echo  시연 파일: %~dp0시연파일
echo  (Wi-Fi enscape24 에 연결되어 있어야 사내 LLM 을 씁니다)
echo.
node --env-file=.env server/index.ts
pause
