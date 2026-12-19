// Exercise the exact staged C predicate with read-only inputs. No IDF, ROM or target execution.
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
const here=fileURLToPath(new URL('.',import.meta.url));
const root=join(here,'../../../.local/p1prep');
const code=readFileSync(join(here,'guard.c'),'utf8').replaceAll('\r','');
assert.equal(code,readFileSync(join(root,'secured/bootloader_components/benchguard/guard.c'),'utf8').replaceAll('\r',''));
const input=code.slice(code.indexOf('static bool ready('), code.indexOf('void bootloader_before_init('));
const stubs=`
typedef unsigned size_t;
typedef int bool, esp_efuse_purpose_t, esp_efuse_block_t;
enum {false=0,true=1,ESP_OK=0,ESP_EFUSE_SPI_BOOT_CRYPT_CNT=10,ESP_EFUSE_WR_DIS_SPI_BOOT_CRYPT_CNT=11};
enum {ESP_EFUSE_KEY_PURPOSE_SECURE_BOOT_DIGEST0, ESP_EFUSE_KEY_PURPOSE_SECURE_BOOT_DIGEST1, ESP_EFUSE_KEY_PURPOSE_SECURE_BOOT_DIGEST2};
enum {ESP_EFUSE_ENABLE_SECURITY_DOWNLOAD=12,ESP_EFUSE_DIS_DOWNLOAD_MODE=13};
static int sb, fe, count, lock, present, revoked, purpose, write, read, blank, secureDownload, blocked;
static int esp_secure_boot_enabled(void){return sb;}
static int esp_flash_encryption_enabled(void){return fe;}
static int esp_efuse_read_field_cnt(int f,size_t *out){*out=count;return count<0 || f!=10;}
static int esp_efuse_read_field_bit(int f){return f==11?lock:f==12?secureDownload:f==13?blocked:0;}
static int esp_efuse_get_digest_revoke(int i){return revoked & (1<<i);}
static int esp_efuse_find_purpose(int i,int *b){*b=i;return present & (1<<i);}
static int esp_efuse_get_keypurpose_dis_write(int i){return purpose & (1<<i);}
static int esp_efuse_get_key_dis_write(int i){return write & (1<<i);}
static int esp_efuse_get_key_dis_read(int i){return read & (1<<i);}
static int esp_efuse_block_is_empty(int i){return blank & (1<<i);}
`;
const wrapper=`
int probe(int a,int b,int c,int d,int e,int f,int g,int h,int i,int j,int k,int l){
 secureDownload=k;blocked=l;
 sb=a;fe=b;count=c;lock=d;present=e;revoked=f;purpose=g;write=h;read=i;blank=j;
 return ready();
}`;
const out=join(mkdtempSync(join(root,'guard-test-')),'read-only.wasm');
execFileSync(process.argv[2]||'clang',['--target=wasm32','-x','c','-nostdlib','-O1','-Werror',
  '-Wl,--no-entry','-Wl,--export=probe','-o',out,'-'],{input:stubs+input+wrapper});
const {instance}=await WebAssembly.instantiate(readFileSync(out));
const baseline=[1,1,1,1,1,6,1,1,0,0,1,0];
for(const [name,overrides,expected] of [
  ['locked and one usable slot',{},1],['three approved slots',{4:7,5:0,6:7,7:7},1],
  ['maxed counter',{2:3,3:0},1],['no secure boot',{0:0},0],['no flash encryption',{1:0},0],
  ['counter read error',{2:-1},0],['counter vulnerable to auto-lock',{3:0},0],
  ['missing digest without revocation',{5:4},0],['purpose unlocked',{6:0},0],
  ['digest writable',{7:0},0],['digest read locked',{8:1},0],['empty digest',{9:1},0],
  ['no live signer',{5:7},0],['unlocked revoked purpose',{4:3},0],
  ['unused third slot',{5:2},0],['ROM restriction would be automatic',{10:0},0],
  ['ROM recovery permanently unavailable',{11:1},0]
]) test(name,()=>assert.equal(instance.exports.probe(...Object.assign([...baseline],overrides)),expected));
