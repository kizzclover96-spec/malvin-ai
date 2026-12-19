// Startup compatibility check only. NativeStore.load still validates the full identity.
extern "C" bool phase1BenchReadRoots(void){
  nvs_handle_t check;
  if(nvs_open_from_partition("alx_secure","phase1",NVS_READONLY,&check)!=ESP_OK)return false;
  static Phase1NativeRecord r{};
  size_t size=sizeof(r);
  bool ok=nvs_get_blob(check,"record",&r,&size)==ESP_OK&&size==sizeof(r)&&r.version==1&&
          phase1FactoryRootsMatch(r.ownerRoot,r.timeRoot);
  nvs_close(check);
  phase1SecretClear(&r,sizeof(r));
  return ok;
}
