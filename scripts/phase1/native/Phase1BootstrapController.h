#pragma once
#include "Phase1BootstrapVerifier.h"
#include "Phase1Tls13.h"
#include "Phase1PhysicalRequest.h"
#include <string.h>
bool phase1IsSecureWorker();
bool phase1ConfirmVerifiedBootstrapFromPhysicalEvent(const Phase1VerifiedBootstrap&,Phase1BootstrapStorage&);
bool phase1CommitVerifiedTimeSeed(const Phase1VerifiedUtc&,Phase1BootstrapStorage&);

/** Sole crypto-worker coordinator. Preparing a public challenge does not attest
 * physical presence. Only a fresh request-bound button hold may commit a verified candidate. */
class Phase1BootstrapController {
public:
 explicit Phase1BootstrapController(Phase1BootstrapStorage& store):store_(store){}
 bool openChallenge(){
  if(!phase1IsSecureWorker())return false;cancel();Phase1BootstrapOwner state;uint8_t owner[32],time[32];
  if(!store_.read(state,owner,time)||alextls_random(nullptr,physical_,32)!=0)return false;
  opened_=alextls_millis();physicalOpen_=true;return true;
 }
 bool physicalChallenge(uint8_t out[32])const{
  uint64_t now=alextls_millis();if(!physicalOpen_||now<opened_||now-opened_>=120000||!out)return false;memcpy(out,physical_,32);return true;
 }
 bool pendingRequest(Phase1PhysicalRequest& request)const{
  request={};uint64_t now=alextls_millis();if(!pending_||now<request_.verifiedAt||now>=request_.expiresAt)return false;request=request_;return true;
 }
 bool physicalEvent(const Phase1PhysicalEvent& event){
  if(!phase1IsSecureWorker())return false;Phase1PhysicalRequest request;uint64_t now=alextls_millis();
  if(!pendingRequest(request)||event.requestId!=request.id||event.kind!=request.kind||event.pressedAt<request.verifiedAt||event.confirmedAt<event.pressedAt||event.confirmedAt>now||now-event.confirmedAt>1000||event.confirmedAt-event.pressedAt<phase1PhysicalHoldMs(request.kind))return false;
  // The verifier rechecks roots, durable owner/revision, trusted time and CAS.
  bool ok=phase1ConfirmVerifiedBootstrapFromPhysicalEvent(candidate_,store_);cancel();return ok;
 }
 bool propose(const Phase1SignedView& grant,const Phase1SignedView& anchor,const Phase1SignedView& seed,const Phase1SignedView& owner,uint8_t operation){
  if(!phase1IsSecureWorker()||pending_||!physicalOpen_||attempts_++>=4)return false;
  Phase1BootstrapInput input{};if(!store_.read(input.current,input.enrollmentAuthority,input.timeAuthority))return false;
  input.grant=grant;input.anchor=anchor;input.seed=seed;input.ownerProof=owner;input.operation=operation;
  memcpy(input.physicalNonce,physical_,32);input.physicalOpenedAt=opened_;input.now=alextls_millis();
  return phase1CheckBootstrap(input,candidate_)&&arm(Phase1PhysicalKind::Enrollment);
 }
 bool timeChallenge(uint8_t out[32]){
  if(!phase1IsSecureWorker()||!out)return false;uint64_t now=alextls_millis();
  if(!timeOpen_||now<timeOpened_||now-timeOpened_>=120000){if(alextls_random(nullptr,time_,32)!=0)return false;timeOpened_=now;timeOpen_=true;timeAttempts_=0;}
  memcpy(out,time_,32);return true;
 }
 bool acceptTime(const Phase1SignedView& authority,const Phase1SignedView& relay){
  if(!phase1IsSecureWorker()||!timeOpen_||timeAttempts_++>=4)return false;
  Phase1BootstrapOwner current;uint8_t ownerRoot[32],timeRoot[32];Phase1VerifiedUtc verified;
  if(!store_.read(current,ownerRoot,timeRoot)||!phase1CheckTimeSeed(authority,relay,timeRoot,time_,current,timeOpened_,alextls_millis(),verified))return false;
  timeOpen_=false;memset(time_,0,sizeof(time_));return phase1CommitVerifiedTimeSeed(verified,store_);
 }
 bool proposeRevocation(const Phase1SignedView& proof,const Phase1VerifiedUtc& trusted){
  if(!phase1IsSecureWorker()||pending_||!physicalOpen_||attempts_++>=4)return false;
  Phase1BootstrapOwner current;uint8_t ownerRoot[32],timeRoot[32];if(!store_.read(current,ownerRoot,timeRoot))return false;
  return phase1CheckRevocation(proof,physical_,current,ownerRoot,timeRoot,trusted,opened_,alextls_millis(),candidate_)&&arm(Phase1PhysicalKind::Revocation);
 }
 void cancel(){memset(physical_,0,sizeof(physical_));memset(time_,0,sizeof(time_));physicalOpen_=timeOpen_=pending_=false;attempts_=timeAttempts_=0;candidate_=Phase1VerifiedBootstrap();request_={};}
private:
 bool arm(Phase1PhysicalKind kind){
  uint64_t now=alextls_millis();if(sequence_==UINT64_MAX||now<opened_||now-opened_>=120000||opened_>UINT64_MAX-120000)return false;
  request_={++sequence_,now,opened_+120000,kind};pending_=true;return true;
 }
 Phase1BootstrapStorage& store_;Phase1VerifiedBootstrap candidate_{};Phase1PhysicalRequest request_{};
 uint8_t physical_[32]{},time_[32]{};uint64_t opened_=0,timeOpened_=0,sequence_=0;
 unsigned attempts_=0,timeAttempts_=0;bool physicalOpen_=false,timeOpen_=false,pending_=false;
};
