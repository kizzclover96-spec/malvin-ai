#pragma once
#include <stdint.h>
#include <stddef.h>
// Pure renderer. It neither reads sensors nor grants authorization.
namespace neuralframe {
constexpr unsigned MaxLeds=128;
enum class Pattern:uint8_t {Aurora,NeuralPulse,OceanFlow,SpectrumDrift,DualFlow,Heartbeat,QuietPresence,IntelligenceWave};
enum class Interaction:uint8_t {Standby,Listening,Processing,Speaking};
enum class Event:uint8_t {Installed,InstallFailed,Connected,ConnectFailed,Disconnected,Wake,Completed,Cancelled,Posture,Proximity,Fall,Security,FullCharge,SensorFault,Physical,LowBattery};
struct RGB {uint8_t r=0,g=0,b=0;};
struct Color {float r=0,g=0,b=0;};
struct Preferences {
 bool enabled=true,rotate=true,voice=true,biometric=false,movement=false,environment=false;
 bool quiet=false,sleep=false,reducedMotion=false,powerSaving=false,sleepGlow=false;
 float brightness=.06f,speed=1;
 Pattern pattern=Pattern::Aurora;
};
struct Hardware {unsigned count=0;bool reversed=false,confirmed=false;float budgetMa=100,idleMa=1,channelMa=20;};
struct State {
 bool physical=false;Color physicalColor{};
 bool installed=false,studio=false,installing=false,connecting=false,charging=false;
 bool critical=false,sensorFault=false,sos=false,batteryValid=false,lowBattery=false,criticalBattery=false,heartValid=false;
 uint16_t bpm=0;float progress=-1,amplitude=-1;
 Interaction interaction=Interaction::Standby;
};
struct Pulse {bool active=false;uint32_t at=0,duration=0;uint8_t priority=0;};
inline float limit(float v,float low=0,float high=1){return v<low?low:v>high?high:v;}
inline float ramp(float x){x=limit(x);return x*x*(3-2*x);}
inline float breath(float t){t-=int(t);return ramp(t<.5f?t*2:2-t*2);}
inline float cycle(float seconds,float period){float t=seconds/period;return t-int(t);}
inline Color scale(Color c,float v){return {c.r*v,c.g*v,c.b*v};}
inline Color mix(Color a,Color b,float t){t=limit(t);return {a.r+(b.r-a.r)*t,a.g+(b.g-a.g)*t,a.b+(b.b-a.b)*t};}
constexpr Color Red{1,0,0},Blue{.02f,.14f,1},Cyan{0,.8f,1},Green{0,1,.12f},Amber{1,.35f,0},Violet{.4f,.05f,1},White{1,1,1},Yellow{1,.7f,0};
class Controller {
 Hardware hw;Preferences prefs;State state;Pulse events[16]{};
 uint32_t started=0,last=0,normalMs=0,lastLow=0;bool begun=false,wasInstalled=false,bootDone=false;
 Color previous[MaxLeds]{};float audioLevel=0;int selected=-1,previousMode=-99;unsigned renders=0;
 float current=0;bool capped=false;
 static uint8_t priority(Event e){
   switch(e){case Event::Security:return 100;case Event::Installed:case Event::InstallFailed:return 80;
   case Event::Connected:case Event::ConnectFailed:case Event::Disconnected:return 60;
   case Event::Wake:case Event::Completed:case Event::Cancelled:return 50;
   case Event::FullCharge:case Event::LowBattery:return 40;case Event::Posture:case Event::Proximity:case Event::Fall:return 30;
   case Event::SensorFault:return 100;case Event::Physical:return 90;}return 20;
 }
 static uint32_t duration(Event e){
   switch(e){case Event::Installed:return 3600;case Event::InstallFailed:case Event::Connected:case Event::ConnectFailed:return 2400;
   case Event::Security:return 1200;case Event::Disconnected:case Event::Wake:case Event::Completed:return 1200;
   case Event::Cancelled:return 600;case Event::FullCharge:return 1600;case Event::Physical:return 2500;case Event::LowBattery:return 2400;default:return 1800;}
 }
 float wave(float p,float time,bool upward,float tail=.3f)const{
   time=limit(time);float lead=upward?1-time*(1+tail):time*(1+tail);
   float d=upward?p-lead:lead-p;
   return d<0||d>tail?0:ramp(1-d/tail);
 }
 Color pulse(Color c,float ms,unsigned count,float period=1200)const{
   unsigned slot=unsigned(ms/period);return slot<count?scale(c,breath((ms-slot*period)/period)):Color{};
 }
 Color ambient(float p,float t,Pattern pattern)const{
   switch(pattern){
    case Pattern::Aurora:return scale(mix(Cyan,Violet,breath(p*.7f+t/13)),.3f+.7f*breath(p*.6f+t/11));
    case Pattern::NeuralPulse:return scale(Blue,wave(p,cycle(t,6.5f),false));
    case Pattern::OceanFlow:return scale(mix({0,.5f,.35f},Blue,breath(p+t/16)),.25f+.75f*breath(p*.4f+t/9));
    case Pattern::SpectrumDrift:return mix(Cyan,Violet,breath(t/18+p*.15f));
    case Pattern::DualFlow:{float q=cycle(t,8);return scale(Cyan,limit(wave(p,q,false)+wave(p,q,true)));}
    case Pattern::Heartbeat:return state.heartValid&&state.bpm>=30&&state.bpm<=230&&prefs.biometric?
      pulse({.1f,.45f,1},cycle(t,60.f/state.bpm)*(60000.f/state.bpm),1,float(60000/state.bpm)):scale(Cyan,.12f);
    case Pattern::QuietPresence:return scale(Cyan,.04f+.13f*breath(t/12));
    default:return mix(Blue,Violet,breath(p+t/6));
   }
 }
public:
 void configure(Hardware h){hw=h;if(hw.count>MaxLeds){hw.count=0;hw.confirmed=false;}}
 bool preferences(Preferences p){
   if(!(p.brightness>=0&&p.brightness<=.1f&&p.speed>=.25f&&p.speed<=2)||unsigned(p.pattern)>7)return false;
   prefs=p;return true;
 }
 void begin(uint32_t now){started=last=now;begun=true;}
 void update(State s){state=s;}
 void event(Event e,uint32_t now){
   auto i=unsigned(e);events[i]={true,now,duration(e),priority(e)};
 }
 void clear(Event e){events[unsigned(e)].active=false;}
 unsigned frameCount()const{return renders;}
 float estimatedMa()const{return current;}
 bool limited()const{return capped;}
 int mode()const{return previousMode;}
 uint32_t operationalMs()const{return normalMs;}
 bool hardwareReady()const{return hw.confirmed&&hw.count&&hw.count<=MaxLeds&&hw.budgetMa>=hw.idleMa*hw.count&&hw.channelMa>0;}
 bool render(uint32_t now,RGB* output,size_t capacity){
   if(!begun)begin(now);
   uint32_t dt=now-last;if(renders&&dt<(prefs.powerSaving?80u:33u))return false;
   last=now;renders++;
   if(!state.installed){normalMs=0;wasInstalled=false;}else if(!wasInstalled){normalMs=0;wasInstalled=true;}
   if(state.batteryValid&&state.lowBattery&&uint32_t(now-lastLow)>=30000){event(Event::LowBattery,now);lastLow=now;}
   for(auto& e:events)if(e.active&&uint32_t(now-e.at)>=e.duration)e.active=false;
   int mode=0;uint8_t rank=0;selected=-1;
   auto choose=[&](int m,uint8_t r){if(r>rank){rank=r;mode=m;}};
   if(state.sos)choose(1,110);
   if(state.critical||state.batteryValid&&state.criticalBattery)choose(2,100);
   if(state.sensorFault)choose(15,95);
   if(state.physical)choose(16,90);
   if(state.installing)choose(3,80);
   if(state.studio)choose(4,70);
   if(state.connecting)choose(5,60);
   if(prefs.voice&&state.interaction!=Interaction::Standby)choose(6,50);
   if(state.charging)choose(7,40);
   for(unsigned i=0;i<16;i++){
     bool allowed=(i!=unsigned(Event::Posture)&&i!=unsigned(Event::Fall)||prefs.movement)&&
       (i!=unsigned(Event::Proximity)||prefs.environment)&&
       (i!=unsigned(Event::Wake)&&i!=unsigned(Event::Completed)&&i!=unsigned(Event::Cancelled)||prefs.voice);
     if(allowed&&events[i].active&&events[i].priority>=rank){rank=events[i].priority;mode=20+i;selected=i;}
   }
   uint32_t boot=now-started;
   if(boot>=7800)bootDone=true;
   if(!rank&&!bootDone)mode=8;
   else if(!rank)mode=!state.installed?9:normalMs<60000?10:11;
   if(!rank&&state.installed&&mode!=8&&!prefs.sleep)normalMs+=dt>200?200:dt;
   bool safety=rank>=90||state.sos;
   bool muted=(!prefs.enabled||prefs.sleep)&&!safety;
   if(prefs.sleep&&!safety)mode=12;
   float speed=prefs.speed*(prefs.quiet?.5f:1),t=float(now-started)/1000*speed;
   audioLevel+=((state.amplitude>=0?limit(state.amplitude):.3f)-audioLevel)*.15f;
   float delta=limit(float(dt)/350); // bounded transition, including priority changes
   float brightness=safety?.1f:prefs.brightness;
   if(prefs.quiet)brightness*=.35f;
   if(prefs.powerSaving||state.batteryValid&&state.lowBattery)brightness*=.4f;
   if(state.batteryValid&&state.criticalBattery)brightness*=.4f;
   current=hw.idleMa*hw.count;capped=false;
   if(capacity<hw.count||!output)return false;
   for(unsigned i=0;i<hw.count;i++){
     float p=hw.count>1?float(i)/(hw.count-1):0;Color c{};
     switch(mode){
      case 1:c=mix(Red,White,breath(float(now%4000)/4000));break;
      case 2:c=pulse(Red,float(now%6000),3,1200);break;
      case 3:c=scale(Green,.15f+.85f*breath(t));if(state.progress>=0&&p>limit(state.progress))c=scale(c,.1f);break;
      case 4:c=scale(Red,.15f+.85f*breath(t/1.6f));break;
      case 5:c=scale(Yellow,.1f+.9f*breath(t/2.5f));break;
      case 6:
       if(state.interaction==Interaction::Listening)c=scale(Cyan,wave(p,cycle(t,2.2f),true));
       else if(state.interaction==Interaction::Processing)c=ambient(p,t,Pattern::IntelligenceWave);
       else c=scale(Cyan,.2f+.8f*audioLevel);break;
      case 7:c=scale(Green,wave(p,cycle(t,3.5f),true));break;
      case 8:
       if(boot<5400)c=scale(boot<1800?Red:boot<3600?Blue:Green,wave(p,float(boot%1800)/1800,false));
       else c=pulse(White,float(boot-5400),2,1200);break;
      case 9:c=scale(Cyan,.03f+.2f*breath(t/5));break;
      case 10:c=scale(Blue,.1f+.8f*breath(t/5));break;
      case 11:{
       auto pat=prefs.rotate?Pattern((normalMs-60000)/20000%8):prefs.pattern;
       c=ambient(p,t,pat);break;}
      case 12:c=prefs.sleepGlow?scale(Blue,.03f+.02f*breath(t/15)):Color{};break;
      case 15:c=pulse(Amber,float(now%12000),2,1800);break;
      case 16:c=state.physicalColor;break;
      default:{
       unsigned id=unsigned(selected);float elapsed=float(now-events[id].at),phase=elapsed/events[id].duration;
       if(id==unsigned(Event::Installed))c=scale(Green,wave(p,float(unsigned(elapsed)%1800)/1800,true));
       else if(id==unsigned(Event::Connected))c=pulse(Green,elapsed,2);
       else if(id==unsigned(Event::Security))c=pulse(Red,elapsed,1);
       else if(id==unsigned(Event::FullCharge))c=scale(state.batteryValid&&state.lowBattery?Amber:Green,breath(phase));
       else if(id==unsigned(Event::Wake))c=scale(Cyan,wave(p,phase,true));
       else if(id==unsigned(Event::Completed))c=scale(Blue,wave(p,phase,false)*(1-phase));
       else if(id==unsigned(Event::Cancelled))c=scale(Blue,.25f*(1-ramp(phase)));
       else if(id==unsigned(Event::Disconnected)||id==unsigned(Event::Posture))c=scale(Amber,wave(p,phase,false));
       else if(id==unsigned(Event::Physical))c=scale(Cyan,.25f+.5f*breath(phase));
       else c=pulse(Amber,elapsed,2);break;}
     }
     if(prefs.reducedMotion){
       if(mode==16)c=state.physicalColor;
       else if(mode==12)c=scale(Blue,prefs.sleepGlow?.03f:0);
       else if(mode==9)c=scale(Cyan,.15f);
       else c=scale(mode==1||mode==2||mode==4||selected==int(Event::Security)?Red:mode==3||mode==7||selected==int(Event::Installed)?Green:mode==5?Yellow:Blue,.4f);
     }
     if(muted&&mode!=12)c={};
     c=scale(c,brightness);
     previous[i]=mix(previous[i],c,delta);
     if((!prefs.enabled||(prefs.sleep&&!prefs.sleepGlow))&&!safety)previous[i]={};
     current+=hw.channelMa*(previous[i].r+previous[i].g+previous[i].b);
   }
   float idle=hw.idleMa*hw.count,factor=current>hw.budgetMa?limit((hw.budgetMa-idle)/(current-idle)):1;
   capped=factor<1;current=idle+(current-idle)*factor;
   bool ready=hardwareReady();
   for(unsigned i=0;i<hw.count;i++){
     auto c=scale(previous[i],factor);unsigned target=hw.reversed?hw.count-1-i:i;
     output[target]=ready?RGB{uint8_t(limit(c.r)*255),uint8_t(limit(c.g)*255),uint8_t(limit(c.b)*255)}:RGB{};
   }
   previousMode=mode;return true;
 }
};
}
