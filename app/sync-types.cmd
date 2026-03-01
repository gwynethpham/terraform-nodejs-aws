@echo off
rem Regenerates client types from the running backend's OpenAPI spec.
cd /d "%~dp0"

echo Updating frontend types...
pushd frontend
call npm run openapi:types || (popd & exit /b 1)
popd

echo Client types synchronized with the backend OpenAPI spec.
