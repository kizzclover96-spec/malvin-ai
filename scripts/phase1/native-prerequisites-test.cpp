#include "Phase1NativeApprovals.h"
#include "Phase1PhysicalConfirmation.h"
#include "Phase1ApplicationMailbox.h"
#include "approval-vectors.h"
#include <cstdio>
#include <cstring>
static bool allowed=true,revoke=false;static int calls=0;
static bool gate(Phase1Purpose,const uint8_t*,size_t){return allowed;}
static bool handler(Phase1Purpose,const uint8_t*,size_t,uint8_t* out,size_t,size_t& n){calls++;out[0]=42;n=1;if(revoke)allowed=false;return true;}
static int count=0;
#define CHECK(condition,name) do{if(!(condition)){printf("FAIL %s\n",name);return 1;}printf("PASS %s\n",name);count++;}while(0)
int main(){
 Phase1BootstrapOwner s{};memset(s.device,0x11,16);memset(s.owner,0x22,16);memcpy(s.admin,ADMIN_PIN,32);memset(s.phone,0x55,32);s.epoch=1;s.revision=7;s.floor=UTC-1000;
 Phase1SignedView proof{INSTALL_BODY,ADMIN_KEY,INSTALL_SIG,sizeof(INSTALL_BODY),sizeof(ADMIN_KEY),sizeof(INSTALL_SIG)};
 Phase1InstallationApproval install;uint8_t nonce[32],hash[32];memset(nonce,0x77,32);memset(hash,0x88,32);
 CHECK(install.accept(proof,s,nonce,UTC,UTC+100,5000),"actual P256 package approval accepted");
 CHECK(install.permits(s,nonce,UTC+100,UTC+200,hash,4096),"exact package and capacity binding");
 hash[0]^=1;CHECK(!install.permits(s,nonce,UTC,UTC+100,hash,4096),"other package denied");hash[0]^=1;
 CHECK(!install.permits(s,nonce,UTC,UTC+100,hash,4097),"wrong package length denied");
 nonce[0]^=1;CHECK(!install.permits(s,nonce,UTC,UTC+100,hash,4096),"other session denied");nonce[0]^=1;
 s.epoch++;CHECK(!install.permits(s,nonce,UTC,UTC+100,hash,4096),"revoked epoch denied");s.epoch--;
 CHECK(!install.permits(s,nonce,UTC+120001,UTC+120002,hash,4096),"expired approval denied");
 install.installed();CHECK(!install.accept(proof,s,nonce,UTC,UTC+100,5000)&&!install.permits(s,nonce,UTC,UTC+100,hash,4096)&&install.permitsInstalledQuery(s,nonce,UTC,UTC+100),"consumed approval denies mutation but retains bounded idempotent status");install.clear();
 CHECK(!install.accept(proof,s,nonce,UTC,UTC+100,4000),"insufficient device storage denied");
 uint8_t altered[132];memcpy(altered,INSTALL_BODY,132);altered[80]^=1;proof.body=altered;CHECK(!install.accept(proof,s,nonce,UTC,UTC+100,5000),"tampered package proof denied");proof.body=INSTALL_BODY;
 Phase1SignedView capability{CAP_BODY,ADMIN_KEY,CAP_SIG,sizeof(CAP_BODY),sizeof(ADMIN_KEY),sizeof(CAP_SIG)};uint32_t permissions;
 CHECK(phase1CheckCapabilityApproval(capability,s,nonce,UTC,UTC+100,permissions)&&permissions==0x11,"separate signed capability grant accepted");
 s.revision++;CHECK(!phase1CheckCapabilityApproval(capability,s,nonce,UTC,UTC+100,permissions)&&permissions==0,"capability CAS replay denied");s.revision--;
 capability.body=BAD_CAP_BODY;capability.signature=BAD_CAP_SIG;capability.signatureSize=sizeof(BAD_CAP_SIG);CHECK(!phase1CheckCapabilityApproval(capability,s,nonce,UTC,UTC+100,permissions),"broad durable installation permission denied");
 Phase1PhysicalConfirmation button;Phase1PhysicalEvent event;Phase1PhysicalRequest request;CHECK(button.pin()==-1&&!button.sample(request,true,10000,event),"unconfigured physical control disabled");
 CHECK(!button.configure(8,true)&&!button.configure(0,true)&&!button.configure(19,true)&&!button.configure(22,true)&&!button.configure(26,true),"occupied invalid strap USB and memory pins rejected");
 CHECK(!button.configure(47,false),"unreviewed input rejected");
 CHECK(button.configure(47,true),"approved GPIO47 configured in controlled input fixture");
 request={1,0,120000,Phase1PhysicalKind::Enrollment};button.sample(request,true,0,event);button.sample(request,true,100,event);CHECK(!button.sample(request,true,4000,event),"held at boot cannot confirm");
 button.sample(request,false,4100,event);button.sample(request,false,4200,event);button.sample(request,true,4300,event);button.sample(request,true,4400,event);CHECK(button.sample(request,true,7400,event),"release and three-second request-bound hold produces event");
 CHECK(!button.sample(request,true,11000,event),"held input cannot repeat event");request={2,11100,120000,Phase1PhysicalKind::Enrollment};button.sample(request,false,11100,event);button.sample(request,false,11200,event);button.sample(request,true,11300,event);button.sample(request,true,11400,event);CHECK(button.sample(request,true,14400,event),"new valid request requires its own fresh physical gesture");
 CHECK(!button.sample(request,true,10,event)&&button.pin()==-1,"monotonic rollback disables input");
 Phase1ApplicationRouter router;size_t emptyUsed=0;CHECK(!router.dispatch(PHASE1_HARDWARE,hash,1,hash,32,emptyUsed),"unsealed application router denies");
 CHECK(router.bind(PHASE1_HARDWARE,handler)&&!router.bind(PHASE1_HARDWARE,handler)&&router.seal(gate)&&!router.bind(PHASE1_ANTP,handler),"native handlers seal without replacement");
 Phase1ApplicationMailbox box;uint8_t input=1,out[1000]{};size_t used=0;
 CHECK(box.submit(PHASE1_HARDWARE,&input,1,100)&&!box.submit(PHASE1_HARDWARE,&input,1,100),"single bounded application request");box.service(router,101);
 CHECK(box.collect(out,1000,used,102)&&used==1&&out[0]==42,"main-loop handler returns verified output");
 CHECK(box.submit(PHASE1_HARDWARE,&input,1,200),"mailbox reusable after completion");box.cancel();box.service(router,201);CHECK(!box.collect(out,1000,used,202)&&calls==1,"cancelled request never executes");
 CHECK(box.submit(PHASE1_HARDWARE,&input,1,300),"timeout scenario staged");box.service(router,2300);CHECK(!box.collect(out,1000,used,2301)&&calls==1,"deadline prevents execution");
 allowed=true;revoke=true;box.submit(PHASE1_HARDWARE,&input,1,3000);box.service(router,3001);CHECK(!box.collect(out,1000,used,3002),"revocation suppresses result");
 allowed=true;revoke=false;box.submit(PHASE1_AIM,&input,1,4000);box.service(router,4001);CHECK(!box.collect(out,1000,used,4002),"unavailable AIM provider remains unavailable");
 printf("NATIVE_PREREQUISITE_CHECKS=%d\n",count);return count==32?0:1;
}
