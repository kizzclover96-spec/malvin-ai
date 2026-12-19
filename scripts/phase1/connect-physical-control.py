"""Connect the owner-approved GPIO47 control to verified native requests; no live activation."""
from pathlib import Path
import argparse
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);a=p.parse_args();fw=a.firmware_root
header=fw/'Phase1SecureBle.h';s=header.read_text()
if '#include "Phase1PhysicalRequest.h"' not in s:s=s.replace('#include "Phase1BootstrapVerifier.h"','#include "Phase1BootstrapVerifier.h"\n#include "Phase1PhysicalRequest.h"')
s=s.replace('bool phase1QueueNativePhysicalConfirmation();','bool phase1QueueNativePhysicalConfirmation(const Phase1PhysicalEvent&);\nbool phase1QueueNativeBootstrapChallenge();\nvoid phase1GetPhysicalStatus(Phase1PhysicalStatus&);')
header.write_text(s,newline='\n')
path=fw/'Phase1SecureBle.cpp';s=path.read_text()
if 'constexpr bool PHASE1_LIVE_BOOTSTRAP_ACTIVATION=false;' in s:raise SystemExit('GPIO47 native request-bound integration already applied.')
s=s.replace('uint8_t kind=0,operation=0;OwnedProof','uint8_t kind=0,operation=0;Phase1PhysicalEvent physical;OwnedProof')
s=s.replace('constexpr bool PHASE1_LIVE_APPLICATION_ACTIVATION=false;','constexpr bool PHASE1_LIVE_APPLICATION_ACTIVATION=false;\nconstexpr bool PHASE1_LIVE_BOOTSTRAP_ACTIVATION=false;\nPhase1PhysicalStatus physicalStatus;')
s=s.replace('if(xTaskGetCurrentTaskHandle()!=worker)return false;','if(!PHASE1_LIVE_BOOTSTRAP_ACTIVATION||xTaskGetCurrentTaskHandle()!=worker)return false;')
old='if(item->kind==1){';start=s.index(old,s.index('void nativeControl(){'));end=s.index('\n else if(item->kind==2)',start)
s=s[:start]+'''if(item->kind==1){
  Phase1PhysicalRequest request;uint8_t nonce[32],oroot[32],troot[32];Phase1BootstrapOwner before{},after{};
  bool matched=bootstrapController.pendingRequest(request)&&request.id==item->physical.requestId&&request.kind==item->physical.kind;
  bool scoped=matched&&bootstrapController.physicalChallenge(nonce)&&nativeStore.read(before,oroot,troot);
  bool ok=scoped&&bootstrapController.physicalEvent(item->physical);
  if(matched){portENTER_CRITICAL(&mux);physicalStatus.resultId=item->physical.requestId;physicalStatus.result=ok?1:PHASE1_LIVE_BOOTSTRAP_ACTIVATION?2:3;resetRequested=true;portEXIT_CRITICAL(&mux);}
  if(ok&&nativeStore.read(after,oroot,troot)&&after.epoch==before.epoch+1)publishNativeProof("BOOTACK1",nonce,true);
 }'''+s[end:]
s=s.replace('void nativeControl(){\n NativeControl* item=', '''void nativeControl(){
 Phase1PhysicalRequest latest;bootstrapController.pendingRequest(latest);portENTER_CRITICAL(&mux);physicalStatus.request=latest;portEXIT_CRITICAL(&mux);
 NativeControl* item=''')
s=s.replace(' memset(item,0,sizeof(*item));heap_caps_free(item);',''' else if(item->kind==7){uint8_t nonce[32];if(bootstrapController.openChallenge()&&bootstrapController.physicalChallenge(nonce))publishNativeProof("BOOTPHY1",nonce,false);}
 bootstrapController.pendingRequest(latest);portENTER_CRITICAL(&mux);physicalStatus.request=latest;portEXIT_CRITICAL(&mux);
 memset(item,0,sizeof(*item));heap_caps_free(item);''')
start=s.index('bool phase1QueueNativePhysicalConfirmation(){');end=s.index('\nbool phase1QueueBootstrapProposal',start)
s=s[:start]+'''bool phase1QueueNativePhysicalConfirmation(const Phase1PhysicalEvent& event){
 Phase1PhysicalStatus status;phase1GetPhysicalStatus(status);uint64_t now=alextls_millis(),hold=phase1PhysicalHoldMs(event.kind);
 if(!event.requestId||!hold||event.requestId!=status.request.id||event.kind!=status.request.kind||event.pressedAt<status.request.verifiedAt||event.confirmedAt<event.pressedAt||event.confirmedAt-event.pressedAt<hold||event.confirmedAt>now||now-event.confirmedAt>1000||now>=status.request.expiresAt)return false;
 auto* item=allocateControl(1);if(!item)return false;item->physical=event;bool queued=queueControl(item);
 if(queued){portENTER_CRITICAL(&mux);resetRequested=true;portEXIT_CRITICAL(&mux);}return queued;
}
bool phase1QueueNativeBootstrapChallenge(){return queueControl(allocateControl(7));}
void phase1GetPhysicalStatus(Phase1PhysicalStatus& out){portENTER_CRITICAL(&mux);out=physicalStatus;portEXIT_CRITICAL(&mux);}
'''+s[end:]
assert 'bootstrapController.physicalEvent();' not in s
path.write_text(s,newline='\n');print('GPIO47 request-bound physical events connected; bootstrap and application activation remain false.')
