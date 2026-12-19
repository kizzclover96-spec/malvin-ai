"""Check production GPIO declarations, not arbitrary integer constants in crypto/data arrays."""
from pathlib import Path
import argparse,json,re
p=argparse.ArgumentParser();p.add_argument('--firmware-root',required=True,type=Path);p.add_argument('--candidate',type=Path);p.add_argument('--output',required=True,type=Path);a=p.parse_args()
checked=[];assignments=[]
for root in [a.firmware_root]+([a.candidate] if a.candidate else []):
 for f in root.rglob('*'):
  if not f.is_file() or f.suffix not in ('.h','.cpp','.ino','.inc') or 'crypto' in f.relative_to(root).parts:continue
  source=f.read_text(encoding='utf-8');checked.append(str(f))
  for match in re.finditer(r'\b(PIN_\w+|GPIO_\w+|ALEX_PHASE1_CONFIRM_GPIO)\s*(?:=\s*)?47\b',source):
   assignments.append({'file':str(f),'name':match[1]});assert match[1]=='ALEX_PHASE1_CONFIRM_GPIO','GPIO47 conflicts with '+str(f)
  assert not re.search(r'\b(?:pinMode|digitalWrite|analogWrite|attachInterrupt)\s*\(\s*47\b',source),'Unreviewed direct GPIO47 use: '+str(f)
cfg=(a.firmware_root/'Phase1PhysicalInputConfig.h').read_text();assert '#define ALEX_PHASE1_CONFIRM_GPIO 47' in cfg and '#define ALEX_PHASE1_CONFIRM_ACTIVE_LOW 1' in cfg
assert assignments,'Missing approved physical GPIO configuration'
report={'gpio':47,'conflicts':[],'assignments':assignments,'sourceFilesChecked':len(checked),'userWiringConfirmation':True,'physicalElectricalTestPerformed':False}
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
