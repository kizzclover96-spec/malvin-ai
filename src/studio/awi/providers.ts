import type {Document,Fact,Provider,ProviderId,SearchIntent,SearchPolicy,Source,JsonTransport} from './types.ts';
import {cleanText,dateString,fail,object} from './policy.ts';
const endpoint=(host:string,parameters:Record<string,string>)=>{const url=new URL('https://'+host+'/w/api.php');for(const[k,v]of Object.entries(parameters))url.searchParams.set(k,v);return url.href;};
const source=(id:string,provider:ProviderId,url:string,title:string,publishedAt:string|null,now:number,policy:SearchPolicy):Source=>({id,provider,url,title:cleanText(title,200),publishedAt,retrievedAt:now,expiresAt:now+policy.cacheTtlMs,
  license:provider==='wikipedia'?'CC BY-SA 4.0 (text; source history required)':provider==='wikidata'?'CC0 (structured data)':'Bibliographic metadata; abstracts/full text excluded',
  attribution:provider==='wikipedia'?'Wikipedia contributors; https://creativecommons.org/licenses/by-sa/4.0/; shortened plain-text excerpt':provider==='wikidata'?'Wikidata contributors; https://creativecommons.org/publicdomain/zero/1.0/':'Crossref and depositing publishers; bibliographic metadata only',
  credibility:{basis:provider==='crossref'?'Publisher-deposited metadata; not proof of peer review':provider==='wikipedia'?'Community-edited reference; not primary verification':'Community-maintained structured assertions; qualifiers matter',score:provider==='crossref'?0.7:0.6}});
const fact=(s:Source,index:number,subject:string,predicate:string,value:string,kind:Fact['kind']='statement',unit:string|null=null,asOf:string|null=null):Fact=>({id:s.id+'-F'+index,sourceId:s.id,subject:cleanText(subject,160),predicate,value:cleanText(value,240),kind,unit,asOf,text:cleanText(`${subject} — ${predicate}: ${value}${unit?' '+unit:''}${asOf?' (as of '+asOf+')':''}.`,400)});
const dateParts=(v:unknown):string|null=>{
  if(!object(v)||!Array.isArray(v['date-parts'])||!Array.isArray(v['date-parts'][0]))return null;
  const [y,m=1,d=1]=v['date-parts'][0];if(![y,m,d].every(n=>typeof n==='number'&&Number.isInteger(n)))return null;
  return dateString(`${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`);
};
export const wikipedia:Provider={id:'wikipedia',minimumIntervalMs:1000,async retrieve(intent,transport,signal,policy,now){
  const data=await transport.get(endpoint('en.wikipedia.org',{action:'query',format:'json',formatversion:'2',generator:'search',gsrsearch:intent.subject,gsrlimit:String(policy.maxDocuments),prop:'extracts|info|revisions',exintro:'1',explaintext:'1',exsentences:'3',inprop:'url',rvprop:'timestamp'}),signal,policy);
  if(!object(data)||!object(data.query)||!Array.isArray(data.query.pages))return [];
  const documents:Document[]=[];
  for(const page of data.query.pages.slice(0,policy.maxDocuments)){
    if(!object(page)||typeof page.pageid!=='number'||!Number.isSafeInteger(page.pageid)||page.pageid<=0||typeof page.title!=='string')continue;
    if(/\(disambiguation\)$/i.test(page.title))continue;
    const text=cleanText(page.extract);if(!text)continue;
    const revision=Array.isArray(page.revisions)&&object(page.revisions[0])?dateString(page.revisions[0].timestamp):null;
    const s=source('wikipedia-'+page.pageid,'wikipedia','https://en.wikipedia.org/?curid='+page.pageid,page.title,revision,now,policy);
    documents.push({source:s,facts:[fact(s,1,page.title,'reference excerpt',text)]});
  }return documents;
}};
export const crossref:Provider={id:'crossref',minimumIntervalMs:1000,async retrieve(intent,transport,signal,policy,now){
  const url=new URL('https://api.crossref.org/works');url.searchParams.set('query',intent.subject);url.searchParams.set('rows',String(policy.maxDocuments));
  url.searchParams.set('select','DOI,title,published,is-referenced-by-count,type');if(intent.timeSensitive){url.searchParams.set('sort','published');url.searchParams.set('order','desc');}
  const data=await transport.get(url.href,signal,policy);if(!object(data)||!object(data.message)||!Array.isArray(data.message.items))return [];
  const documents:Document[]=[];
  for(const row of data.message.items.slice(0,policy.maxDocuments)){
    if(!object(row)||typeof row.DOI!=='string'||row.DOI.length>200||!/^10\.\d{4,9}\/\S+$/.test(row.DOI)||!Array.isArray(row.title)||typeof row.title[0]!=='string')continue;
    const title=cleanText(row.title[0],200),date=dateParts(row.published);const s=source('crossref-'+encodeURIComponent(row.DOI),'crossref','https://doi.org/'+encodeURIComponent(row.DOI),title,date,now,policy);
    const facts=[fact(s,1,title,'published work',title,'metadata',null,date)];
    const count=row['is-referenced-by-count'];if(typeof count==='number'&&Number.isSafeInteger(count)&&count>=0)facts.push(fact(s,2,title,'Crossref citation count',String(count),'quantity','citations',new Date(now).toISOString()));
    documents.push({source:s,facts});
  }return documents;
}};
export const wikidata:Provider={id:'wikidata',minimumIntervalMs:1000,async retrieve(intent,transport,signal,policy,now){
  const data=await transport.get(endpoint('www.wikidata.org',{action:'wbsearchentities',format:'json',language:'en',search:intent.subject,limit:String(intent.kind==='population'?1:policy.maxDocuments)}),signal,policy);
  if(!object(data)||!Array.isArray(data.search))return [];
  const documents:Document[]=[];
  for(const row of data.search.slice(0,intent.kind==='population'?1:policy.maxDocuments)){
    if(!object(row)||typeof row.id!=='string'||!/^Q[1-9]\d*$/.test(row.id)||typeof row.label!=='string')continue;
    const s=source('wikidata-'+row.id,'wikidata','https://www.wikidata.org/wiki/'+row.id,row.label,null,now,policy);
    const facts:Fact[]=[];
    if(intent.kind==='population'){
      const claims=await transport.get(endpoint('www.wikidata.org',{action:'wbgetclaims',format:'json',entity:row.id,property:'P1082'}),signal,policy);
      if(object(claims)&&object(claims.claims)&&Array.isArray(claims.claims.P1082)){
        const values:{value:string;asOf:string|null}[]=[];
        for(const claim of claims.claims.P1082){
          if(!object(claim)||claim.rank==='deprecated'||!object(claim.mainsnak)||!object(claim.mainsnak.datavalue)||!object(claim.mainsnak.datavalue.value))continue;
          const value=claim.mainsnak.datavalue.value;if(typeof value.amount!=='string'||!/^\+?\d{1,15}$/.test(value.amount)||value.unit!=='1')continue;
          let asOf:string|null=null;
          if(object(claim.qualifiers)&&Array.isArray(claim.qualifiers.P585)&&object(claim.qualifiers.P585[0])&&object(claim.qualifiers.P585[0].datavalue)&&object(claim.qualifiers.P585[0].datavalue.value)){
            const time=claim.qualifiers.P585[0].datavalue.value.time;if(typeof time==='string')asOf=dateString(time.replace(/^\+/,''));
          }values.push({value:value.amount.replace(/^\+/,''),asOf});
        }
        values.sort((a,b)=>(b.asOf??'').localeCompare(a.asOf??''));
        for(const [index,value]of values.slice(0,3).entries())facts.push(fact(s,index+1,row.label,'population',value.value,'quantity','people',value.asOf));
      }
    }else if(cleanText(row.description))facts.push(fact(s,1,row.label,'description',cleanText(row.description)));
    if(facts.length)documents.push({source:s,facts});
  }return documents;
}};
export class ProviderRegistry{
  private readonly providers=new Map<ProviderId,Provider>();
  register(provider:Provider){if(this.providers.has(provider.id)||!['wikipedia','wikidata','crossref'].includes(provider.id)||!Number.isFinite(provider.minimumIntervalMs)||provider.minimumIntervalMs<0)fail('AWI_PROVIDER_INVALID');this.providers.set(provider.id,Object.freeze({...provider}));}
  route(intent:SearchIntent):Provider[]{if(intent.kind==='current')return [];const ids:ProviderId[]=intent.kind==='academic'?['crossref']:intent.kind==='population'?['wikidata']:intent.kind==='comparison'?['wikipedia','wikidata']:['wikipedia'];
    return ids.map(id=>this.providers.get(id)).filter((v):v is Provider=>!!v);}
}
export function defaultProviders(){const registry=new ProviderRegistry();for(const p of [wikipedia,wikidata,crossref])registry.register(p);return registry;}
export const EVALUATED_PROVIDERS=[
  {id:'wikipedia',status:'implemented',rights:'CC BY-SA text; attribution/license/history',cost:'Public API; rate policy applies'},
  {id:'wikidata',status:'implemented',rights:'CC0 structured data',cost:'Public API; rate policy applies'},
  {id:'crossref',status:'implemented',rights:'Bibliographic metadata; abstracts excluded',cost:'Public API; limited usage, no subscription required here'},
  {id:'openalex',status:'not_enabled',rights:'CC0 data; hosting API budgets separate',cost:'Unkeyed limited access/free key budgets; scaling may cost; no account created'},
  {id:'openstreetmap',status:'not_enabled',rights:'ODbL attribution/share-alike; public service restrictions',cost:'No generic geocoding service approval; no personal locations sent'},
  {id:'open_meteo',status:'not_enabled',rights:'CC BY data does not grant free commercial endpoint use',cost:'Free endpoint noncommercial; commercial subscription not approved'},
  {id:'searxng',status:'interface_only',rights:'AGPL code; instance and upstream terms separate',cost:'No approved public instance or mandatory self-hosting'},
  {id:'duckduckgo',status:'not_enabled',rights:'No verified unrestricted commercial full-search API permission',cost:'No scraping; no provider/key assumed'},
  {id:'official_public_sources',status:'review_per_source',rights:'Agency-specific API/license/access review required',cost:'No blanket approval for arbitrary government URLs'},
] as const;
