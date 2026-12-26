@echo off
chcp 65001 >nul
title STRIGAL
cd /d "%~dp0"
set "NODE=node"
where node >nul 2>nul || set "NODE=%ProgramFiles%\nodejs\node.exe"
"%NODE%" play.js %*
if errorlevel 1 pause
