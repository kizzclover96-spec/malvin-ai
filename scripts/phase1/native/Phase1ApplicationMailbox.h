#pragma once
#include "Phase1ApplicationRouter.h"
#include <atomic>
#include <string.h>

// One bounded native worker/main-loop handoff. No concurrent SPIFFS, sensor or I2S
// mutation on the crypto worker. External authorization is rechecked by both sides.
class Phase1ApplicationMailbox {
 enum : unsigned { EMPTY, WRITING, READY, RUNNING, DONE, ABANDONED, CANCELLED };
 std::atomic<unsigned> state_{EMPTY};std::atomic<bool> revoked_{false};
 uint8_t input_[1000]{},output_[1000]{};size_t inputSize_=0,outputSize_=0;Phase1Purpose purpose_=PHASE1_HARDWARE;uint64_t deadline_=0;bool result_=false;
 void wipe(){memset(input_,0,sizeof(input_));memset(output_,0,sizeof(output_));inputSize_=outputSize_=0;result_=false;}
public:
 bool submit(Phase1Purpose purpose,const uint8_t* input,size_t size,uint64_t now){
  if(!input||!size||size>1000||now>UINT64_MAX-2000)return false;unsigned expected=EMPTY;if(!state_.compare_exchange_strong(expected,WRITING))return false;
  revoked_.store(false);memcpy(input_,input,size);inputSize_=size;purpose_=purpose;deadline_=now+2000;state_.store(READY);return true;
 }
 bool active(uint64_t now)const{return !revoked_.load()&&now<deadline_;}
 void service(Phase1ApplicationRouter& router,uint64_t now){
  unsigned expected=READY;if(!state_.compare_exchange_strong(expected,RUNNING))return;
  result_=active(now)&&router.dispatch(purpose_,input_,inputSize_,output_,sizeof(output_),outputSize_);
  // The native handler must additionally call its operation gate immediately before
  // each side effect and between bounded chunks. A cancelled result is never delivered.
  expected=RUNNING;if(!state_.compare_exchange_strong(expected,DONE)){wipe();state_.store(EMPTY);}
 }
 bool collect(uint8_t* output,size_t capacity,size_t& used,uint64_t now){
  used=0;if(state_.load()!=DONE)return false;bool ok=active(now)&&result_&&output&&outputSize_<=capacity;
  if(ok){memcpy(output,output_,outputSize_);used=outputSize_;}wipe();state_.store(EMPTY);return ok;
 }
 bool finished()const{return state_.load()==DONE;}
 void cancel(){
  revoked_.store(true);
  unsigned state=state_.load();for(;;){
   if(state==EMPTY||state==ABANDONED||state==CANCELLED)return;
   if(state==RUNNING){if(state_.compare_exchange_weak(state,ABANDONED))return;}
   else if(state==READY||state==DONE){if(state_.compare_exchange_weak(state,CANCELLED)){wipe();state_.store(EMPTY);return;}}
   else return; // submit is exclusively crypto-worker owned, never cancelled concurrently during WRITING.
  }
 }
};
