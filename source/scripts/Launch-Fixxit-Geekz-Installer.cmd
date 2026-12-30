@echo off
setlocal

set "SETUP=%~dp0Fixxit-Geekz Copilot Setup 0.0.5.exe"
set "TEMP_ROOT=%~dp0installer-temp"

if not exist "%SETUP%" (
    echo Setup executable not found: "%SETUP%"
    pause
    exit /b 2
)

if not exist "%TEMP_ROOT%\" mkdir "%TEMP_ROOT%"
if not exist "%TEMP_ROOT%\" (
    echo Could not create the installer temporary folder: "%TEMP_ROOT%"
    pause
    exit /b 3
)

:choose_temp
set "RUN_TEMP=%TEMP_ROOT%\%RANDOM%-%RANDOM%"
if exist "%RUN_TEMP%\" goto choose_temp
mkdir "%RUN_TEMP%"
if errorlevel 1 (
    echo Could not create the temporary folder: "%RUN_TEMP%"
    pause
    exit /b 3
)

set "TEMP=%RUN_TEMP%"
set "TMP=%RUN_TEMP%"
"%SETUP%"
set "RESULT=%ERRORLEVEL%"

rmdir /s /q "%RUN_TEMP%" 2>nul
if exist "%RUN_TEMP%\" (
    echo Could not clean up this launch's temporary files: "%RUN_TEMP%"
    if "%RESULT%"=="0" set "RESULT=4"
)

exit /b %RESULT%
