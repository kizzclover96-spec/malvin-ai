// Compiled into Phase1SecureBle.cpp. No command here represents physical consent.
// Only signed evidence and fresh challenge requests are accepted. Live gate off.
#include "Phase1ProvisioningFrame.h"
namespace {
bool commissioning=false;
uint32_t commissionStart=0;
class ProvisioningGatt final: public BLECharacteristicCallbacks {
 uint8_t input[3072]{};
 size_t count=0,total=0,cursor=0;
 uint64_t generation=0;
 uint32_t started=0;
 void reset(){memset(input,0,sizeof(input));count=total=cursor=0;}
 void onWrite(BLECharacteristic* c) override {
  if(!PHASE1_LIVE_BOOTSTRAP_ACTIVATION)return;
  String bytes=c->getValue();
  const auto* p=(const uint8_t*)bytes.c_str();size_t n=bytes.length();
  if(n<=4||n>180){reset();return;}
  uint32_t now=millis();
  portENTER_CRITICAL(&mux);
  bool ok=linkConnected&&connected&&!resetRequested&&!tlsRequested&&frameLimit>=180;
  uint64_t current=channel;
  if(ok&&!commissioning){commissioning=true;commissionStart=now;}
  portEXIT_CRITICAL(&mux);
  if(!ok){reset();return;}
  if(current!=generation){reset();generation=current;}
  size_t size=(size_t(p[0])<<8)|p[1],offset=(size_t(p[2])<<8)|p[3];
  if(!offset){reset();total=size;started=now;}
  if(!total||size!=total||size>sizeof(input)||offset!=count||n-4>total-count||uint32_t(now-started)>5000){reset();return;}
  memcpy(input+count,p+4,n-4);count+=n-4;
  if(count!=total)return;
  Phase1ProvisioningFrame frame;
  if(frame.decode(input,total)){
   portENTER_CRITICAL(&mux);publicProofSize=0;portEXIT_CRITICAL(&mux);
   switch(frame.kind){
    case 7: phase1QueueNativeBootstrapChallenge();break;
    case 5: phase1QueueNativeTimeChallenge();break;
    case 2: phase1QueueBootstrapProposal(frame.proof[0],frame.proof[1],frame.proof[2],frame.proof[3],1,frame.certificate,frame.certificateSize);break;
    case 3: phase1QueueTimeProof(frame.proof[0],frame.proof[1]);break;
    case 4: phase1QueueRevocation(frame.proof[0]);break;
   }
  }
  reset();
 }
 void onRead(BLECharacteristic* c) override {
  uint8_t page[180]{};size_t n=0;
  portENTER_CRITICAL(&mux);
  if(PHASE1_LIVE_BOOTSTRAP_ACTIVATION&&commissioning&&linkConnected&&!resetRequested&&generation==channel&&cursor<publicProofSize){
   n=publicProofSize-cursor;if(n>176)n=176;
   page[0]=publicProofSize>>8;page[1]=uint8_t(publicProofSize);
   page[2]=cursor>>8;page[3]=uint8_t(cursor);memcpy(page+4,publicProof+cursor,n);cursor+=n;
  }
  portEXIT_CRITICAL(&mux);c->setValue(page,n+4);
 }
};
void registerCommissioning(BLEService* service){
 if(!PHASE1_LIVE_BOOTSTRAP_ACTIVATION)return;
 auto* c=service->createCharacteristic("a13d0004-6ea4-4d19-99db-a1e3ca000001",BLECharacteristic::PROPERTY_READ|BLECharacteristic::PROPERTY_WRITE);
 c->setAccessPermissions((esp_gatt_perm_t)(ESP_GATT_PERM_READ_ENCRYPTED|ESP_GATT_PERM_WRITE_ENCRYPTED));
 c->setCallbacks(new ProvisioningGatt());
}
}
