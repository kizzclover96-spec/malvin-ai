// Standalone IDF diagnostic. No Arduino startup, NVS, filesystem, keys, radio or commands.
#include "sdkconfig.h"
#include "driver/gpio.h"
#include "driver/rmt_tx.h"
#include "esp_psram.h"
#include "esp_flash.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include <stdio.h>
#include "Phase1PhysicalInputConfig.h"
#if CONFIG_SECURE_BOOT || CONFIG_SECURE_FLASH_ENC_ENABLED || CONFIG_SECURE_SIGNED_APPS || CONFIG_SECURE_ENABLE_SECURE_ROM_DL_MODE || CONFIG_SECURE_DISABLE_ROM_DL_MODE || CONFIG_BOOTLOADER_APP_ANTI_ROLLBACK || CONFIG_EFUSE_VIRTUAL
#error Invalid diagnostic configuration
#endif
_Static_assert(ALEX_PHASE1_CONFIRM_GPIO==47 && ALEX_PHASE1_CONFIRM_ACTIVE_LOW==1, "review input");
static rmt_channel_handle_t strip;
static rmt_encoder_handle_t encoder;
static esp_err_t led_init(void) {
    const rmt_tx_channel_config_t tx = {.gpio_num=GPIO_NUM_12,.clk_src=RMT_CLK_SRC_DEFAULT,
        .resolution_hz=10000000,.mem_block_symbols=64,.trans_queue_depth=1};
    const rmt_bytes_encoder_config_t bits = {
        .bit0={.level0=1,.duration0=3,.level1=0,.duration1=9},
        .bit1={.level0=1,.duration0=8,.level1=0,.duration1=4},.flags.msb_first=1};
    esp_err_t err=rmt_new_tx_channel(&tx,&strip);
    if(err==ESP_OK)err=rmt_new_bytes_encoder(&bits,&encoder);
    if(err==ESP_OK)err=rmt_enable(strip);
    return err;
}
static esp_err_t led(bool down) {
    // Only the first of 60 LEDs. Dim white, distinct from ownership indicators.
    static uint8_t data[180];
    data[0]=data[1]=data[2]=down?5:0;
    const rmt_transmit_config_t cfg={.loop_count=0};
    esp_err_t err=rmt_transmit(strip,encoder,data,sizeof data,&cfg);
    return err==ESP_OK?rmt_tx_wait_all_done(strip,100):err;
}
void app_main(void) {
    uint32_t bytes=0;
    printf("DIAG ONLY / no ownership / no commands\n");
    if(esp_flash_get_size(NULL,&bytes)!=ESP_OK || bytes!=16777216 || esp_psram_get_size()!=8388608){
        printf("STOP: memory geometry\n");return;
    }
    const gpio_config_t input={.pin_bit_mask=1ULL<<ALEX_PHASE1_CONFIRM_GPIO,.mode=GPIO_MODE_INPUT,.pull_up_en=GPIO_PULLUP_ENABLE};
    if(gpio_config(&input)!=ESP_OK||led_init()!=ESP_OK){printf("STOP: IO\n");return;}
    printf("16 MiB flash / 8 MiB PSRAM / input 47 / LED 12\n");
    int raw=-1,stable=-1;int64_t changed=0,down=0;
    for(;;){
        int value=gpio_get_level(ALEX_PHASE1_CONFIRM_GPIO);
        int64_t now=esp_timer_get_time();
        if(raw!=value){raw=value;changed=now;}
        if(stable!=raw && now-changed>=50000){
            stable=raw;
            if(led(!stable)!=ESP_OK){printf("STOP: LED\n");return;}
            if(!stable){down=now;printf("IO47 LOW\n");}
            else printf("IO47 HIGH / held %lld ms\n",down?(long long)((now-down)/1000):0LL);
        }
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}
