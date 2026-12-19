#pragma once
#include "NeuralFrame.h"
#include "NeuralFrameHardware.h"
#include <atomic>
bool phase1ApplicationLinkCurrent();
bool phase1CandidateInstallerContext();
static neuralframe::Controller neuralFrame;
static neuralframe::State nfState;
static neuralframe::Preferences nfPreferences;
static bool nfStarted=false,nfStudio=false;
static uint32_t nfInstallAt=0,nfListenAt=0;
static uint32_t nfInstallationSize=0;
static unsigned nfSpeakingDepth=0;
static std::atomic<uint8_t> nfInteractionEvent{0}; // No LED/I2S work on recognizer callbacks.
static void neuralframeNotify(uint8_t event){nfInteractionEvent.store(event);}
static void neuralframeRejected(const char* code){
  if(!code)return;
  if(strstr(code,"AUTH")||strstr(code,"SECURITY")||strstr(code,"OWNER")){
    static uint32_t last=0;static bool seen=false;uint32_t now=millis();
    if(!seen||uint32_t(now-last)>=5000){neuralFrame.event(neuralframe::Event::Security,now);last=now;seen=true;}
  }else if(nfState.installing){nfState.installing=false;neuralFrame.event(neuralframe::Event::InstallFailed,millis());}
}
static bool neuralframeDecode(const uint8_t* in,size_t n,neuralframe::Preferences& p){
  if(n!=16||in[0]!=2||in[1]!=1||in[2]>10||in[3]<25||in[3]>200||in[4]>7)return false;
  for(unsigned i=5;i<16;i++)if(in[i]>1)return false;
  p.brightness=in[2]/100.f;p.speed=in[3]/100.f;p.pattern=neuralframe::Pattern(in[4]);
  p.enabled=in[5];p.rotate=in[6];p.voice=in[7];p.biometric=in[8];p.movement=in[9];p.environment=in[10];
  p.quiet=in[11];p.sleep=in[12];p.sleepGlow=in[13];p.reducedMotion=in[14];p.powerSaving=in[15];return true;
}
static bool neuralframeJson(JsonVariant value,neuralframe::Preferences& p){
  if(!value.is<JsonObject>()||value.size()!=15||value["version"]!=1)return false;
  const char* names[]={"enabled","rotate","voice","biometric","movement","environment","quiet","sleep","sleepGlow","reducedMotion","powerSaving"};
  bool* flags[]={&p.enabled,&p.rotate,&p.voice,&p.biometric,&p.movement,&p.environment,&p.quiet,&p.sleep,&p.sleepGlow,&p.reducedMotion,&p.powerSaving};
  for(unsigned i=0;i<11;i++){if(!value[names[i]].is<bool>())return false;*flags[i]=value[names[i]];}
  if(!value["brightness"].is<float>()||!value["speed"].is<float>())return false;
  p.brightness=value["brightness"];p.speed=value["speed"];
  if(!(p.brightness>=0&&p.brightness<=.1f&&p.speed>=.25f&&p.speed<=2))return false;
  const char* patterns[]={"aurora","neural_pulse","ocean_flow","spectrum_drift","dual_flow","heartbeat","quiet_presence","intelligence_wave"};
  for(unsigned i=0;i<8;i++)if(value["pattern"]==patterns[i]){p.pattern=neuralframe::Pattern(i);return true;}
  return false;
}
static void neuralframeRender(){
  uint32_t now=millis();
  if(!nfStarted){
    neuralFrame.configure({neuralframe::PhysicalLedCount,!neuralframe::TopIsFirstPixel,neuralframe::LedWiringConfirmed,neuralframe::ProvisionalLedBudgetMa,1,20});
    uint8_t saved[16];neuralframe::Preferences previous;
    if(prefsOk&&prefs.getString("nf-package","")==alexPackageSha&&prefs.getBytesLength("nf-light")==16&&prefs.getBytes("nf-light",saved,16)==16&&neuralframeDecode(saved,16,previous))nfPreferences=previous;
    neuralFrame.begin(now);nfStarted=true;
  }
  nfState.installed=alexPackageInstalled;
  nfState.sos=distressActive; // Existing distress state, no new emergency trigger.
  nfState.critical=!fsOk||!prefsOk;
  nfState.heartValid=hrOk&&skinTouch&&hrAvg>=30&&hrAvg<=230&&uint32_t(now-lastBeatSeen)<=6000;
  nfState.bpm=nfState.heartValid?hrAvg:0;
  static bool wasHr=false,wasImu=false;
  if(nfState.installed&&((wasHr&&!hrOk)||(wasImu&&!imuOk)))neuralFrame.event(neuralframe::Event::SensorFault,now);
  wasHr=hrOk;wasImu=imuOk;
  static bool wasLink=false;
  bool linked=phase1ApplicationLinkCurrent();
  if(linked&&!wasLink)neuralFrame.event(neuralframe::Event::Connected,now);
  if(!linked&&wasLink)neuralFrame.event(neuralframe::Event::Disconnected,now);
  wasLink=linked;
  if(!linked){
    nfStudio=false;
    if(nfState.installing){nfState.installing=false;neuralFrame.event(neuralframe::Event::InstallFailed,now);}
  }
  if(nfState.installing&&uint32_t(now-nfInstallAt)>30000){nfState.installing=false;neuralFrame.event(neuralframe::Event::InstallFailed,now);}
  nfState.studio=nfStudio&&phase1ApplicationLinkCurrent();
  auto interaction=nfInteractionEvent.exchange(0);
  if(interaction==1){nfState.interaction=neuralframe::Interaction::Listening;nfListenAt=now;neuralFrame.event(neuralframe::Event::Wake,now);}
  else if(interaction==2)nfState.interaction=neuralframe::Interaction::Processing;
  else if(interaction==3){nfState.interaction=neuralframe::Interaction::Standby;neuralFrame.event(neuralframe::Event::Cancelled,now);}
  if(nfState.interaction==neuralframe::Interaction::Listening&&uint32_t(now-nfListenAt)>15000)nfState.interaction=neuralframe::Interaction::Standby;
  uint8_t pr,pg,pb;
  bool physical=phase1PhysicalLedFeedback(pr,pg,pb);
  nfState.physical=physical;nfState.physicalColor={pr/64.f,pg/64.f,pb/64.f};
  auto effective=nfPreferences;if(ledMode==2)effective.enabled=false;
  neuralFrame.preferences(effective);neuralFrame.update(nfState);
  neuralframe::RGB pixels[neuralframe::MaxLeds];
  if(neuralFrame.render(now,pixels,neuralframe::MaxLeds)&&neuralFrame.hardwareReady()){
    for(unsigned i=0;i<neuralframe::PhysicalLedCount;i++)strip.setPixelColor(i,pixels[i].r,pixels[i].g,pixels[i].b);
    if(strip.canShow())strip.show();
  }
}
static void neuralframeSpeaking(bool start){
  if(start){nfSpeakingDepth++;neuralFrame.clear(neuralframe::Event::Completed);neuralFrame.clear(neuralframe::Event::Cancelled);nfState.interaction=neuralframe::Interaction::Speaking;}
  else if(nfSpeakingDepth){nfSpeakingDepth--;if(!nfSpeakingDepth){nfState.interaction=neuralframe::Interaction::Standby;neuralFrame.event(neuralframe::Event::Completed,millis());}}
  neuralframeRender();
}
struct NeuralFrameSpeechLease {NeuralFrameSpeechLease(){neuralframeSpeaking(true);}~NeuralFrameSpeechLease(){neuralframeSpeaking(false);}};
struct NeuralFrameProcessingLease {
 NeuralFrameProcessingLease(){nfState.interaction=neuralframe::Interaction::Processing;}
 ~NeuralFrameProcessingLease(){if(!nfSpeakingDepth)nfState.interaction=neuralframe::Interaction::Standby;}
};
static void neuralframeAmplitude(const int16_t* samples,size_t count){
  int peak=0;for(size_t i=0;i<count;i++){int v=samples[i];if(v<0)v=-v;if(v>peak)peak=v;}
  nfState.amplitude=peak/32768.f;neuralframeRender();
}
static void neuralframeInstaller(uint8_t type,const uint8_t* payload,uint16_t size){
  if(!phase1CandidateInstallerContext())return;
  nfInstallAt=millis();
  if(type==MSG_HELLO){StaticJsonDocument<256> hello;if(!deserializeJson(hello,payload,size)&&hello["host"]=="malvin-studio")nfStudio=true;}
  if(type==MSG_BEGIN){StaticJsonDocument<512> request;if(!deserializeJson(request,payload,size))nfInstallationSize=request["size"]|0u;}
}
static void neuralframeAck(const uint8_t* payload,size_t size){
 if(phase1CandidateInstallerContext()&&nfState.installing&&payload&&size==4){
   nfInstallAt=millis();nfState.progress=nfInstallationSize?float(getU32(payload))/nfInstallationSize:-1;
 }
}
static void neuralframeReceipt(uint8_t type,JsonDocument& document){
  if(!phase1CandidateInstallerContext())return;
  nfInstallAt=millis();
  if(type==MSG_BEGIN_ACK&&document["ok"]==true&&document["already"]!=true){nfState.installing=true;nfState.progress=0;}
  if(type==MSG_VERIFY&&document["ok"]!=true){nfState.installing=false;neuralFrame.event(neuralframe::Event::InstallFailed,millis());}
  if(type==MSG_COMMIT_ACK){nfState.installing=false;neuralFrame.event(document["ok"]==true?neuralframe::Event::Installed:neuralframe::Event::InstallFailed,millis());}
  if(type==MSG_ABORT_ACK){nfState.installing=false;neuralFrame.event(neuralframe::Event::InstallFailed,millis());}
}
