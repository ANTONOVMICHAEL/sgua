@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python_exe
py -3 -c "import sys;sys.exit(sys.version_info < (3,9))" >nul 2>nul
if errorlevel 1 goto python_exe
py -3 "%~dp0start.py" %*
goto result
:python_exe
where python >nul 2>nul
if errorlevel 1 goto missing
python -c "import sys;sys.exit(sys.version_info < (3,9))" >nul 2>nul
if errorlevel 1 goto missing
python "%~dp0start.py" %*
:result
if not errorlevel 1 exit /b 0
pause
exit /b 1
:missing
echo Для локального запуска установи Python 3.9 или старше с python.org.
pause
exit /b 2
