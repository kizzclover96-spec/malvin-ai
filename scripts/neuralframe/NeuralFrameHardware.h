#pragma once
// Rebuilt allocation explicitly supplied by the owner on 17 December 2026.
namespace neuralframe {
constexpr int HrSda=38,HrScl=9,ImuSda=1,ImuScl=2,LedPin=12,SecurityButton=47;
constexpr int Motors[4]={13,14,-1,-1}; // GPIO38 is exclusively MAX SDA; GPIO39 stays reserved.
constexpr unsigned PhysicalLedCount=0; // Must be counted, then reviewed before physical activation.
constexpr bool LedWiringConfirmed=false;
constexpr bool TopIsFirstPixel=true;
constexpr unsigned ProvisionalLedBudgetMa=100;
static_assert(HrSda!=ImuSda&&HrScl!=ImuScl,"Independent I2C clocks and data required");
static_assert(HrSda!=13&&HrSda!=14&&LedPin!=7&&SecurityButton==47,"Rebuilt pin safety");
}
