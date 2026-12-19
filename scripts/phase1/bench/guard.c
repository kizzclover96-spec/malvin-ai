// External provisioning only. Executed before bootloader_init() in ESP-IDF 5.5.5.
#include "sdkconfig.h"
#include "esp_secure_boot.h"
#include "esp_flash_encrypt.h"
#include "esp_efuse.h"
#include "esp_efuse_table.h"
#if !CONFIG_SECURE_BOOT_V2_ENABLED || !CONFIG_SECURE_FLASH_ENCRYPTION_MODE_RELEASE || CONFIG_EFUSE_VIRTUAL || !CONFIG_SECURE_ENABLE_SECURE_ROM_DL_MODE || CONFIG_SECURE_DISABLE_ROM_DL_MODE
#error Require ESP32-S3 hardware protections
#endif
void bootloader_hooks_include(void){}
// Reject every partial state for which IDF's app startup would repair a digest,
// burn an unused-slot revocation or lock the encryption counter.
static bool ready(void){
    if(!esp_secure_boot_enabled() || !esp_flash_encryption_enabled())return false;
    // IDF app startup otherwise programs ENABLE_SECURITY_DOWNLOAD before initArduino.
    // Require the exact reviewed recovery state already in hardware. No transitions.
    if(!esp_efuse_read_field_bit(ESP_EFUSE_ENABLE_SECURITY_DOWNLOAD) ||
       esp_efuse_read_field_bit(ESP_EFUSE_DIS_DOWNLOAD_MODE))return false;
    size_t count=0;
    if(esp_efuse_read_field_cnt(ESP_EFUSE_SPI_BOOT_CRYPT_CNT,&count)!=ESP_OK ||
       (count!=3 && !esp_efuse_read_field_bit(ESP_EFUSE_WR_DIS_SPI_BOOT_CRYPT_CNT)))return false;
    const esp_efuse_purpose_t purposes[]={
        ESP_EFUSE_KEY_PURPOSE_SECURE_BOOT_DIGEST0, ESP_EFUSE_KEY_PURPOSE_SECURE_BOOT_DIGEST1,
        ESP_EFUSE_KEY_PURPOSE_SECURE_BOOT_DIGEST2
    };
    bool usable=false;
    for(unsigned i=0;i<3;i++){
        esp_efuse_block_t block;
        bool revoked=esp_efuse_get_digest_revoke(i);
        if(!esp_efuse_find_purpose(purposes[i],&block)){
            if(!revoked)return false;
            continue;
        }
        if(!esp_efuse_get_keypurpose_dis_write(block))return false;
        if(revoked)continue;
        if(!esp_efuse_get_key_dis_write(block)||esp_efuse_get_key_dis_read(block)||
           esp_efuse_block_is_empty(block))return false;
        usable=true;
    }
    return usable;
}
void bootloader_before_init(void){
    if (!ready()) {
        // Never start the normal first-boot key generation path on a blank board.
        for (;;) { __asm__ volatile ("nop"); }
    }
}
