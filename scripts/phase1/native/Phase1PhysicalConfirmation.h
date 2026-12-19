#pragma once
#include "Phase1PhysicalRequest.h"
// Pure native input filter. A pending ID can only originate after backend/native
// cryptographic validation; it is not itself an authorization credential.
class Phase1PhysicalConfirmation {
 int pin_=-1;Phase1PhysicalRequest request_{};bool raw_=false,released_=false,sent_=false;uint64_t changed_=0,held_=0,last_=0;
 static bool occupied(int p){const int pins[]={1,2,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,38,39,41,42};for(int v:pins)if(p==v)return true;return false;}
 void forget(){request_={};released_=sent_=false;held_=0;}
public:
 bool configure(int pin,bool reviewed){reset();if(!reviewed||pin<0||pin>48||occupied(pin)||pin==0||pin==3||pin==45||pin==46||pin==19||pin==20||(pin>=22&&pin<=37))return false;pin_=pin;return true;}
 void reset(){pin_=-1;forget();raw_=false;changed_=last_=0;}
 int pin()const{return pin_;}
 bool waitingRelease()const{return request_.id&&!released_&&!sent_;}
 bool holding()const{return request_.id&&held_&&!sent_;}
 bool submitted()const{return sent_;}
 bool sample(const Phase1PhysicalRequest& request,bool pressed,uint64_t now,Phase1PhysicalEvent& event){
  event={};if(pin_<0)return false;if(now<last_){reset();return false;}last_=now;
  uint64_t threshold=phase1PhysicalHoldMs(request.kind);
  if(!request.id||!threshold||request.verifiedAt>now||now>=request.expiresAt||request.expiresAt-request.verifiedAt>120000){forget();return false;}
  if(request.id!=request_.id||request.kind!=request_.kind||request.verifiedAt!=request_.verifiedAt||request.expiresAt!=request_.expiresAt){
   request_=request;raw_=pressed;released_=sent_=false;held_=0;changed_=now;return false;
  }
  if(pressed!=raw_){raw_=pressed;changed_=now;held_=0;}
  if(now-changed_<50)return false;
  if(!pressed){released_=true;held_=0;return false;}
  if(!released_||sent_)return false;
  if(!held_)held_=now;
  if(now-held_<threshold)return false;
  event={request.id,held_,now,request.kind};sent_=true;released_=false;return true;
 }
};
