"""Candidate-only LED composition; keeps the original factory sketch unchanged."""
def connect(source):
 prototype='bool phase1PhysicalLedFeedback(uint8_t&,uint8_t&,uint8_t&);'
 if prototype not in source:source='#include <stdint.h>\n'+prototype+'\n'+source
 marker='} else if (callState == CALL_RINGING) {'
 overlay='} else if (phase1PhysicalLedFeedback(r,g,b)) {\n    // Native verified-request feedback; emergency distress above retains priority.\n  '+marker
 if overlay not in source:
  assert source.count(marker)==1,'Unexpected LED composition checkpoint'
  source=source.replace(marker,overlay)
 return source
