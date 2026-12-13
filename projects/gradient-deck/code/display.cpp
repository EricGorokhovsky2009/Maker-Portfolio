#include <Arduino.h>
#include <Wire.h>
#include <Preferences.h>
#include <esp_lcd_panel_rgb.h>
#include <esp_lcd_panel_ops.h>
#include <algorithm>
#include "esp_heap_caps.h"
#include "display.h"

namespace {
constexpr int Width=800, Height=480;
constexpr uint8_t Nano=0x42, Touch=0x5d;
esp_lcd_panel_handle_t panel;
uint16_t *frame;
int axis[4]={512,512,512,512}, center[4]={512,512,512,512};
uint8_t inverted=0, rawKeys=0, stableKeys=0;
// Looking at the front, the left stick uses A2 and A3. The right uses A0 and A1.
constexpr int channels[2][2]={{2,3},{0,1}};
constexpr const char* stickKeys[]={"stickL-v1","stickR-v1"};
stick_calibration::Mapping stickMap[2]{};
bool calibrated[2]={false,false};
// Rear-view wiring diagram places D5 on top, D4 on front right,
// D2 on bottom, and D3 on front left. Entries are indexed A, B, X, Y.
uint8_t facePins[]={4,1,2,8};
uint32_t keyChange=0, lastNanoRead=0;
uint8_t lastNanoButtons=0;
bool nanoReady=false, seenNano=false, touchHeld=false;
Preferences prefs;

bool writeI2c(uint8_t address, uint16_t reg, const uint8_t* bytes, size_t length, bool wide=false) {
    Wire.beginTransmission(address);
    if (wide) Wire.write(reg >> 8);
    Wire.write(reg & 255);
    if (length) Wire.write(bytes,length);
    return Wire.endTransmission() == 0;
}
bool readI2c(uint8_t address,uint16_t reg,uint8_t* data,size_t size,bool wide=false) {
    Wire.beginTransmission(address);
    if (wide) Wire.write(reg >> 8);
    Wire.write(reg & 255);
    if (Wire.endTransmission(false) || Wire.requestFrom(address,size)!=size) return false;
    for(size_t i=0;i<size;i++) data[i]=Wire.read();
    return true;
}
// Request a single snapshot. I reject incomplete or invalid data before
// changing the values that the game will use.
bool readNano(uint8_t& buttons) {
    uint8_t data[11];
    if (Wire.requestFrom(Nano, sizeof(data)) != sizeof(data)) {
        while (Wire.available()) Wire.read();
        return false;
    }
    // The last byte is the XOR of the first ten. Including it in the XOR
    // should bring the result back to zero.
    uint8_t checksum=0;
    for (uint8_t& byte : data) { byte=Wire.read(); checksum^=byte; }
    if (data[0]!=0x47 || checksum || data[9]>15) return false;
    int readings[4];
    for (int i=0;i<4;i++) {
        // Put the two bytes for each axis back into a single 10-bit value.
        readings[i]=data[1+2*i] | (data[2+2*i]<<8);
        if (readings[i]>1023) return false;
    }
    std::copy_n(readings,4,axis);
    buttons=data[9];
    return true;
}
// Each of the four face buttons needs one bit, and no two can share it.
bool validFace(const uint8_t (&pins)[4]) {
    uint8_t seen=0;
    for(uint8_t pin:pins) {
        if(!pin || pin>8 || (pin&(pin-1)) || (seen&pin)) return false;
        seen|=pin;
    }
    return true;
}
uint8_t mappedButtons(uint8_t physical) {
    uint8_t logical=0;
    for(int n=0;n<4;++n) if(physical&facePins[n]) logical|=1u<<n;
    return logical;
}
stick_calibration::Sample stickSamples(int side) {
    return {uint16_t(axis[channels[side][0]]),uint16_t(axis[channels[side][1]])};
}
float value(int channel) {
    const int mid=center[channel], delta=axis[channel]-mid;
    // The installed controller reads about 350 at rest with a 5 V ADC
    // reference. Estimate a symmetric travel until actual endpoints are saved.
    const float span=std::max(160,std::min(mid,1023-mid));
    const float magnitude=std::clamp((std::abs(delta)/span-.14f)/.86f,0.f,1.f);
    return std::copysign(magnitude,float(delta));
}
stick_calibration::Point stickValue(int side) {
    if(!nanoReady) return {0,0};
    // Use the measured profile if I have one. Otherwise swap the axes on the
    // right stick and reverse one to match how the board is mounted.
    auto point=calibrated[side]?stickMap[side].read(stickSamples(side)):
        (side==0?stick_calibration::Point{value(2),value(3)}:
                 stick_calibration::Point{value(1),-value(0)});
    if(inverted&(1<<(side*2))) point.x=-point.x;
    if(inverted&(1<<(side*2+1))) point.y=-point.y;
    return point;
}
}

bool beginHardware() {
    Wire.begin(8,9,100000);
    Wire.setTimeOut(12);
    // CH422G command addresses. Leave SD deselected, USB on the device path.
    if (!writeI2c(0x24,0x01,nullptr,0)) return false;
    pinMode(4,OUTPUT);
    digitalWrite(4,LOW);
    writeI2c(0x38,0xd0,nullptr,0);
    delay(110);
    writeI2c(0x38,0xda,nullptr,0);
    delay(110);
    pinMode(4,INPUT);

    // Waveshare ST7262 RGB565 pin mapping and porch timing.
    const int pins[]={14,38,18,17,10,39,0,45,48,47,21,1,2,42,41,40};
    esp_lcd_rgb_panel_config_t cfg={};
    cfg.clk_src=LCD_CLK_SRC_PLL160M;
    // The installed IDF 4.4 driver scans directly from PSRAM. Leave
    // bandwidth for the renderer and writes to the scanout buffer.
    cfg.timings.pclk_hz=12000000;
    cfg.timings.h_res=Width;
    cfg.timings.v_res=Height;
    cfg.timings.hsync_pulse_width=4;
    cfg.timings.hsync_back_porch=8;
    cfg.timings.hsync_front_porch=8;
    cfg.timings.vsync_pulse_width=4;
    cfg.timings.vsync_back_porch=8;
    cfg.timings.vsync_front_porch=8;
    cfg.timings.flags.pclk_active_neg=1;
    cfg.data_width=16;
    cfg.psram_trans_align=64;
    cfg.hsync_gpio_num=46;
    cfg.vsync_gpio_num=3;
    cfg.de_gpio_num=5;
    cfg.pclk_gpio_num=7;
    cfg.disp_gpio_num=-1;
    std::copy_n(pins,16,cfg.data_gpio_nums);
    cfg.flags.fb_in_psram=1;
    frame=(uint16_t*)heap_caps_aligned_calloc(64,Width*Height,sizeof(uint16_t),MALLOC_CAP_SPIRAM);
    if(!frame || esp_lcd_new_rgb_panel(&cfg,&panel)!=ESP_OK || esp_lcd_panel_init(panel)!=ESP_OK) return false;
    setRasterBuffer(frame,Width,Height,2);
    writeI2c(0x38,0xde,nullptr,0);
    // Reload each stick independently. Reject saved mappings that no longer pass the checks.
    if(prefs.begin("gradient-nano")) {
        if(prefs.getBytesLength("center")==sizeof(center)) prefs.getBytes("center",center,sizeof(center));
        for(auto& midpoint:center) if(midpoint<100 || midpoint>923) midpoint=512;
        inverted=prefs.getUChar("invert-v2",0);
        for(int side=0;side<2;++side) {
            stick_calibration::Profile profile;
            const char* key=stickKeys[side];
            if(prefs.getBytesLength(key)==sizeof(profile) && prefs.getBytes(key,&profile,sizeof(profile))==sizeof(profile))
                calibrated[side]=stick_calibration::fit(profile,stickMap[side]);
        }
        uint8_t stored[4];
        if(prefs.getBytesLength("face-v1")==sizeof(stored) &&
           prefs.getBytes("face-v1",stored,sizeof(stored))==sizeof(stored) && validFace(stored))
            std::copy_n(stored,4,facePins);
    }
    return true;
}

Input controls() {
    Input state;
    const uint32_t now=millis();
    uint8_t packet=0;
    if(readNano(packet)) {
        seenNano=true;
        lastNanoRead=now;
        lastNanoButtons=packet;
    }
    // A single missed reply should not interrupt a game. After 240 ms without
    // a good packet, release the controls so a character cannot get stuck moving.
    nanoReady=seenNano&&now-lastNanoRead<240;
    const uint8_t sample=nanoReady?lastNanoButtons:0;
    if(!nanoReady) stableKeys=rawKeys=0;
    if(sample!=rawKeys) { rawKeys=sample; keyChange=now; }
    // Wait for the switches to settle before accepting the new state. Only
    // newly pressed buttons belong in pressed. All held ones go in buttons.
    if(now-keyChange>=16) {
        state.pressed=mappedButtons(rawKeys & ~stableKeys);
        stableKeys=rawKeys;
    }
    state.buttons=mappedButtons(stableKeys);
    uint8_t status=0;
    if(readI2c(Touch,0x814e,&status,1,true) && (status&0x80)) {
        touchHeld=false;
        uint8_t point[5];
        if((status&15)>0 && readI2c(Touch,0x814f,point,5,true)) {
            touchHeld=true;
            // The touch panel reports 800 by 480 pixels. Game hit boxes use a 400 by
            // 240 coordinate system, so I divide both coordinates by two.
            state.tx=constrain((point[1] | point[2]<<8)/2,0,399);
            state.ty=constrain((point[3] | point[4]<<8)/2,0,239);
        }
        const uint8_t zero=0;
        writeI2c(Touch,0x814e,&zero,1,true);
        static bool previous=false;
        state.tap=touchHeld && !previous;
        previous=touchHeld;
    }
    static int tx=-1,ty=-1;
    if(state.tx>=0) { tx=state.tx; ty=state.ty; }
    if(touchHeld){state.tx=tx;state.ty=ty;}
    const auto left=stickValue(0), right=stickValue(1);
    state.lx=left.x; state.ly=left.y; state.rx=right.x; state.ry=right.y;
    state.nano=nanoReady;
    state.rawController=nanoReady;
    state.rawStick[0]=stickSamples(0);
    state.rawStick[1]=stickSamples(1);
    state.rawButtons=stableKeys;
    return state;
}
void recenter() {
    if(!nanoReady) return;
    for(int side=0;side<2;++side) {
        if(calibrated[side]) continue;
        for(int channel:channels[side]) center[channel]=axis[channel];
    }
    prefs.putBytes("center",center,sizeof(center));
}
void flipAxis(int i) {
    inverted ^= 1<<i;
    prefs.putUChar("invert-v2",inverted);
}
bool saveStickCalibration(int side,const stick_calibration::Profile& profile) {
    if(side<0 || side>1) return false;
    stick_calibration::Mapping mapping{};
    if(!stick_calibration::fit(profile,mapping) ||
       prefs.putBytes(stickKeys[side],&profile,sizeof(profile))!=sizeof(profile)) return false;
    stickMap[side]=mapping;
    calibrated[side]=true;
    inverted&=~(3u<<(side*2));
    prefs.putUChar("invert-v2",inverted);
    return true;
}
bool saveFaceButtons(const uint8_t (&pins)[4]) {
    if(!validFace(pins) || prefs.putBytes("face-v1",pins,sizeof(pins))!=sizeof(pins)) return false;
    std::copy_n(pins,4,facePins);
    return true;
}
// D starts the serial readout and d stops it. Compare the raw pins with
// the mapped stick values to see which stage changes a direction.
void serviceDiagnostics(const Input& input) {
    static bool enabled=false;
    static uint32_t printedAt=0;
    while(Serial.available()) {
        const int command=Serial.read();
        if(command=='D') enabled=true;
        else if(command=='d') enabled=false;
    }
    const uint32_t now=millis();
    if(!enabled || now-printedAt<100) return;
    printedAt=now;
    Serial.printf("controls %s raw=%d,%d,%d,%d keys=0x%x mapped=%.2f,%.2f,%.2f,%.2f bits=0x%x\n",
                  input.nano?"linked":"offline",axis[0],axis[1],axis[2],axis[3],
                  input.rawButtons,input.lx,input.ly,input.rx,input.ry,input.buttons);
}
void present() { esp_lcd_panel_draw_bitmap(panel,0,0,Width,Height,frame); }
