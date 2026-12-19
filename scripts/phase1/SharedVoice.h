#pragma once
// Immutable content-addressed voice files. No authentication is established here.
// Mutations are called only from the existing approved ANTP operation context.
static String sharedVoicePath(const String& hash){return "/v"+hash.substring(0,28);}
static bool verifySharedVoice(File& file,const String& expected,ManifestDocument& doc,uint32_t& dataStart){
  if(!file||file.size()<48||file.size()>MAX_PACKAGE_BYTES||!validSha(expected))return false;
  uint8_t h[16];if(!file.seek(0)||file.read(h,16)!=16||memcmp(h,"AVPK\1\0\0\0",8))return false;
  uint32_t length=getU32(h+8),data=getU32(h+12);
  if(!length||length>192*1024)return false;
  dataStart=16+pad4u32(length);
  if(uint64_t(dataStart)+data+32!=file.size())return false;
  String hash;if(!packageHash(file,file.size()-32,hash)||hash!=expected)return false;
  uint8_t trailer[32];if(!file.seek(file.size()-32)||file.read(trailer,32)!=32||hexBytes(trailer,32)!=hash)return false;
  doc=ManifestDocument(192*1024);
  if(!file.seek(16)||deserializeJson(doc,file)||doc["format"]!="alex-voice-library"||doc["version"]!=1)return false;
  JsonArray rs=doc["resources"];if(rs.size()<10||rs.size()>512)return false;
  uint32_t cursor=0;
  for(JsonObject r:rs){
    uint32_t size=r["size"];String id=r["id"],format=r["format"];
    if(id.isEmpty()||r["offset"]!=cursor||!size||size>data-cursor||r["kind"]!="voice"||
       r["voicePackId"]!=doc["packId"]||r["channels"]!=1||r["bits"]!=16)return false;
    for(JsonObject previous:rs){if(previous==r)break;if(previous["id"]==r["id"])return false;}
    if(format=="adpcm_ima_wav"){
      sophieWav::Info info;if(r["rate"]!=16000||!sophieWav::inspect(file,dataStart+cursor,size,info))return false;
      uint8_t head[4];
      for(uint32_t p=0;p<info.bytes;p+=1024)if(!file.seek(info.start+p)||file.read(head,4)!=4||head[2]>88||head[3])return false;
    }
    else if(format=="pcm_s16le"){if(r["rate"]!=16000||size%2)return false;}
    else if(format=="mp3"){
#ifndef ARDUINO_HAS_MP3_DECODER
      return false;
#else
      if(r["rate"]!=24000)return false;
#endif
    }else return false;
    String actual;if(!hashFileRange(file,dataStart+cursor,size,actual)||actual!=r["sha256"].as<String>())return false;
    for(uint32_t p=size;p<pad4u32(size);p++){if(!file.seek(dataStart+cursor+p)||file.read()!=0)return false;}
    cursor+=pad4u32(size);
  }
  const char* required[]={"hello","understood","battery_low","device_connected","command_failed","goodbye","sys_unknown","sys_unsupported","sys_unavailable","sys_not_saved"};
  for(auto id:required){bool found=false;for(JsonObject r:rs)if(r["id"]==id)found=true;if(!found)return false;}
  return cursor==data;
}
static bool resolveSharedVoice(JsonObject reference,ManifestDocument& doc,uint32_t& start){
  String hash=reference["sha256"];if(!validSha(hash))return false;
  File file=SPIFFS.open(sharedVoicePath(hash),"r");
  return file&&file.size()==reference["bytes"].as<uint32_t>()&&verifySharedVoice(file,hash,doc,start)&&
    doc["packId"]==reference["id"]&&doc["packVersion"]==reference["version"];
}
static bool sharedVoiceReferenced(const String& hash){
  for(const char* slot:slots){File file=SPIFFS.open(slot,"r");if(!file)continue;
    uint8_t h[16];if(file.read(h,16)!=16)return true;uint32_t n=getU32(h+8);if(n>192*1024)return true;
    ManifestDocument doc(256*1024);if(deserializeJson(doc,file))return true;
    if(doc["voiceManifest"]["external"]["sha256"]==hash)return true;
  }
  return false;
}
static bool removeSharedVoice(const String& hash){
  if(!phase1CandidateInstallerContext()||!validSha(hash)||sharedVoiceReferenced(hash))return false;
  File file=SPIFFS.open(sharedVoicePath(hash),"r");ManifestDocument doc(0);uint32_t start=0;
  if(!verifySharedVoice(file,hash,doc,start))return false;file.close();
  return SPIFFS.remove(sharedVoicePath(hash));
}
