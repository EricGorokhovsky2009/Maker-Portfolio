#pragma once
#include "deck.h"
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#endif

// Reserve a near-black pixel for the web player's scenery. The browser
// moves the far planes continuously between the handheld's integer pixels.
inline void landscape(int scene,float clock,float camera,int level) {
    rect(0,0,400,240,rgb(0x080408));
#ifdef __EMSCRIPTEN__
    EM_ASM({Module["panorama"]=Array($0,$1,$2,$3)},scene,clock,camera,level);
#endif
}

// Only play a cue on a successful game action. Draw calls also run in
// the pause menu, so they should never produce audio.
inline void cue(const char* action, int value=0) {
#ifdef __EMSCRIPTEN__
    EM_ASM({
        if(Module["sound"]) Module["sound"](UTF8ToString($0),$1);
    },action,value);
#endif
}
