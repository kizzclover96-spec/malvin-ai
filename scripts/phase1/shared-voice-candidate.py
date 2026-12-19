from pathlib import Path
import shutil
def connect(source,stage):
    shutil.copyfile(Path(__file__).with_name('SharedVoice.h'),stage/'SharedVoice.h')
    shutil.copyfile(Path(__file__).with_name('SharedVoiceTransfer.h'),stage/'SharedVoiceTransfer.h')
    marker='bool validatePackageFile(File& f, String& bodySha, uint32_t& dataStart, bool legacy) {'
    assert source.count(marker)==1
    source=source.replace(marker,'#include "SharedVoice.h"\n'+marker)
    source=source.replace('  codecs.add("adpcm_ima_wav");','  codecs.add("adpcm_ima_wav");\n  codecs.add("shared_voice_v1");')
    marker='  const char* coreVoiceIds[]='
    assert source.count(marker)==1
    source=source.replace(marker,'''  if(!voiceManifest["external"].isNull()){
    ManifestDocument library(0);uint32_t start=0;
    JsonObject ref=voiceManifest["external"];
    return root["resources"].size()==0 && voiceManifest["responses"].size()==0 &&
      ref["id"]==selectedVoice["packId"] && ref["version"]==selectedVoice["packVersion"] &&
      resolveSharedVoice(ref,library,start);
  }
'''+marker)
    marker='  if (type == MSG_COMMIT) {'
    assert source.count(marker)==1
    source=source.replace(marker,'''  if(type==MSG_COMMIT && transferVerified){
    File pending=SPIFFS.open(slots[stagingSlot],"r");String pendingSha;
    transferVerified=validatePackageFile(pending,pendingSha,stagedDataStart,false)&&pendingSha==transferExpectedSha;
    if(!transferVerified){sendTransferError(seq,"VOICE_OR_PACKAGE_INVALID","Activation verification failed; existing installation retained.");return true;}
  }
'''+marker)
    marker='  JsonArray rs=alexManifestDoc["resources"].as<JsonArray>(); JsonObject found;'
    assert source.count(marker)==1
    source=source.replace(marker,'''  ManifestDocument shared(0);uint32_t voiceStart=activeDataStart;
  String voiceFile=slots[activeSlot];
  if(!alexManifestDoc["voiceManifest"]["external"].isNull()){
    JsonObject ref=alexManifestDoc["voiceManifest"]["external"];
    if(!resolveSharedVoice(ref,shared,voiceStart))return;
    voiceFile=sharedVoicePath(ref["sha256"].as<String>());
  }
  JsonArray rs=shared.capacity()?shared["resources"].as<JsonArray>():alexManifestDoc["resources"].as<JsonArray>(); JsonObject found;''')
    source=source.replace('uint32_t off=activeDataStart+found["offset"]','uint32_t off=voiceStart+found["offset"]')
    source=source.replace('File f=SPIFFS.open(slots[activeSlot],"r"); if(!f||!f.seek(off))','File f=SPIFFS.open(voiceFile,"r"); if(!f||!f.seek(off))')
    # phraseText checks presence for numerical composition, using the same verified library.
    marker='String phraseText(const String& id) {'
    source=source.replace(marker,marker+'''
  if(!alexManifestDoc["voiceManifest"]["external"].isNull()){
    ManifestDocument doc(0);uint32_t start=0;
    if(!resolveSharedVoice(alexManifestDoc["voiceManifest"]["external"],doc,start))return String();
    for(JsonObject r:doc["resources"].as<JsonArray>())if(r["id"]==id)return id;
    return String();
  }
''')
    marker='// Main-loop-only wrapper around the original ANTP parser/staging/activation code.'
    assert marker in source
    source=source.replace(marker,'#include "SharedVoiceTransfer.h"\n'+marker)
    marker=' uint8_t type=input[2];String expectedHash=hexBytes(approvedHash,32);'
    assert source.count(marker)==1
    source=source.replace(marker,marker+'''
 bool voiceBegin=false;
 if(type==MSG_BEGIN){StaticJsonDocument<512> request;if(deserializeJson(request,input+6,length))return false;voiceBegin=request["kind"]=="voice"||request["kind"]=="voice-remove";}
 if(voiceBegin||(voiceBusy()&&type!=MSG_HELLO&&type!=MSG_STATUS)){
   if(!phase1MainLoopOperationCurrent(purpose))return false;
   p1InstallerContext=true;p1InstallerResponse=out;p1InstallerCapacity=capacity;p1InstallerUsed=0;
   bool handled=sharedVoiceFrame(type,input[3],input+6,length,expectedHash,approvedBytes);
   p1InstallerContext=false;p1InstallerResponse=nullptr;used=p1InstallerUsed;p1InstallerUsed=p1InstallerCapacity=0;
   return handled&&used>0&&phase1MainLoopOperationCurrent(purpose);
 }
''')
    return source
