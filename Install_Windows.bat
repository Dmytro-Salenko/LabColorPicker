@echo off
chcp 65001 >nul
REM Installs the LabColorPicker panel for Adobe Illustrator (Windows)
cd /d "%~dp0"
set "DEST=%APPDATA%\Adobe\CEP\extensions\com.dmytrosalenko.labcolorpicker"

echo Enabling unsigned extensions (PlayerDebugMode)...
for %%v in (9 10 11 12 13 14) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul

echo Copying panel to: %DEST%
if exist "%DEST%" rmdir /s /q "%DEST%"
xcopy "com.dmytrosalenko.labcolorpicker" "%DEST%\" /e /i /q /y >nul

echo.
echo Done. Restart Illustrator and open Window - Extensions - LabColorPicker
pause
