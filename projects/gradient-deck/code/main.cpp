#include <Arduino.h>
#include <Preferences.h>
#include "deck.h"

namespace {
Preferences saved;
bool ready=false;
uint32_t lastUpdate=0, lastFrame=0;
}

// The launcher and the games use the same storage for settings and records.
// Skip a flash write when the number has not changed.
uint32_t deckRead(const char* key) { return saved.getUInt(key,0); }
void deckWrite(const char* key, uint32_t value) {
    if(saved.getUInt(key,0)!=value) saved.putUInt(key,value);
}

bool deckReadBytes(const char* key,void* destination,size_t count) {
    return saved.getBytesLength(key)==count && saved.getBytes(key,destination,count)==count;
}
void deckWriteBytes(const char* key,const void* data,size_t count) { saved.putBytes(key,data,count); }

void setup() {
    Serial.begin(115200);
    // Initialize the display, touch interface and controller bus before the launcher.
    ready=beginHardware();
    if(ready) {
        saved.begin("gradient-deck",false);
        deck::start(millis());
    }
    Serial.println(ready?"Gradient Deck ready":"Gradient Deck: display initialization failed");
}

void loop() {
    if(!ready) { delay(1000); return; }
    const uint32_t now=millis();
    // Read controls more often than I draw. A quick tap can start between frames.
    if(now-lastUpdate<9) { delay(1); return; }
    const float elapsed=deck::limit((now-lastUpdate)*.001f,.009f,.32f);
    lastUpdate=now;
    Input input=controls();
    serviceDiagnostics(input);
    // Use small physics steps even after a slow frame or temporary I2C stall.
    const int steps=deck::max(1,int(ceilf(elapsed/.022f)));
    for(int step=0;step<steps;++step) {
        deck::advance(input,elapsed/steps,now);
        // A press or tap should only count once, even if this pass needs several
        // physics updates. A held button stays in input.buttons.
        input.pressed=0;
        input.tap=false;
    }
    const uint32_t afterInput=millis();
    // Forty milliseconds between draws caps the display updates at 25 per
    // second. I also skip the draw when the menu has not changed.
    if(afterInput-lastFrame<40 || !deck::needsRedraw()) return;
    lastFrame=afterInput;
    deck::draw(afterInput);
    // Send the completed image to the LCD.
    present();
}
