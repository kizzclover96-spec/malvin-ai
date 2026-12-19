#pragma once
static File voiceTransfer;
static String voiceTarget;
static uint32_t voiceTotal=0,voiceNext=0;
static bool voiceVerified=false;
static bool voiceBusy(){return voiceTarget.length()!=0;}
static void resetVoiceTransfer(bool remove){
  if(voiceTransfer)voiceTransfer.close();
  if(remove)SPIFFS.remove("/voice.part");
  voiceTarget="";voiceTotal=voiceNext=0;voiceVerified=false;
}
static bool sharedVoiceFrame(uint8_t type,uint8_t seq,const uint8_t* payload,uint16_t len,const String& approved,uint32_t approvedBytes){
  if(!phase1CandidateInstallerContext()||!fsOk||!prefsOk||stagingSlot>=0)return false;
  transferActive=true;transferLastFrameAt=millis();
  StaticJsonDocument<512> response;response["ok"]=false;
  if(type==MSG_BEGIN){
    StaticJsonDocument<512> request;if(deserializeJson(request,payload,len)||(request["kind"]!="voice"&&request["kind"]!="voice-remove")||
       request["sha256"]!=approved||request["size"]!=approvedBytes)return false;
    if(request["kind"]=="voice-remove"){
      if(voiceBusy())return false;
      response["ok"]=removeSharedVoice(approved);
      replyTransferJson(MSG_BEGIN_ACK,seq,response);return true;
    }
    ManifestDocument doc(0);uint32_t start=0;File existing=SPIFFS.open(sharedVoicePath(approved),"r");
    if(existing){
      if(existing.size()!=approvedBytes||!verifySharedVoice(existing,approved,doc,start))return false;
      response["ok"]=true;response["already"]=true;
      replyTransferJson(MSG_BEGIN_ACK,seq,response);return true;
    }
    if(voiceBusy()&&voiceTarget==approved&&voiceTotal==approvedBytes){
      if(!voiceTransfer&&!voiceVerified){resetVoiceTransfer(true);response["code"]="RESTART_REQUIRED";replyTransferJson(MSG_BEGIN_ACK,seq,response);return true;}
      response["ok"]=true;response["resumeOffset"]=voiceNext;
    }else{
      if(voiceBusy())return false;
      uint32_t used=SPIFFS.usedBytes(),total=SPIFFS.totalBytes(),budget=total*3/4;
      if(SPIFFS.exists("/voice.part")){File stale=SPIFFS.open("/voice.part","r");used-=min(used,uint32_t(stale.size()));stale.close();}
      if(used>budget||approvedBytes>budget-used){response["code"]="NO_SPACE";}
      else{
        voiceTransfer=SPIFFS.open("/voice.part","w");
        if(voiceTransfer){voiceTarget=approved;voiceTotal=approvedBytes;voiceNext=0;response["ok"]=true;response["resumeOffset"]=0;}
      }
    }
    replyTransferJson(MSG_BEGIN_ACK,seq,response);return true;
  }
  if(!voiceBusy()||voiceTarget!=approved||voiceTotal!=approvedBytes)return false;
  if(type==MSG_DATA){
    if(len<=4)return false;
    uint32_t offset=getU32(payload),count=len-4;
    if(offset<voiceNext&&count<=voiceNext-offset){
      uint8_t prior[1024];voiceTransfer.flush();File check=SPIFFS.open("/voice.part","r");
      if(count>sizeof(prior)||!check.seek(offset)||check.read(prior,count)!=count||memcmp(prior,payload+4,count))return false;
      uint8_t ack[4];putU32(ack,voiceNext);sendTransferFrame(MSG_ACK,seq,ack,4);return true;
    }
    if(offset!=voiceNext||count>voiceTotal-voiceNext)return false;
    if(!voiceTransfer||voiceTransfer.write(payload+4,len-4)!=len-4){resetVoiceTransfer(true);return false;}
    voiceNext+=len-4;voiceTransfer.flush();
    if(SPIFFS.usedBytes()>SPIFFS.totalBytes()*3/4){resetVoiceTransfer(true);sendTransferError(seq,"NO_SPACE","Voice staging exceeds filesystem reserve.");return true;}
    uint8_t ack[4];putU32(ack,voiceNext);sendTransferFrame(MSG_ACK,seq,ack,4);return true;
  }
  if(len)return false;
  if(type==MSG_END){
    if(voiceTransfer){voiceTransfer.flush();voiceTransfer.close();}
    File file=SPIFFS.open("/voice.part","r");ManifestDocument doc(0);uint32_t start=0;
    voiceVerified=voiceNext==voiceTotal&&file.size()==voiceTotal&&verifySharedVoice(file,voiceTarget,doc,start);
    response["ok"]=voiceVerified;replyTransferJson(MSG_VERIFY,seq,response);return true;
  }
  if(type==MSG_ABORT){resetVoiceTransfer(true);response["ok"]=true;replyTransferJson(MSG_ABORT_ACK,seq,response);return true;}
  if(type==MSG_COMMIT){
    File pending=SPIFFS.open("/voice.part","r");ManifestDocument doc(0);uint32_t start=0;
    bool current=voiceVerified&&pending.size()==voiceTotal&&verifySharedVoice(pending,voiceTarget,doc,start);
    pending.close();
    if(current&&SPIFFS.usedBytes()<=SPIFFS.totalBytes()*3/4&&!SPIFFS.exists(sharedVoicePath(voiceTarget))&&SPIFFS.rename("/voice.part",sharedVoicePath(voiceTarget))){
      response["ok"]=true;response["sha256"]=voiceTarget;response["bytes"]=voiceTotal;
      resetVoiceTransfer(false);
    }
    replyTransferJson(MSG_COMMIT_ACK,seq,response);return true;
  }
  return false;
}
