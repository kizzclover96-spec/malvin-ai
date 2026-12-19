// Development bench only. Do not initialize the legacy plaintext default
  // partition. Preflight requires separately prepared encrypted defaults.
  if (!esp_secure_boot_enabled() || !esp_flash_encryption_enabled() ||
      esp_get_flash_encryption_mode()!=ESP_FLASH_ENC_MODE_RELEASE) abort();
  const esp_partition_t *keys=esp_partition_find_first(ESP_PARTITION_TYPE_DATA,ESP_PARTITION_SUBTYPE_DATA_NVS_KEYS,"alx_keys");
  if (!keys || !keys->encrypted || keys->address!=0xc00000 || keys->size!=4096) abort();
  nvs_sec_cfg_t cfg={0};
  esp_err_t err=nvs_flash_read_security_cfg(keys,&cfg);
  const esp_partition_t *state=esp_partition_find_first(ESP_PARTITION_TYPE_DATA,ESP_PARTITION_SUBTYPE_DATA_NVS,"alx_secure");
  if(!state || state->encrypted || state->address!=0xc01000 || state->size!=0xf000)abort();
  nvs_stats_t stats;
  esp_err_t prior=nvs_get_stats("alx_secure",&stats);
  if(prior!=ESP_ERR_NVS_NOT_INITIALIZED && prior!=ESP_ERR_NVS_PART_NOT_FOUND)abort();
  if (err==ESP_OK) err=nvs_flash_secure_init_partition("alx_secure",&cfg);
  for(size_t i=0;i<sizeof(cfg);++i)((volatile unsigned char *)&cfg)[i]=0;
  if (err!=ESP_OK) abort();
  nvs_handle_t check;
  extern bool phase1BenchReadRoots(void);
  if(!phase1BenchReadRoots())abort();
  // XTS tweaks are partition-relative. Never reuse the ownership key for defaults.
  _Static_assert(sizeof(cfg)==64,"NVS key ABI");
  if(nvs_open_from_partition("alx_secure","bench",NVS_READONLY,&check)!=ESP_OK)abort();
  size_t size=sizeof(cfg);
  err=nvs_get_blob(check,"default_xts",&cfg,&size);
  nvs_close(check);
  if(nvs_flash_deinit_partition("alx_secure")!=ESP_OK || err!=ESP_OK || size!=sizeof(cfg) ||
     !memcmp(cfg.eky,cfg.tky,NVS_KEY_SIZE))abort();
  err=nvs_flash_secure_init(&cfg);
  for(size_t i=0;i<sizeof(cfg);++i)((volatile unsigned char *)&cfg)[i]=0;
  if (err!=ESP_OK) abort();
  uint32_t version=0;
  if(nvs_open("bench",NVS_READONLY,&check)!=ESP_OK)abort();
  err=nvs_get_u32(check,"layout",&version);
  nvs_close(check);
  if(err!=ESP_OK || version!=1)abort(); // layout marker only, never an identity grant
