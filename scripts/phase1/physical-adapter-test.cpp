#include "Phase1PhysicalRequest.h"
#include <cstdio>
static long long now=0;static int level=1,pin=-1,mode=-1,queued=0;static bool queueAllowed=true;static Phase1PhysicalStatus status;static Phase1PhysicalEvent last;
void pinMode(int p,int m){pin=p;mode=m;}int digitalRead(int p){if(p!=47)return 1;return level;}
long long esp_timer_get_time(){return now*1000;}
void phase1GetPhysicalStatus(Phase1PhysicalStatus&out){out=status;}
bool phase1QueueNativePhysicalConfirmation(const Phase1PhysicalEvent&event){queued++;last=event;return queueAllowed;}
void phase1BeginPhysicalInput();void phase1PollPhysicalInput();bool phase1PhysicalLedFeedback(unsigned char&,unsigned char&,unsigned char&);
static void poll(long long time,int input){now=time;level=input;phase1PollPhysicalInput();}
#define CHECK(condition,name) do{if(!(condition)){printf("FAIL %s\n",name);return 1;}checks++;printf("PASS %s\n",name);}while(0)
int main(){int checks=0;unsigned char r=0,g=0,b=0;phase1BeginPhysicalInput();
 CHECK(pin==47&&mode==2,"actual adapter configures GPIO47 INPUT_PULLUP");
 poll(1,0);poll(7000,0);CHECK(queued==0&&!phase1PhysicalLedFeedback(r,g,b),"active-low idle hold causes no security action or LED override");
 status.request={1,10000,120000,Phase1PhysicalKind::Enrollment};poll(10000,0);poll(15000,0);CHECK(queued==0,"adapter cannot reuse button held before request");
 CHECK(phase1PhysicalLedFeedback(r,g,b)&&r==0&&g==0&&b>0,"enrollment request feedback is blue");
 poll(15010,1);poll(15060,1);poll(15100,0);poll(15150,0);poll(18149,0);CHECK(queued==0,"adapter rejects short enrollment hold");
 poll(18150,0);CHECK(queued==1&&last.requestId==1&&last.confirmedAt-last.pressedAt==3000,"GPIO active-low hold queues exact enrollment event");
 CHECK(phase1PhysicalLedFeedback(r,g,b)&&r==0&&g==32&&b==32,"queued hold shows waiting cyan, never success green");
 poll(22000,0);CHECK(queued==1,"held switch cannot enqueue repeatedly");
 status.request={};status.resultId=1;status.result=1;poll(22001,1);CHECK(phase1PhysicalLedFeedback(r,g,b)&&r==0&&g==64&&b==0,"green requires native worker committed outcome");
 poll(24000,1);CHECK(!phase1PhysicalLedFeedback(r,g,b),"result feedback expires and returns existing LED driver control");
 status.request={2,25000,120000,Phase1PhysicalKind::Revocation};poll(25000,1);poll(25050,1);CHECK(phase1PhysicalLedFeedback(r,g,b)&&r>0&&g>0&&b==0,"verified revocation pending is amber");
 poll(25100,0);poll(25150,0);poll(28150,0);CHECK(queued==1,"revocation does not use three-second enrollment threshold");poll(30150,0);CHECK(queued==2&&last.kind==Phase1PhysicalKind::Revocation&&last.confirmedAt-last.pressedAt==5000,"adapter queues revocation after five seconds");
 status.request={};status.resultId=2;status.result=3;poll(30151,1);CHECK(phase1PhysicalLedFeedback(r,g,b)&&r==64&&g==0&&b==64,"disabled activation feedback is purple, not successful green");
 status.request={3,35000,120000,Phase1PhysicalKind::Enrollment};poll(35000,1);poll(35050,1);poll(35100,0);poll(35150,0);status.request={};poll(36000,0);poll(40000,0);CHECK(queued==2,"cancelling native request stops pending hold");
 status.request={4,45000,120000,Phase1PhysicalKind::Enrollment};queueAllowed=false;poll(45000,1);poll(45050,1);poll(45100,0);poll(45150,0);poll(48150,0);CHECK(queued==3&&phase1PhysicalLedFeedback(r,g,b)&&r==64&&g==0&&b==0,"queue rejection is visibly red, never queued or successful");
 poll(50000,0);CHECK(queued==3&&phase1PhysicalLedFeedback(r,g,b)&&r>0&&g==0&&b==0,"queue failure remains visible without repeated enqueue attempts");
 printf("PHYSICAL_ADAPTER_CHECKS=%d\n",checks);return 0;
}
