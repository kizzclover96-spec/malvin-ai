param([Parameter(Mandatory)][ValidateSet('diag','secured')]$Profile,[switch]$Configure)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..\..").Path
$work="$root\.local\p1prep"
$env:IDF_PATH="$work\idf"
$env:IDF_TARGET='esp32s3'
$env:IDF_COMPONENT_MANAGER='0'
$env:IDF_SKIP_CHECK_SUBMODULES='1'
$env:IDF_PYTHON_ENV_PATH="$work\venv"
$env:PYTHONDONTWRITEBYTECODE='1'
$env:PYTHONUTF8='1'
$env:IDF_TOOLS_PATH="$work\tools"
$env:PATH="$work\venv\Scripts;$HOME\AppData\Local\Android\Sdk\cmake\3.22.1\bin;$HOME\AppData\Local\Arduino15\packages\esp32\tools\esp-x32\2601\bin;$env:PATH"
$build="$work\b-$Profile"
if ($Configure) {
 cmake -S "$work\$Profile" -B $build -G Ninja "-DPYTHON=$work\venv\Scripts\python.exe" -DPYTHON_DEPS_CHECKED=1 -DIDF_TARGET=esp32s3 -DCMAKE_NINJA_FORCE_RESPONSE_FILE=ON
 if ($LASTEXITCODE -ne 0){throw 'Configure failed'}
}
cmake --build $build --parallel 5 --target bootloader app partition-table
if ($LASTEXITCODE -ne 0){throw 'Build failed'}
