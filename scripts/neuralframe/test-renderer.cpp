#include "NeuralFrame.h"
extern "C" void* memset(void* ptr,int value,unsigned long n){volatile unsigned char* p=(volatile unsigned char*)ptr;while(n--)*p++=value;return ptr;}
static neuralframe::Controller control;
static neuralframe::State state;
static neuralframe::Preferences prefs;
static neuralframe::RGB pixels[128];
extern "C" void reset(unsigned count,int reversed,float budget){control=neuralframe::Controller{};state={};prefs={};control.configure({count,bool(reversed),true,budget,1,20});control.begin(0);}
extern "C" void flag(int key,int value){
 switch(key){case 0:state.installed=value;break;case 1:state.studio=value;break;case 2:state.installing=value;break;case 3:state.connecting=value;break;case 4:state.sos=value;break;case 5:state.critical=value;break;case 6:state.charging=value;break;case 7:state.batteryValid=value;break;case 8:state.lowBattery=value;break;case 9:state.criticalBattery=value;break;case 10:state.heartValid=value;break;case 11:state.bpm=value;break;case 12:state.interaction=neuralframe::Interaction(value);break;}
}
extern "C" int preference(int key,float value){
 switch(key){case 0:prefs.enabled=value;break;case 1:prefs.sleep=value;break;case 2:prefs.reducedMotion=value;break;case 3:prefs.quiet=value;break;case 4:prefs.powerSaving=value;break;case 5:prefs.biometric=value;break;case 6:prefs.rotate=value;break;case 7:prefs.pattern=neuralframe::Pattern(int(value));break;case 8:prefs.brightness=value;break;case 9:prefs.speed=value;break;case 10:prefs.movement=value;break;case 11:prefs.environment=value;break;}
 return control.preferences(prefs);
}
extern "C" int tick(unsigned time){control.update(state);return control.render(time,pixels,128);}
extern "C" void event(int e,unsigned time){control.event(neuralframe::Event(e),time);}
extern "C" int mode(){return control.mode();}
extern "C" unsigned normal(){return control.operationalMs();}
extern "C" float current(){return control.estimatedMa();}
extern "C" unsigned pixel(unsigned i){return (unsigned(pixels[i].r)<<16)|(unsigned(pixels[i].g)<<8)|pixels[i].b;}
extern "C" int ready(){return control.hardwareReady();}
