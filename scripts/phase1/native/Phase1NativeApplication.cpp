#include "Phase1NativeApplication.h"
#include "Phase1ApplicationMailbox.h"
#include "Phase1SecureBle.h"
#include "Phase1Tls13.h"
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
bool phase1ApplicationLinkCurrent();
bool phase1NativeInstallationTarget(uint8_t hash[32],uint32_t& bytes,bool& completed);
namespace {
Phase1ApplicationMailbox mailbox;Phase1ApplicationRouter router;
std::atomic<int> activePurpose{0};bool started=false;
uint8_t installationHash[32]{};uint32_t installationBytes=0;
std::atomic<bool> installationCommitted{false};
bool operationGate(Phase1Purpose purpose,const uint8_t*,size_t){return phase1MainLoopOperationCurrent(purpose);}
bool dispatch(Phase1Purpose purpose,const uint8_t* input,size_t n,uint8_t* out,size_t cap,size_t& used){
 used=0;if(!phase1IsSecureWorker()||!phase1CurrentApplicationPermission(purpose))return false;
 installationCommitted.store(false);
 if(purpose==PHASE1_ANTP){bool completed=false;if(!phase1NativeInstallationTarget(installationHash,installationBytes,completed))return false;if(completed&&(n<8||(input[2]!=1&&input[2]!=5&&input[2]!=7)))return false;}
 activePurpose.store(purpose);if(!mailbox.submit(purpose,input,n,alextls_millis())){activePurpose.store(0);return false;}uint64_t begin=alextls_millis();
 while(!mailbox.finished()){
  uint64_t now=alextls_millis();if(now<begin||now-begin>=2000||!phase1ApplicationLinkCurrent()){mailbox.cancel();activePurpose.store(0);return false;}vTaskDelay(pdMS_TO_TICKS(1));
 }
 bool ok=mailbox.collect(out,cap,used,alextls_millis())&&phase1CurrentApplicationPermission(purpose);activePurpose.store(0);return ok;
}
}
bool phase1BindProtectedHandler(Phase1Purpose purpose,Phase1ApplicationHandler handler){return !started&&router.bind(purpose,handler);}
void phase1BeginProtectedApplications(){if(started)return;started=router.seal(operationGate);if(started)phase1RegisterApplicationHandler(dispatch);}
void phase1ServiceProtectedApplications(){if(started)mailbox.service(router,alextls_millis());}
bool phase1MainLoopOperationCurrent(Phase1Purpose purpose){return activePurpose.load()==purpose&&mailbox.active(alextls_millis())&&phase1ApplicationLinkCurrent();}
void phase1CancelProtectedApplications(){mailbox.cancel();activePurpose.store(0);}
bool phase1MainLoopInstallationTarget(uint8_t hash[32],uint32_t& bytes){if(!hash||!phase1MainLoopOperationCurrent(PHASE1_ANTP))return false;memcpy(hash,installationHash,32);bytes=installationBytes;return true;}
void phase1MainLoopInstallationCommitted(){if(phase1MainLoopOperationCurrent(PHASE1_ANTP))installationCommitted.store(true);}
bool phase1TakeInstallationCommit(){return phase1IsSecureWorker()&&installationCommitted.exchange(false);}
