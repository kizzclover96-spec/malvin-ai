#include "Phase1PhysicalConfirmation.h"
#include "Phase1SecureBle.h"
#include <Arduino.h>
#include <esp_timer.h>
#if __has_include("Phase1PhysicalInputConfig.h")
#include "Phase1PhysicalInputConfig.h"
#endif
namespace {Phase1PhysicalConfirmation control;bool activeLow=true;Phase1PhysicalStatus status;uint64_t lastResult=0,feedbackFor=0,feedbackUntil=0,failedQueue=0;uint8_t feedbackResult=0;}
void phase1BeginPhysicalInput(){
#if defined(ALEX_PHASE1_PHYSICAL_INPUT_REVIEWED) && defined(ALEX_PHASE1_CONFIRM_GPIO) && defined(ALEX_PHASE1_CONFIRM_ACTIVE_LOW)
 if(ALEX_PHASE1_PHYSICAL_INPUT_REVIEWED==1&&control.configure(ALEX_PHASE1_CONFIRM_GPIO,true)){activeLow=bool(ALEX_PHASE1_CONFIRM_ACTIVE_LOW);pinMode(control.pin(),activeLow?INPUT_PULLUP:INPUT_PULLDOWN);}
#endif
}
void phase1PollPhysicalInput(){
 if(control.pin()<0)return;uint64_t now=uint64_t(esp_timer_get_time())/1000;phase1GetPhysicalStatus(status);
 if(status.resultId&&status.resultId!=lastResult){lastResult=status.resultId;feedbackFor=lastResult;feedbackResult=status.result;feedbackUntil=now+1200;}
 Phase1PhysicalEvent event;bool pressed=bool(digitalRead(control.pin()))!=activeLow;
 if(control.sample(status.request,pressed,now,event)&&!phase1QueueNativePhysicalConfirmation(event)){failedQueue=status.request.id;feedbackFor=failedQueue;feedbackResult=2;feedbackUntil=now+1200;}
}
// Color overlay only: the candidate's existing ledUpdate()/NeoPixel driver owns all output.
bool phase1PhysicalLedFeedback(uint8_t& r,uint8_t& g,uint8_t& b){
 uint64_t now=uint64_t(esp_timer_get_time())/1000;
 if(now<feedbackUntil&&(!status.request.id||status.request.id==feedbackFor)){
  r=feedbackResult==1?0:64;g=feedbackResult==1?64:0;b=feedbackResult==3?64:0;return true;
 }
 if(!status.request.id||now>=status.request.expiresAt)return false;
 if(failedQueue==status.request.id){r=now%600<300?64:8;g=b=0;return true;}
 uint8_t level=control.holding()?64:(now%800<400?32:8);
 r=status.request.kind==Phase1PhysicalKind::Revocation?level:0;g=status.request.kind==Phase1PhysicalKind::Revocation?uint8_t(level/2):0;b=status.request.kind==Phase1PhysicalKind::Enrollment?level:0;
 if(control.submitted()){r=0;g=b=32;}return true;
}
