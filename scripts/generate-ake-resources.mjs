// Original, small evaluation content. No imported dictionary/encyclopedia or scraped text.
import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root='src/studio/ake/packs';
const license={id:'MIT',notice:'Copyright 2026 Malvin contributors. Original evaluation content; retain MIT notice.',url:'https://opensource.org/license/mit'};
const source={url:'urn:malvin:ake:original:milestone-5',title:'Malvin original offline knowledge seed',revision:'2026-12-06'};
const record=(id,term,domain,text,extra={})=>({id,term,aliases:[],domain,roles:[],kind:'definition',text,steps:[],prerequisites:[],limitations:['Small educational seed; not comprehensive or professional advice.'],claimKey:id,claimValue:text.slice(0,200),source,review:'illustrative',validFrom:'2026-12-06',expiresAt:null,...extra});
const core=[
  record('dict-vocabulary','vocabulary','dictionary','Vocabulary is a collection of words used or understood in a language or subject.'),
  record('vocab-synonym','synonym','vocabulary','A synonym is a word with a similar meaning in a particular context.'),
  record('math-fraction','fraction','mathematics','A fraction represents a numerator divided by a nonzero denominator.'),
  record('physics-speed','speed','physics','Average speed is total distance divided by elapsed time; distance and time units must be compatible.'),
  record('physics-light','speed of light','physics','The speed of light in vacuum is exactly 299792458 metres per second.',{kind:'constant',review:'reference_checked',claimValue:'299792458 m/s',source:{url:'https://www.bipm.org/en/si-base-units/metre',title:'BIPM SI metre definition',revision:'accessed-2026-12-06'},limitations:['In vacuum; not the speed of light through an arbitrary material.']}),
  record('chem-atom','atom','chemistry','An atom is a unit of a chemical element containing a nucleus and, when neutral, the corresponding number of electrons.'),
  record('bio-cell','cell','biology','In biology, a cell is a basic structural and functional unit of living organisms.'),
  record('tech-cell','cell','technology','In a spreadsheet, a cell is a location identified by a row and a column.'),
  record('bio-photosynthesis','photosynthesis','biology','Photosynthesis converts light energy into chemical energy in organisms that perform it.'),
  record('geo-equator','equator','geography','The equator is the reference circle at zero degrees latitude, separating northern and southern hemispheres.'),
  record('history-source','primary source','history','A primary source is evidence originating from the time, event or participant being studied; its claims still require evaluation.'),
  record('tech-backup','backup','technology','A backup is a separate copy intended to support recovery when the working data is lost or damaged.'),
  record('program-function','function','programming','A programming function is a reusable unit of behavior that can be called with specified inputs.'),
  record('business-revenue','revenue','business','Revenue is income from sales or services before subtracting the costs used to calculate profit.'),
  record('economics-opportunity','opportunity cost','economics','Opportunity cost describes the value of the next-best alternative forgone when making a choice.'),
  record('daily-checklist','checklist','daily','A checklist records items to inspect or complete; reading one does not perform its actions.'),
  record('practical-pack','packing checklist','practical','Create a packing checklist from the purpose and constraints of a trip.',{kind:'procedure',steps:['List the trip requirements.','Group required items.','Check each item before departure.'],prerequisites:['The user supplies destination, duration and personal requirements.'],limitations:['Illustrative checklist only; no travel, medical or security requirements are inferred.']}),
  record('education-recall','active recall','education','Active recall is practicing retrieval of learned material rather than only rereading it.'),
  record('fitness-log','activity log','fitness','An activity log records activity details supplied by the user; it is not proof of fitness or a diagnosis.'),
  record('wellness-observation','wellness observation','wellness','A wellness observation describes a reported experience without establishing a medical cause.',{limitations:['General educational terminology only. It cannot diagnose, prescribe or interpret a medical condition.']}),
];
const roles={
 'personal-companion':['daily','Describe a chosen personal goal and a next step, using only preferences the owner supplies.'],
 'academic-assistant':['education','Break a study goal into topics, practice tasks and review opportunities.'],
 'business-assistant':['business','Describe an objective, constraints, a proposed action and a way to review the outcome.'],
 'daily-life-assistant':['daily','Arrange user-chosen activities into a practical sequence and check their stated durations.'],
 'body-coach':['fitness','Organize user-selected activity preferences and recorded measurements without diagnosing or prescribing.'],
};
const definitions=[['malvin-core-seed',core,[]],...Object.entries(roles).map(([role,[domain,text]])=>['malvin-'+role,[record('role-'+role,'planning',domain,text,{roles:[role],kind:'procedure',steps:['Ask for the goal and constraints.','Propose a sequence for the user to review.'],prerequisites:['User confirmation before any separate action.'],limitations:['Illustrative role guidance; no action, treatment or professional advice is authorized.']})],[role]])];
await mkdir(root,{recursive:true});const catalog=[];const bodies={};
for(const [id,records,roleIds] of definitions){const body=JSON.stringify({schemaVersion:1,records})+'\n';bodies[id]=body;
 const manifest={schemaVersion:1,id,version:'1.0.0',locale:'en',domains:[...new Set(records.map(r=>r.domain))],roles:roleIds,publisher:'Malvin original evaluation resources',license,sourceRevision:'original-seed-2026-12-06',minimumRuntime:'1.0.0',sizeBytes:Buffer.byteLength(body),sha256:createHash('sha256').update(body).digest('hex'),recordCount:records.length,dependencies:[]};catalog.push(manifest);
 const filename=root+'/'+id+'.json';if(process.argv.includes('--check')){if(await readFile(filename,'utf8')!==body)throw Error('Resource drift: '+id);}else await writeFile(filename,body);
}
const output='// Generated original evaluation resources; independent of identity/AIM/ANTP.\nimport type {KnowledgeManifest} from "./types.ts";\nexport const BUNDLED_KNOWLEDGE_CATALOG:KnowledgeManifest[]='+JSON.stringify(catalog,null,2)+';\nexport const BUNDLED_KNOWLEDGE_BODIES:Record<string,string>='+JSON.stringify(bodies,null,2)+';\n';
if(process.argv.includes('--check')){if(await readFile('src/studio/ake/bundled.ts','utf8')!==output)throw Error('Catalog drift');}else await writeFile('src/studio/ake/bundled.ts',output);
console.log(`Original AKE resources: ${catalog.length} packs, ${catalog.reduce((n,m)=>n+m.recordCount,0)} records, ${catalog.reduce((n,m)=>n+m.sizeBytes,0)} UTF-8 bytes; catalog/content pins ${process.argv.includes('--check')?'verified':'generated'}.`);
