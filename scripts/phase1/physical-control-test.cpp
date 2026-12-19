#include "Phase1PhysicalConfirmation.h"
#include "Phase1BootstrapController.h"
#include "native-vectors.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <sys/random.h>
static int checks=0,commits=0;static int64_t clockMs=1000;static bool permitCommit=true;static uint8_t entropy[32];
extern "C" int64_t alextls_millis(){return clockMs;}
extern "C" int alextls_random(void*,unsigned char*out,size_t size){if(size==32){memcpy(out,entropy,32);return 0;}return getrandom(out,size,0)==(long)size?0:-1;}
extern "C" void* alextls_calloc(size_t n,size_t size){return size&&n<=196608/size?calloc(n,size):nullptr;}
extern "C" void alextls_free(void*p){free(p);}
bool phase1IsSecureWorker(){return true;}
struct Store:Phase1BootstrapStorage{
 Phase1BootstrapOwner state{};Store(){memset(state.device,1,16);memset(state.deviceIdentity,6,32);}
 bool read(Phase1BootstrapOwner&out,uint8_t*owner,uint8_t*time)override{out=state;memcpy(owner,ownerRoot,32);memcpy(time,timeRoot,32);return true;}
 bool compareAndCommit(uint64_t revision,const Phase1BootstrapOwner&next)override{if(state.revision!=revision)return false;state=next;commits++;return true;}
};
bool phase1ConfirmVerifiedBootstrapFromPhysicalEvent(const Phase1VerifiedBootstrap&proof,Phase1BootstrapStorage&store){
 if(!permitCommit)return false;Phase1BootstrapOwner before,next;uint8_t owner[32],time[32];Phase1VerifiedUtc verified;
 return store.read(before,owner,time)&&proof.matchesNativeRoots(owner,time)&&proof.candidateAfterPhysicalConfirmation(clockMs,before,next,verified)&&store.compareAndCommit(before.revision,next);
}
bool phase1CommitVerifiedTimeSeed(const Phase1VerifiedUtc&,Phase1BootstrapStorage&){return false;}
#define CHECK(condition,name) do{if(!(condition)){printf("FAIL %s\n",name);return 1;}checks++;printf("PASS %s\n",name);}while(0)
static bool enrollment(Phase1BootstrapController&c){memcpy(entropy,nonce,32);clockMs=1000;if(!c.openChallenge())return false;clockMs=1001;return c.propose(grant,anchor,seed,participation,1);}
int main(){
 Phase1PhysicalConfirmation button;Phase1PhysicalEvent event;Phase1PhysicalRequest none;
 CHECK(button.configure(47,true)&&button.pin()==47,"owner-approved GPIO47 accepted");
 CHECK(!button.sample(none,true,1000,event)&&!button.sample(none,true,10000,event),"idle press cannot open challenge or confirm security action");
 button.reset();button.configure(47,true);Phase1PhysicalRequest request{1,1000,121000,Phase1PhysicalKind::Enrollment};
 button.sample(request,true,1000,event);CHECK(!button.sample(request,true,10000,event),"button held before verified request must be released");
 button.sample(request,false,10010,event);button.sample(request,false,10040,event);button.sample(request,true,10045,event);CHECK(!button.sample(request,true,14000,event),"release bounce cannot arm a confirmation");
 button.sample(request,false,14010,event);button.sample(request,false,14060,event);button.sample(request,true,14100,event);button.sample(request,true,14150,event);
 CHECK(!button.sample(request,true,17149,event),"enrollment rejects hold below three seconds");
 CHECK(button.sample(request,true,17150,event)&&event.requestId==1&&event.pressedAt==14150&&event.kind==Phase1PhysicalKind::Enrollment,"enrollment confirms after debounced three-second fresh hold");
 CHECK(!button.sample(request,true,20000,event),"held button cannot repeat confirmation");button.sample(request,false,20010,event);button.sample(request,false,20060,event);button.sample(request,true,20100,event);CHECK(!button.sample(request,true,25000,event),"same request is one-shot even after another press");
 request={2,26000,121000,Phase1PhysicalKind::Revocation};button.sample(request,true,26000,event);CHECK(!button.sample(request,true,32000,event),"new request cannot inherit a held button");
 button.sample(request,false,32010,event);button.sample(request,false,32060,event);button.sample(request,true,32100,event);button.sample(request,true,32150,event);
 CHECK(!button.sample(request,true,35150,event),"revocation is not confirmed by enrollment hold length");
 CHECK(!button.sample(request,true,37149,event)&&button.sample(request,true,37150,event),"revocation requires full debounced five-second hold");
 request={3,40000,44000,Phase1PhysicalKind::Revocation};button.sample(request,false,40000,event);button.sample(request,false,40050,event);button.sample(request,true,40100,event);button.sample(request,true,40150,event);CHECK(!button.sample(request,true,45150,event),"expired request cannot be confirmed");
 request={4,50000,121000,Phase1PhysicalKind::Enrollment};button.sample(request,false,50000,event);button.sample(request,false,50050,event);button.sample(request,true,50100,event);button.sample(request,true,50150,event);button.sample(none,true,52000,event);CHECK(!button.sample(none,true,55000,event),"request cancellation terminates in-flight hold");
 CHECK(!button.sample(request,true,1,event)&&button.pin()==-1,"monotonic rollback disables input");
 Store store;Phase1BootstrapController controller(store);Phase1PhysicalRequest pending;
 CHECK(!controller.pendingRequest(pending)&&!controller.physicalEvent({1,1000,5000,Phase1PhysicalKind::Enrollment})&&commits==0,"native controller ignores unrequested confirmation");
 memcpy(entropy,nonce,32);clockMs=1000;CHECK(controller.openChallenge()&&!controller.pendingRequest(pending),"challenge preparation alone is not a valid pending security request");
 uint8_t corrupted[240];memcpy(corrupted,grant.body,240);corrupted[239]^=1;auto invalid=grant;invalid.body=corrupted;clockMs=1001;
 CHECK(!controller.propose(invalid,anchor,seed,participation,1)&&!controller.pendingRequest(pending),"invalid cryptographic proposal never arms button");
 CHECK(enrollment(controller)&&controller.pendingRequest(pending),"real Mbed TLS enrollment validation arms request");
 clockMs=5000;CHECK(!controller.physicalEvent({pending.id,1002,4001,Phase1PhysicalKind::Enrollment})&&commits==0,"worker independently rejects short hold");
 CHECK(!controller.physicalEvent({pending.id,1002,4002,Phase1PhysicalKind::Revocation})&&commits==0,"worker rejects mismatched operation kind");
 CHECK(!controller.physicalEvent({pending.id,999,4999,Phase1PhysicalKind::Enrollment})&&commits==0,"press must begin after crypto validation");
 CHECK(!controller.physicalEvent({pending.id,1002,6000,Phase1PhysicalKind::Enrollment}),"future event timestamp rejected");
 Phase1PhysicalEvent old{pending.id,1500,4500,Phase1PhysicalKind::Enrollment};
 CHECK(enrollment(controller)&&controller.pendingRequest(pending)&&pending.id!=old.requestId,"replacement request gets independent generation");
 clockMs=5000;CHECK(!controller.physicalEvent(old)&&commits==0,"old queued hold cannot confirm replacement request");
 CHECK(controller.physicalEvent({pending.id,1500,4500,Phase1PhysicalKind::Enrollment})&&commits==1&&store.state.epoch==1,"valid request-bound physical event commits verified enrollment");
 CHECK(!controller.physicalEvent({pending.id,1500,4500,Phase1PhysicalKind::Enrollment})&&commits==1,"replaying committed event cannot execute again");
 Phase1VerifiedUtc trusted;CHECK(phase1CheckTimeSeed(coldAnchor,coldSeed,timeRoot,fresh,store.state,0,1,trusted),"verified independent time retained for revocation fixture");
 memcpy(entropy,revokeNonce,32);clockMs=6000;CHECK(controller.openChallenge(),"revocation challenge prepared without security mutation");clockMs=6001;
 CHECK(!controller.proposeRevocation(badRevocation,trusted)&&!controller.pendingRequest(pending),"phone-only signature cannot arm revocation");
 CHECK(controller.proposeRevocation(revocation,trusted)&&controller.pendingRequest(pending)&&pending.kind==Phase1PhysicalKind::Revocation,"real owner-admin signature arms revocation");
 clockMs=10000;CHECK(!controller.physicalEvent({pending.id,6500,9500,Phase1PhysicalKind::Revocation})&&commits==1,"native controller also enforces five-second revocation hold");
 clockMs=12000;CHECK(controller.physicalEvent({pending.id,6500,11500,Phase1PhysicalKind::Revocation})&&commits==2&&store.state.epoch==2,"valid five-second event revokes through existing verifier and CAS");
 CHECK(!controller.physicalEvent({pending.id,6500,11500,Phase1PhysicalKind::Revocation})&&commits==2,"revocation replay has no effect");
 Store blockedStore;Phase1BootstrapController blocked(blockedStore);CHECK(enrollment(blocked)&&blocked.pendingRequest(pending),"blocked activation fixture has verified pending request");
 permitCommit=false;clockMs=5000;CHECK(!blocked.physicalEvent({pending.id,1500,4500,Phase1PhysicalKind::Enrollment})&&commits==2&&!blocked.pendingRequest(pending),"activation gate denial never commits and consumes request");permitCommit=true;
 CHECK(enrollment(blocked)&&blocked.pendingRequest(pending),"expiry fixture independently armed");clockMs=121000;CHECK(!blocked.physicalEvent({pending.id,1500,4500,Phase1PhysicalKind::Enrollment})&&commits==2,"expired native request cannot commit");
 printf("PHYSICAL_CONTROL_CHECKS=%d\n",checks);return 0;
}
