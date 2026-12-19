from pathlib import Path
import re,shutil
def connect(source,stage):
    root=Path(__file__).parent
    for name in ['NeuralFrame.h','NeuralFrameHardware.h','NeuralFrameBinding.h']:
        shutil.copyfile(root/name,stage/name)
    firmware=Path.home()/'AleX_NeuralSpine_v9_0'
    projection=(firmware/'Phase3AimProjection.cpp').read_text(encoding='utf-8')
    marker='for(const char* path:PHASE3_PROJECTION_PATHS)if(!copyPath(installed,root,path)){scratch.clear();return false;}'
    assert marker in projection
    projection=projection.replace(marker,'''for(const char* path:PHASE3_PROJECTION_PATHS){
    if(!strcmp(path,"extensions/neuralFrame")&&installed["extensions"]["neuralFrame"].isNull())continue;
    if(!copyPath(installed,root,path)){scratch.clear();return false;}
  }
  root["voiceManifest"].as<JsonObject>().remove("external");''')
    (stage/'Phase3AimProjection.cpp').write_text(projection,encoding='utf-8')
    source='#include <stdint.h>\n#include <stddef.h>\n#include "NeuralFrameHardware.h"\nstatic void neuralframeAmplitude(const int16_t*,size_t);\nstatic void neuralframeRejected(const char*);\nstatic void neuralframeAck(const uint8_t*,size_t);\n'+source
    source=source.replace('const int LED_COUNT = 60;','const int LED_COUNT = neuralframe::PhysicalLedCount;')
    pins={'PIN_HR_SDA':38,'PIN_HR_SCL':9,'PIN_IMU_SDA':1,'PIN_IMU_SCL':2,'PIN_LED':12}
    for name,pin in pins.items():
        source,n=re.subn(r'const int '+name+r' = \d+;',f'const int {name} = {pin};',source);assert n==1,name
    assert 'const int PIN_MOTOR[4] = {13, 14, 38, 39};' in source
    source=source.replace('const int PIN_MOTOR[4] = {13, 14, 38, 39};','const int PIN_MOTOR[4] = {13, 14, -1, -1};')
    source=source.replace('ledcAttach(PIN_MOTOR[i], PWM_FREQ, PWM_BITS)','((PIN_MOTOR[i] >= 0) ? ledcAttach(PIN_MOTOR[i], PWM_FREQ, PWM_BITS) : false)')
    source=source.replace('ledcWrite(PIN_MOTOR[i], duty)','do { if (PIN_MOTOR[i] >= 0) ledcWrite(PIN_MOTOR[i], duty); } while (0)')
    # Existing posture lower-zone cues now use the two physically fitted motors.
    source=source.replace('buzz(2, 70, 400);','buzz(0, 70, 400);').replace('buzz(3, 70, 400);','buzz(1, 70, 400);')
    start=source.index('void ledUpdate() {');end=source.index('\n}',start)+2
    source=source[:start]+'''static void neuralframeRender();
static void neuralframeNotify(uint8_t);
void ledUpdate() { neuralframeRender(); }'''+source[end:]
    marker='bool validatePackageFile(File& f, String& bodySha, uint32_t& dataStart, bool legacy) {'
    assert source.count(marker)==1
    source=source.replace(marker,'#include "NeuralFrameBinding.h"\n'+marker)
    marker='  const char* coreVoiceIds[]='
    source=source.replace(marker,'''  if(!root["extensions"]["neuralFrame"].isNull()){
    neuralframe::Preferences proposed;if(!neuralframeJson(root["extensions"]["neuralFrame"],proposed))return false;
  }
'''+marker)
    # External libraries return before core IDs, so validate the optional preferences earlier as well.
    marker='  if(!voiceManifest["external"].isNull()){'
    source=source.replace(marker,'''  if(!root["extensions"]["neuralFrame"].isNull()){
    neuralframe::Preferences proposed;if(!neuralframeJson(root["extensions"]["neuralFrame"],proposed))return false;
  }
'''+marker)
    marker='  alexAssistant = alexManifestDoc["assistant"].as<JsonObject>();'
    assert source.count(marker)==1
    source=source.replace(marker,marker+'''
  neuralframe::Preferences installed;
  if(neuralframeJson(alexManifestDoc["extensions"]["neuralFrame"],installed))nfPreferences=installed;
''')
    marker='bool phase1CandidateHardware(Phase1Purpose purpose,const uint8_t* in,size_t n,uint8_t* out,size_t capacity,size_t& used){'
    assert source.count(marker)==1
    source=source.replace(marker,marker+'''
 if(purpose==PHASE1_HARDWARE&&phase1MainLoopOperationCurrent(purpose)&&n==16&&in[0]==2){
   used=0;neuralframe::Preferences proposed;
   if(capacity<1||!prefsOk||!neuralframeDecode(in,n,proposed)||!phase1MainLoopOperationCurrent(purpose))return false;
   if(prefs.putBytes("nf-light",in,n)!=n||prefs.putString("nf-package",alexPackageSha)!=alexPackageSha.length())return false;
   nfPreferences=proposed;out[0]=1;used=1;return phase1MainLoopOperationCurrent(purpose);
 }
''')
    # Safe baseline: no full-strip startup write until count and wiring are confirmed.
    old='''  strip.begin();
  strip.setBrightness(LED_MAX_BRIGHT);
  strip.fill(strip.Color(0, 0, 40));
  strip.show();'''
    assert old in source
    source=source.replace(old,'''  strip.begin();
  strip.setBrightness(255); // NeuralFrame scales each pixel and enforces the current budget.
''')
    source=source.replace('case SR_EVENT_WAKEWORD_CHANNEL:','case SR_EVENT_WAKEWORD_CHANNEL:\n      neuralframeNotify(1);')
    source=source.replace('case SR_EVENT_TIMEOUT:','case SR_EVENT_TIMEOUT:\n      neuralframeNotify(3);')
    source=source.replace('case SR_EVENT_COMMAND:','case SR_EVENT_COMMAND:\n      neuralframeNotify(2);')
    marker='  if(found["format"]=="adpcm_ima_wav") {'
    assert source.count(marker)==1
    source=source.replace(marker,'  NeuralFrameSpeechLease speechLighting;\n'+marker)
    source=source.replace('void runAssistantIntent(int intentIndex) {','void runAssistantIntent(int intentIndex) {\n  NeuralFrameProcessingLease processingLighting;')
    source=source.replace('void replyTransferJson(uint8_t type, uint8_t seq, JsonDocument& d) {','void replyTransferJson(uint8_t type, uint8_t seq, JsonDocument& d) {\n  neuralframeReceipt(type,d);')
    source=source.replace('void sendTransferError(uint8_t seq, const char* code, const char* message) {','void sendTransferError(uint8_t seq, const char* code, const char* message) {\n  neuralframeRejected(code);')
    source=source.replace('void sendTransferFrame(uint8_t type, uint8_t seq, const uint8_t* payload=nullptr, uint16_t len=0) {','void sendTransferFrame(uint8_t type, uint8_t seq, const uint8_t* payload=nullptr, uint16_t len=0) {\n  if(type==0x83)neuralframeAck(payload,len);')
    source=source.replace('bool handled=handleTransferFrame(type,input[3],input+6,length);','neuralframeInstaller(type,input+6,length);\n bool handled=handleTransferFrame(type,input[3],input+6,length);')
    source=source.replace('bool handled=sharedVoiceFrame(type,input[3],input+6,length,expectedHash,approvedBytes);','neuralframeInstaller(type,input+6,length);\n   bool handled=sharedVoiceFrame(type,input[3],input+6,length,expectedHash,approvedBytes);')
    source=source.replace('      reply("POSTURE");','      neuralFrame.event(neuralframe::Event::Posture,millis());\n      reply("POSTURE");')
    source=source.replace('ampI2S.write((const uint8_t*)stereo,n*4);','neuralframeAmplitude(mono,n);ampI2S.write((const uint8_t*)stereo,n*4);')
    source=source.replace('p7InputOwned=true;voiceI2S.setTimeout(20);','p7InputOwned=true;nfState.interaction=neuralframe::Interaction::Listening;nfListenAt=millis();voiceI2S.setTimeout(20);')
    source=source.replace('p7InputOwned=false;voiceI2S.setTimeout(1000);','p7InputOwned=false;nfState.interaction=neuralframe::Interaction::Standby;voiceI2S.setTimeout(1000);')
    source=source.replace('return p7OutputOwned;}','if(p7OutputOwned)neuralframeSpeaking(true);return p7OutputOwned;}')
    source=source.replace('return ampI2S.write((const uint8_t*)stereo,samples*4)==samples*4;','neuralframeAmplitude(mono,samples);return ampI2S.write((const uint8_t*)stereo,samples*4)==samples*4;')
    source=source.replace('void phase7ReleaseSpeaker(){if(p7OutputOwned)ampI2S.configureTX(24000,I2S_DATA_BIT_WIDTH_16BIT,I2S_SLOT_MODE_STEREO);p7OutputOwned=false;}','void phase7ReleaseSpeaker(){if(p7OutputOwned){neuralframeSpeaking(false);ampI2S.configureTX(24000,I2S_DATA_BIT_WIDTH_16BIT,I2S_SLOT_MODE_STEREO);}p7OutputOwned=false;}')
    source=source.replace('p7Component(components,"ws2812b","unconfirmed",true,"NO_ELECTRICAL_FEEDBACK");',
        'p7Component(components,"ws2812b","unconfirmed",neuralFrame.hardwareReady(),"LED_COUNT_UNCONFIRMED");')
    # Header copy only; the verified Sophie audio and original decoder source stay intact.
    adpcm=(stage/'SophieAdpcm.h')
    if not adpcm.exists():shutil.copyfile(firmware/'SophieAdpcm.h',adpcm)
    content=adpcm.read_text(encoding='utf-8')
    if 'neuralframeAmplitude(mono,count);' not in content:
        content=content.replace('      if(ampI2S.write((const uint8_t*)stereo,count*4)!=count*4)','      neuralframeAmplitude(mono,count);\n      if(ampI2S.write((const uint8_t*)stereo,count*4)!=count*4)')
    adpcm.write_text(content,encoding='utf-8')
    # LED-off commands are preferences and cannot suppress safety feedback.
    source=source.replace('  nfState.installed=alexPackageInstalled;','  nfState.installed=alexPackageInstalled;')
    return source
