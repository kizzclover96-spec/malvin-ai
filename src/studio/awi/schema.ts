import {DEFAULT_SEARCH_POLICY} from './types.ts';
import {EVALUATED_PROVIDERS} from './providers.ts';
const text={type:'string',maxLength:400};
const source={type:'object',additionalProperties:false,required:['id','provider','url','title','retrievedAt','publishedAt','expiresAt','license','attribution','credibility'],properties:{
  id:{type:'string',maxLength:300},provider:{enum:['wikipedia','wikidata','crossref']},url:{type:'string',format:'uri',maxLength:500},title:{type:'string',maxLength:200},retrievedAt:{type:'integer',minimum:0},
  publishedAt:{type:['string','null']},expiresAt:{type:'integer',minimum:0},license:text,attribution:text,credibility:{type:'object',additionalProperties:false,required:['basis','score'],properties:{basis:text,score:{type:'number',minimum:0,maximum:1}}}}};
const fact={type:'object',additionalProperties:false,required:['id','sourceId','subject','predicate','value','unit','asOf','kind','text'],properties:{id:text,sourceId:text,subject:{type:'string',maxLength:160},predicate:text,value:{type:'string',maxLength:240},unit:{type:['string','null']},asOf:{type:['string','null']},kind:{enum:['statement','quantity','metadata']},text}};
export const AWI_RESULT_SCHEMA={
  $schema:'https://json-schema.org/draft/2020-12/schema',$id:'urn:malvin:awi:result:1',title:'AWI attributed evidence v1',
  type:'object',additionalProperties:false,required:['schemaVersion','status','code','reply','sources','facts','citations','comparison','freshness','limitations','generated','cache','answerFactIds'],
  properties:{schemaVersion:{const:1},status:{enum:['answered','partial','unavailable','denied']},code:{type:'string',pattern:'^AWI_[A-Z0-9_]+$'},reply:{type:'string',maxLength:16000},
    sources:{type:'array',maxItems:5,items:source},facts:{type:'array',maxItems:15,items:fact},citations:{type:'array',maxItems:5,items:{type:'object',additionalProperties:false,required:['label','sourceId'],properties:{label:{type:'string',pattern:'^S[1-5]$'},sourceId:text}}},
    comparison:{type:'object',additionalProperties:false,required:['conflicts','agreements'],properties:Object.fromEntries(['conflicts','agreements'].map(k=>[k,{type:'array',maxItems:15,items:{type:'object',additionalProperties:false,required:['key','factIds'],properties:{key:{type:'string',maxLength:500},factIds:{type:'array',maxItems:15,items:text}}}}]))},
    freshness:{enum:['fresh','stale','insufficient']},limitations:{type:'array',maxItems:12,items:text},generated:{type:'boolean'},cache:{enum:['miss','fresh','stale']},answerFactIds:{type:'array',maxItems:3,uniqueItems:true,items:text}},
};
export const AWI_CONTRACT={schemaVersion:1,policy:DEFAULT_SEARCH_POLICY,providers:EVALUATED_PROVIDERS,
  requiredHostAuthority:['verified_owner_and_assistant_context','web.read','explicit_public_query_approval','no_private_conversation_context'],
  transport:['fixed_https_endpoints','vetted_dns_pinned_to_connection','tls_verification','bounded_streams','manual_same_origin_redirects','shared_physical_request_budget'],
  privateMemoryToProviders:false,unrestrictedGeneralSearch:false,apiCredentialsInAntp:false,defaultStudioPortRegistered:false};
