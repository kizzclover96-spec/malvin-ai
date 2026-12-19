"""Isolated ESP-IDF profiles. No serial, flashing, signing keys or provisioning."""
from pathlib import Path
import argparse,hashlib,shutil,json
p=argparse.ArgumentParser()
p.add_argument('profile',choices=['diag','secured'])
p.add_argument('--public-dir',type=Path)
args=p.parse_args()
here=Path(__file__).resolve().parent
repo=here.parents[2]
work=repo/'.local/p1prep'
base=repo/'.local/system-eval/phase1-prerequisites-20261211'
stage=base/'candidate-03/AleX_NeuralSpine_v9_0'
old=base/'build-03'
target=work/args.profile
main=target/'main'
sha=lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
if sha(old/'AleX_NeuralSpine_v9_0.ino.bin')!='a1a5490d7967c79523015e65eebed4f5ee667433abbd8876e60f9fa4a469c479':
    raise ValueError('Wrong checkpoint')
if (main/'CMakeLists.txt').exists():raise ValueError('Existing completed stage')
main.mkdir(parents=True,exist_ok=True)
(target/'CMakeLists.txt').write_text("""cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
idf_build_set_property(MINIMAL_BUILD ON)
project("""+args.profile+")\n")
defaults="""CONFIG_ESPTOOLPY_FLASHSIZE_16MB=y
CONFIG_ESPTOOLPY_FLASHMODE_DIO=y
CONFIG_ESPTOOLPY_FLASHFREQ_80M=y
CONFIG_PARTITION_TABLE_CUSTOM=y
CONFIG_PARTITION_TABLE_CUSTOM_FILENAME="partitions.csv"
CONFIG_PARTITION_TABLE_OFFSET=0x8000
CONFIG_SPIRAM=y
CONFIG_SPIRAM_MODE_OCT=y
CONFIG_SPIRAM_SPEED_80M=y
CONFIG_COMPILER_OPTIMIZATION_SIZE=y
CONFIG_FREERTOS_HZ=1000
CONFIG_BOOTLOADER_LOG_LEVEL_WARN=y
CONFIG_ESP_CONSOLE_UART_DEFAULT=y
CONFIG_ESP_CONSOLE_SECONDARY_NONE=y
CONFIG_BOOTLOADER_APP_ANTI_ROLLBACK=n
CONFIG_EFUSE_VIRTUAL=n
CONFIG_ESP_COREDUMP_ENABLE_TO_NONE=y
"""
if args.profile=='diag':
    factory=repo.parent/'AleX_NeuralSpine_v9_0/partitions.csv'
    if sha(factory)!='a77ef567c3a2b7aed4fa05d5269a678a2f146d8aab5b8edd4e24d919943f67cf':raise ValueError('Invalid factory layout')
    shutil.copyfile(factory,target/'partitions.csv')
    shutil.copyfile(here/'diagnostic.c',main/'diagnostic.c')
    shutil.copyfile(stage/'Phase1PhysicalInputConfig.h',main/'Phase1PhysicalInputConfig.h')
    (main/'CMakeLists.txt').write_text('idf_component_register(SRCS "diagnostic.c" REQUIRES esp_driver_gpio esp_driver_rmt esp_psram esp_timer spi_flash)\n')
    (target/'sdkconfig.defaults').write_text(defaults+"""CONFIG_SECURE_BOOT=n
CONFIG_SECURE_SIGNED_APPS_NO_SECURE_BOOT=n
CONFIG_SECURE_FLASH_ENC_ENABLED=n
CONFIG_SECURE_ROM_DL_MODE_ENABLED=y
CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE=n
""")
    raise SystemExit(0)
if not args.public_dir:raise ValueError("Missing public anchors")
pub=args.public_dir.resolve()
manifest=pub/'PHASE1_DEV_PROVISIONING_MANIFEST.json'
if sha(manifest)!='4419090892e48159ffb41a897412d0fbd07a5197b8bd5bde25370b8b412489f5':
    raise ValueError('Development manifest mismatch')
anchors=pub/'Phase1FactoryAnchors.h'
if sha(anchors)!=json.loads(manifest.read_text())['credentials']['publicFirmwareHeader']['sha256']:
    raise ValueError('Unreviewed anchor input')
shutil.copyfile(anchors,main/anchors.name)
shutil.copyfile(here.parent/'security-partitions.csv',target/'partitions.csv')
hook=target/'bootloader_components/benchguard'
hook.mkdir(parents=True,exist_ok=True)
shutil.copyfile(here/'guard.c',hook/'guard.c')
(hook/'CMakeLists.txt').write_text('idf_component_register(SRCS "guard.c" REQUIRES bootloader_support efuse hal esp_system spi_flash)\n')
(target/'sdkconfig.defaults').write_text(defaults+"""CONFIG_SECURE_BOOT=y
CONFIG_SECURE_BOOT_V2_ENABLED=y
CONFIG_SECURE_BOOT_BUILD_SIGNED_BINARIES=n
CONFIG_SECURE_FLASH_ENC_ENABLED=y
CONFIG_SECURE_FLASH_ENCRYPTION_AES128=y
CONFIG_SECURE_FLASH_ENCRYPTION_MODE_RELEASE=y
CONFIG_SECURE_ENABLE_SECURE_ROM_DL_MODE=y
CONFIG_SECURE_BOOT_ENABLE_AGGRESSIVE_KEY_REVOKE=n
CONFIG_BOOTLOADER_LOG_LEVEL_NONE=y
CONFIG_BT_ENABLED=y
CONFIG_BT_NIMBLE_ENABLED=y
CONFIG_BT_NIMBLE_NVS_PERSIST=y
CONFIG_BT_NIMBLE_ATT_PREFERRED_MTU=185
CONFIG_BT_NIMBLE_MAX_CONNECTIONS=1
CONFIG_COMPILER_CXX_EXCEPTIONS=y
CONFIG_COMPILER_CXX_RTTI=y
CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_240=y
CONFIG_PTHREAD_TASK_STACK_SIZE_DEFAULT=4096
CONFIG_SPIRAM_MALLOC_RESERVE_INTERNAL=32768
CONFIG_SPIRAM_MALLOC_ALWAYSINTERNAL=4096
CONFIG_ESP_MAIN_TASK_STACK_SIZE=8192
CONFIG_ESP_SYSTEM_EVENT_TASK_STACK_SIZE=4096
CONFIG_MBEDTLS_CERTIFICATE_BUNDLE=n
CONFIG_SPIFFS_OBJ_NAME_LEN=32
CONFIG_SPIFFS_META_LENGTH=4
""")
libs=list(map(Path,json.loads((old/'libraries.cache').read_text())))
sdk=Path.home()/'AppData/Local/Arduino15/packages/esp32/tools/esp32s3-libs/3.3.12'
sources=[]
for item in json.loads((old/'compile_commands.json').read_text()):
    src=Path(item['file'])
    if src.parent==old/'sketch':continue
    if src.name=='esp32-hal-misc.c':
        # No default-namespace erase/retry on incompatible legacy storage.
        text=src.read_text()
        start=text.index('  esp_err_t err = nvs_flash_init();')
        end=text.index('#if (defined(CONFIG_BLUEDROID_ENABLED)',start)
        text='#include "esp_secure_boot.h"\n#include "esp_flash_encrypt.h"\n'+text[:start]+(here/'nvs.inc').read_text()+'\n'+text[end:]
        src=main/src.name
        src.write_text(text)
    sources.append(src)
for path in list(stage.glob('*.h'))+list(stage.glob('*.cpp')):
    shutil.copyfile(path,main/path.name)
    if path.suffix=='.cpp':sources.append(main/path.name)
sketch=main/'NeuralSpine.cpp'
text=(old/'sketch/AleX_NeuralSpine_v9_0.ino.cpp').read_text(encoding='utf-8')
if 'phase1CandidateInstallerContext' not in text:raise ValueError('Unexpected sketch')
text=text.replace('o["fw"]="9.0.0"','o["fw"]="9.0.3"')
sketch.write_text('#include "Arduino.h"\n'+text,encoding='utf-8')
sources.append(sketch)
policy=main/'Phase1SecureBle.cpp'
source=policy.read_text()
if not all('PHASE1_LIVE_'+x+'_ACTIVATION=false' in source for x in ('APPLICATION','BOOTSTRAP')):raise ValueError('Gate opened')
marker='if(control&&len>=1+3+91+8)'
if source.count(marker)!=1:raise ValueError('Unknown control path')
policy.write_text('bool phase1ApplicationLinkCurrent();\n'+source.replace(marker,(here/'revision.inc').read_text()+'\n                  else '+marker))
for unit in main.glob('*.cpp'):
    unit.write_bytes(b'#pragma GCC diagnostic warning "-Wmisleading-indentation"\n'+unit.read_bytes())
with (main/'Phase1NativeStore.cpp').open('ab') as unit:
    unit.write(b'\n'+(here/'root-check.inc').read_bytes())
def cm_paths(files):return ' '.join('"'+f.as_posix()+'"' for f in files)
includes=[sdk/'include'/p for p in (sdk/'flags/includes').read_text().split() if p.startswith(('espressif__esp-sr/','espressif__esp-dl/','espressif__esp-dsp/','espressif__dl_fft/','chmorgan__esp-libhelix-mp3/')) and (sdk/'include'/p).is_dir()]
extra='espressif__esp-sr espressif__esp-dl espressif__esp-dsp espressif__dl_fft dl_lib fbs_model c_speech_features esp_audio_front_end esp_audio_processor esp_tts_chinese voice_set_xiaole fst flite_g2p hufzip multinet nsnet vadnet wakenet chmorgan__esp-libhelix-mp3'.split()
archives=[sdk/'lib'/('lib'+lib+'.a') for lib in extra]+[libs[4]/'esp32s3/libPhase1Crypto.a']
for path in archives+sources:
    if not path.is_file():raise ValueError('Missing source or library '+str(path))
defines=[s[2:] for s in json.loads((old/'compile_commands.json').read_text())[0]['arguments'] if s.startswith('-D') and 'FQBN' not in s]
defines+=['CONFIG_'+s.split('CONFIG_',1)[1] for s in ['CONFIG_AUTOSTART_ARDUINO=1','CONFIG_ARDUINO_RUNNING_CORE=1','CONFIG_ARDUINO_EVENT_RUNNING_CORE=1','CONFIG_ARDUINO_LOOP_STACK_SIZE=8192','CONFIG_ARDUINO_SERIAL_EVENT_TASK_STACK_SIZE=2048','CONFIG_ARDUINO_SERIAL_EVENT_TASK_PRIORITY=24','CONFIG_ARDUINO_SERIAL_EVENT_TASK_RUNNING_CORE=-1','CONFIG_MODEL_IN_FLASH=1','CONFIG_SR_WN_WN9_HIESP=1','CONFIG_SR_MN_EN_MULTINET7_QUANT=1','CONFIG_SR_VADN_VADNET1_MEDIUM=1','CONFIG_SR_NSN_WEBRTC=1']]
(main/'CMakeLists.txt').write_text('idf_component_register(SRCS '+cm_paths(sources)+'\n INCLUDE_DIRS "." '+cm_paths(libs+includes)+'\n REQUIRES spi_flash esp_partition mbedtls esp_adc esp_eth http_parser esp_ringbuf esp_driver_gptimer esp_driver_usb_serial_jtag driver esp_http_client esp_https_ota esp_timer fatfs nvs_flash app_update spiffs bootloader_support bt esp_hid esp_psram usb esp_wifi esp_driver_touch_sens esp_driver_sdmmc json esp_lcd esp_driver_i2s)\n'
 +'target_compile_definitions($'+'{COMPONENT_LIB} PRIVATE '+' '.join(defines)+')\n'
 +'target_compile_options($'+'{COMPONENT_LIB} PRIVATE -Wno-error -Wno-error=parentheses)\n'
 +'target_link_libraries($'+'{COMPONENT_LIB} INTERFACE "-Wl,--start-group" '+cm_paths(archives)+' "-Wl,--end-group" "-Wl,-u,nvs_flash_secure_init_partition,-u,nvs_flash_read_security_cfg,-u,cJSON_Parse,-u,cJSON_Delete,-u,cJSON_GetObjectItem,-u,__wrap_longjmp")\n')
