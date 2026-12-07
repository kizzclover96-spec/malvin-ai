import {CATEGORIES} from './types.ts';
const identifier={type:'string',minLength:1,maxLength:128,pattern:'^[A-Za-z0-9_.:-]+$'};
const object=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const integer=(min:number,max:number)=>({type:'integer',minimum:min,maximum:max});
const write=object({category:{enum:[...CATEGORIES]},topic:{type:'string',minLength:1,maxLength:120},content:{type:'string',minLength:1,maxLength:1000},
  roleId:{anyOf:[identifier,{type:'null'}]},assertion:{enum:['asserted','inferred','confirmed']},confidence:{type:'number',minimum:0,maximum:1},reference:{type:'string',maxLength:160},ttlDays:integer(1,365)});
const policy=object({schemaVersion:{const:1},recording:{type:'boolean'},recall:{type:'boolean'},conversationRecording:{type:'boolean'},retentionDays:integer(1,365),maxItems:integer(1,1000),maxBytes:integer(1024,1048576),maxReceipts:integer(1,2048)});
const variant=(operation:string,extra:Record<string,unknown>={})=>object({schemaVersion:{const:1},requestId:identifier,operation:{const:operation},...extra});
export const AMI_COMMAND_SCHEMA={
  $schema:'https://json-schema.org/draft/2020-12/schema',$id:'urn:malvin:ami:command:1',title:'AMI SDK-local command v1',
  description:'Portable command structure; runtime authority, gates, semantic validity and storage quotas remain mandatory. SDK management commands are not BLE/ANTP messages.',
  oneOf:[...['create','record_conversation'].map(op=>variant(op,{item:write})),variant('update',{id:identifier,expectedRevision:integer(1,1e9),item:write}),
    variant('delete',{id:identifier,expectedRevision:integer(1,1e9)}),...['retrieve','retrieve_personal_record'].map(op=>variant(op,{id:identifier})),
    ...['search','retrieve_conversation_context'].map(op=>variant(op,{query:{type:'string',maxLength:500},limit:integer(1,10)})),
    ...['list','maintenance','erase','export'].map(op=>variant(op)),variant('settings',{policy})],
};
