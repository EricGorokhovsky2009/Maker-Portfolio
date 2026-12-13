#include "game_registry.h"
#include "tutorial.h"
#include "studio.h"

namespace game1 { void playNow(); }
namespace game2 { void playNow(); }
namespace game3 { void playNow(); }
namespace game4 { void playNow(); }
namespace game5 { void playNow(); }


namespace deck {
namespace {
enum class Screen : uint8_t { Home, Collection, Playing, Pause, Controls, Records, Tutorial, Calibration };
constexpr int ShelfPitch=76, CoverWidth=72;
struct Theme { const char* name; uint16_t top, bottom, shade, glow; };
constexpr Theme themes[] = {
    {"Midnight",rgb(0x131821),rgb(0x352f47),rgb(0x262835),rgb(0x8e829a)},
    {"Sandstone",rgb(0x2b1e29),rgb(0x70493b),rgb(0x493139),rgb(0xc7957c)},
    {"Pine",rgb(0x0f2228),rgb(0x365d54),rgb(0x223c3b),rgb(0x88b4a1)}
};
constexpr const char* buttonName[]={"A","B","X","Y"};
constexpr int faceOrder[]={3,0,1,2};
constexpr int faceX[]={200,226,200,174};
constexpr int faceY[]={146,165,184,165};
constexpr const char* poseName[]={"Release the stick","Hold fully left","Hold fully right","Hold fully up","Hold fully down"};

struct ControllerSetup {
    int side=0, step=0;
    bool buttons=false, released=false;
    stick_calibration::Profile profile{};
    uint8_t pins[4]{};
    const char* notice="";
};

struct Shell {
    Screen screen=Screen::Home, back=Screen::Home, afterTutorial=Screen::Playing;
    int choice=0, homeAction=-1, running=-1, pauseChoice=0, settingsRow=0, theme=0;
    int dragX=-1, dragTitle=0;
    bool shelfSwiped=false;
    bool dirty=true, pauseLatched=false, touchMode=true;
    bool controller=false, reducedMotion=false, keyboard=false;
    uint32_t pauseStarted=0, readAt=0, startAt=0, calibrationNotice=0;
    bool holdingPause=false;
    float gameClock[GameCount]={}, focus[GameCount]={};
    bool started[GameCount]={};
    ControllerSetup setup;
    Input latest;
    Repeat horizontal, vertical;
} os;

const Theme& colors() { return themes[os.theme]; }

int cycle(int value,int size) { return (value%size+size)%size; }
void screen(Screen next) {
    os.screen=next;
    os.dragX=-1;
    if(next==Screen::Home) os.homeAction=-1;
    os.dirty=true;
    os.horizontal.clear(); os.vertical.clear();
}
void choose(int index) {
    os.choice=cycle(index,GameCount);
    os.dirty=true;
}
void previous() { screen(os.back); }
void openPanel(Screen panel) {
    os.back=os.screen;
    if(panel==Screen::Controls) os.settingsRow=0;
    screen(panel);
}
void leaveGame() {
    os.started[os.running]=false;
    os.running=-1;
    screen(Screen::Home);
}
// Starting a title for the first time sets up its world. If I return to
// an existing game, keep the session I left in memory.
void enterGame(int id,bool restart) {
    os.pauseLatched=(os.latest.buttons&(X|Y))==(X|Y);
    os.holdingPause=false;
    if(restart || !os.started[id]) {
        Games[id].start();
        os.gameClock[id]=0;
        os.started[id]=true;
    }
    os.running=id;
    deckWrite("gameSelect",id);
    screen(Screen::Playing);
}

void changeTheme(int amount=1) {
    os.theme=cycle(os.theme+amount,3);
    deckWrite("theme",os.theme);
    os.dirty=true;
}
void doSetting(int row) {
    os.dirty=true;
    if(row<4 && os.controller) flipAxis(row);
    else if(row==4 && os.controller) { recenter(); os.calibrationNotice=os.readAt+1600; }
    else if(row==5) changeTheme();
}
void updateGame(Input i,float dt,uint32_t now) {
    os.gameClock[os.running]+=dt;
    // Holding X and Y together opens pause once. Wait for a release before
    // letting the same combination open it again.
    const bool chord=(i.buttons&(X|Y))==(X|Y);
    if(chord) {
        if(!os.holdingPause) { os.holdingPause=true; os.pauseStarted=now; }
        if(!os.pauseLatched && now-os.pauseStarted>=610) {
            os.pauseLatched=true;
            pause();
            return;
        }
        i.pressed &= ~(X|Y);
        i.buttons &= ~(X|Y);
    } else {
        os.holdingPause=false; os.pauseLatched=false;
    }
    if(tap(i,367,0,33,31)) { pause(); return; }
    const auto& game=Games[os.running];
    if(game.backRequested(i)) leaveGame();
    else game.update(i,dt,now);

}
void openHomeAction(int index) {
    if(index==0) screen(Screen::Collection);
    else openPanel(index==1?Screen::Controls:Screen::Records);
}
void updateHome(const Input& i,uint32_t now) {
    const int row=os.vertical.step(i.ly,now);
    if(row<0 && os.homeAction<0) { os.homeAction=0; os.dirty=true; }
    if(row>0 && os.homeAction>=0) { os.homeAction=-1; os.dirty=true; }
    else if(row>0) { screen(Screen::Collection); return; }
    const int horizontal=os.horizontal.step(i.lx,now);
    if(horizontal && os.homeAction<0) choose(os.choice+horizontal);
    else if(horizontal) { os.homeAction=cycle(os.homeAction+horizontal,3); os.dirty=true; }
    if(press(i,X)) { openHomeAction(0); return; }
    if(press(i,Y)) { openHomeAction(1); return; }
    if(press(i,B)) {
        if(os.homeAction>=0) { os.homeAction=-1; os.dirty=true; }
        else openHomeAction(2);
        return;
    }
    if(tap(i,264,1,133,32)) { openHomeAction(min(2,(i.tx-264)/44)); return; }
    if(press(i,A)) {
        if(os.homeAction>=0) openHomeAction(os.homeAction);
        else openTitle(os.choice);
        return;
    }
    if(tap(i,14,94,104,50)) { openTitle(os.choice); return; }
    if(tap(i,118,94,116,50)) { openTutorial(); return; }
    if(tap(i,10,157,380,71)) {
        os.homeAction=-1;
        os.dirty=true;
        os.dragX=i.tx;
        os.dragTitle=(i.tx-10)/ShelfPitch;
        os.shelfSwiped=false;
    }
    if(os.dragX<0) return;
    if(i.tx<0) {
        os.dragX=-1;
        if(!os.shelfSwiped && os.dragTitle<GameCount) {
            if(os.dragTitle==os.choice) openTitle(os.dragTitle);
            else choose(os.dragTitle);
        }
    } else {
        const int distance=os.dragX-i.tx;
        if(abs(distance)>=46) {
            const int shift=distance>0?1:-1;
            choose(max(0,min(GameCount-1,os.choice+shift)));
            os.shelfSwiped=true;
            os.dragX=i.tx;
        }
    }
}
constexpr int LibraryColumns=3, TileWidth=121, TileHeight=82;
struct TilePosition { int x,y; };
TilePosition libraryTile(int id) {
    const int row=id/LibraryColumns;
    return {12+(id%LibraryColumns)*128+row*64,42+row*90};
}
void updateCollection(const Input& i,uint32_t now) {
    const int dx=os.horizontal.step(i.lx,now), dy=os.vertical.step(i.ly,now);
    if(dx) choose(os.choice+dx);
    if(dy) choose(max(0,min(GameCount-1,os.choice+dy*LibraryColumns)));
    if(press(i,B)||press(i,X)||tap(i,330,4,64,34)) { screen(Screen::Home); return; }
    if(press(i,A)) { openTitle(os.choice); return; }
    for(int id=0;id<GameCount;++id) {
        const auto tile=libraryTile(id);
        if(tap(i,tile.x,tile.y,TileWidth,TileHeight)) { openTitle(id); return; }
    }
}
void startCalibration(int side,bool buttons=false) {
    os.setup={};
    os.setup.side=side;
    os.setup.buttons=buttons;
    screen(Screen::Calibration);
}
// Capture the actual inputs before applying any existing correction.
void updateCalibration(const Input& i,uint32_t now) {
    auto& setup=os.setup;
    if(tap(i,319,5,81,36)) { screen(Screen::Controls); return; }
    if(!i.rawController) return;
    if(setup.buttons) {
        if(!i.rawButtons) { setup.released=true; return; }
        if(!setup.released || (i.rawButtons&(i.rawButtons-1))) return;
        setup.released=false;
        for(uint8_t pin:setup.pins) if(pin==i.rawButtons) {
            setup.notice="That button is already mapped";
            os.dirty=true;
            return;
        }
        setup.pins[faceOrder[setup.step++]]=i.rawButtons;
        setup.notice="";
        os.dirty=true;
        if(setup.step==4) {
            if(saveFaceButtons(setup.pins)) {
                os.calibrationNotice=now+1600;
                screen(Screen::Controls);
            } else startCalibration(0,true);
        }
        return;
    }
    if(!tap(i,263,191,125,41)) return;
    const auto sample=i.rawStick[setup.side];
    if(setup.step>0) {
        const auto diff=stick_calibration::delta(sample,setup.profile.poses[0]);
        // I compare the two raw signals with center. If the distance is less than
        // 75 counts, the user still needs to move the stick or check the signal.
        if(std::hypot(diff.x,diff.y)<75.f) {
            setup.notice="No movement detected. Hold the stick at the edge.";
            os.dirty=true;
            return;
        }
    }
    setup.profile.poses[setup.step++]=sample;
    os.dirty=true;
    setup.notice="";
    if(setup.step<stick_calibration::PoseCount) return;
    stick_calibration::Mapping mapping{};
    // Reject a bad set of five readings before replacing the last good one.
    if(!stick_calibration::fit(setup.profile,mapping)) {
        setup.step=0;
        setup.notice="The two axes are not independent. Check stick wiring.";
        return;
    }
    if(!saveStickCalibration(setup.side,setup.profile)) {
        setup.step=0;
        setup.notice="Could not save. Try again.";
        return;
    }
    os.calibrationNotice=now+1600;
    screen(Screen::Controls);
}
void updateControls(const Input& i,uint32_t now) {
    if(press(i,B)||tap(i,330,9,64,25)) { previous(); return; }
    if(i.rawController && tap(i,118,37,70,34)) { startCalibration(0); return; }
    if(i.rawController && tap(i,313,37,70,34)) { startCalibration(1); return; }
    if(i.rawController && tap(i,136,193,112,32)) { startCalibration(0,true); return; }
    const int dx=os.horizontal.step(i.lx,now);
    const int dy=os.vertical.step(i.ly,now);
    if(dx) os.settingsRow=cycle(os.settingsRow+dx,6);
    if(dy) os.settingsRow=os.settingsRow<4?(dy<0?cycle(os.settingsRow-2,4):4+os.settingsRow%2):
                                           (dy<0?os.settingsRow-2:os.settingsRow-4);
    os.dirty|=dx!=0 || dy!=0;
    if(press(i,X)||tap(i,13,193,112,32)) { doSetting(4); return; }
    if(press(i,Y)||tap(i,245,193,143,32)) { doSetting(5); return; }
    if(press(i,A)) { doSetting(os.settingsRow); return; }
    if(tap(i,16,111,365,25)) {
        const bool rightStick=i.tx>=200;
        const int local=i.tx-(rightStick?207:12);
        if(local>=10 && local<=172) {
            os.settingsRow=(rightStick?2:0)+(local>=91?1:0);
            doSetting(os.settingsRow);
        }
    }
}
void updateRecords(const Input& i) {
    if(press(i,B)||tap(i,330,4,64,34)) previous();
}
constexpr int PauseTop=96, PausePitch=26, PauseItems=4;

void finishTutorial() {
    screen(os.afterTutorial);
}

void updatePause(const Input& i,uint32_t now) {
    if(press(i,B)) { screen(Screen::Playing); return; }
    const int change=os.vertical.step(i.ly,now);
    if(change) {
        os.pauseChoice=cycle(os.pauseChoice+change,PauseItems);
        os.dirty=true;
    }
    const bool touched=tap(i,125,PauseTop,150,PauseItems*PausePitch);
    const int chosen=touched?(i.ty-PauseTop)/PausePitch:os.pauseChoice;
    if(!press(i,A) && !touched) return;
    if(chosen==0) screen(Screen::Playing);
    else if(chosen==1) openTutorial();
    else if(chosen==2) enterGame(os.running,true);
    else returnHome();
}
void background() {
    const auto& theme=colors();
    gradient(0,0,400,240,theme.top,mix(theme.bottom,Games[os.choice].info.accent,.09f));
}
void header(const char* headline) {
    text(13,8,headline,Chalk,true);
}
void homeIcons() {
    const char* names[]={"Library","Settings","Records"};
    for(int n=0;n<3;++n) {
        const int x=286+n*44,y=16;
        const bool focused=n==os.homeAction;
        roundPanel(x-16,y-12,32,24,9,focused?Chalk:colors().shade);
        const auto ink=focused?Night:Chalk;
        if(n==0) {
            for(int i=0;i<4;++i) rect(x-5+(i%2)*6,y-5+(i/2)*6,4,4,ink);
        } else if(n==1) {
            for(int j=-1;j<=1;++j) {
                line(x-6,y+j*4,x+6,y+j*4,ink);
                dot(x+j*3,y+j*4,2,ink);
            }
        } else {
            rect(x-6,y+1,3,5,ink); rect(x-1,y-3,3,9,ink); rect(x+4,y-6,3,12,ink);
        }
    }
    if(os.homeAction>=0) right(257,11,names[os.homeAction],Chalk);
}
void tileTitle(int center,int y,int maxWidth,const char* title,uint16_t tone) {
    if(textWidth(title)<=maxWidth) {
        centered(center,y,title,tone);
        return;
    }
    char shortened[40];
    unsigned size=min(unsigned(strlen(title)),unsigned(sizeof(shortened)-4));
    while(size>0) {
        memcpy(shortened,title,size);
        memcpy(shortened+size,"...",4);
        if(textWidth(shortened)<=maxWidth) {
            centered(center,y,shortened,tone);
            return;
        }
        --size;
    }
}
void shelfTitle(int center,int y,const char* title,uint16_t tone) {
    constexpr int width=CoverWidth-7;
    const char* split=strchr(title,' ');
    const int span=textWidth(title);
    if(span<=width || !split || split-title>=38) {
        text(center-min(width,span)/2,y+6,title,tone,false,width);
        return;
    }
    char first[39];
    const auto count=static_cast<size_t>(split-title);
    memcpy(first,title,count);
    first[count]=0;
    tileTitle(center,y,width,first,tone);
    tileTitle(center,y+10,width,split+1,tone);
}
// Keep the original covers available offline. In the browser, reserve the
// same pixels for full-resolution gameplay from the matching web build.
void preview(int id,int x,int y,int w,int h,float time,bool banner=false) {
#ifdef __EMSCRIPTEN__
    if(EM_ASM_INT({
        return Module["preview"] && Module["preview"]($0,$1,$2,$3,$4,$5) ? 1 : 0;
    },id,x,y,w,h,int(banner))) {
        roundPanel(x,y,w,h,banner?10:5,rgb(0x080408));
        return;
    }
#endif
    if(banner) featuredCover(id,x,y,w,h,time);
    else cover(id,x,y,w,h,time);
}
void home(float time) {
    for(int n=0;n<4;++n) {
        const int h=5+n*2;
        roundPanel(13+n*4,16-h/2,3,h,1,mix(Sun,Aqua,n/3.f));
    }
    text(34,10,"Gradient Deck",Chalk);
    homeIcons();
    const auto& game=Games[os.choice].info;
    const auto tint=game.accent;
    preview(os.choice,10,35,380,113,time,true);
    const bool large=textWidth(game.name,true)<=212;
    const int titleY=large?66:74;
    text(25,titleY+1,game.name,Black,large);
    text(24,titleY,game.name,Chalk,large);
    const char* label=os.started[os.choice]?"Resume":"Play";
    roundPanel(23,101,91,31,13,tint);
    triangle({34,110},{34,123},{43,116.5f},Night);
    centered(75,111,label,Night);
    roundPanel(121,102,103,29,12,mix(Night,tint,.28f));
    roundPanel(122,103,101,27,11,Black);
    centered(172,111,"How to play",Chalk);
    {
        const RasterClip clip(10,155,380,77);
        for(int id=0;id<GameCount;++id) {
            const int x=10+ShelfPitch*id;
            const float f=os.reducedMotion?(id==os.choice?1.f:0.f):os.focus[id];
            const int y=159-pixel(3*f),h=66+pixel(6*f);
            const bool focused=id==os.choice && os.homeAction<0;
            roundPanel(x,y,CoverWidth,h,8,focused?tint:colors().shade);
            roundPanel(x+2,y+2,CoverWidth-4,h-4,6,Night);
            preview(id,x+4,y+4,CoverWidth-8,h-28,time);
            shelfTitle(x+CoverWidth/2,y+h-23,Games[id].info.name,focused?Chalk:Dim);
        }
    }
}
void collection(float time) {
    header("Library");
    capsule(332,8,56,"Back",colors().shade,Chalk);
    for(int id=0;id<GameCount;++id) {
        const auto tile=libraryTile(id);
        const auto& game=Games[id].info;
        const bool chosen=id==os.choice;
        roundPanel(tile.x,tile.y,TileWidth,TileHeight,8,chosen?game.accent:colors().shade);
        roundPanel(tile.x+2,tile.y+2,TileWidth-4,TileHeight-4,7,Night);
        preview(id,tile.x+4,tile.y+4,TileWidth-8,54,time);
        tileTitle(tile.x+TileWidth/2,tile.y+64,TileWidth-10,game.name,chosen?Chalk:Dim);
    }
}
void drawFace(int index,int x,int y,bool active,int r=8) {
    dot(x,y,r,active?Aqua:colors().shade);
    centered(x,y-5,buttonName[faceOrder[index]],active?Night:Chalk);
}
void controlPanel() {
    header("Controls");
    capsule(332,8,56,"B  Back",colors().shade,Chalk);
    right(320,13,os.controller?"Controller linked":"Touch only",Dim);
    const char* stickTitles[]={"Left stick","Right stick"};
    const float values[]={os.latest.lx,os.latest.ly,os.latest.rx,os.latest.ry};
    for(int side=0;side<2;++side) {
        const int x=12+side*195, cx=x+90;
        roundPanel(x,36,181,100,9,Night);
        text(x+12,46,stickTitles[side],Chalk);
        if(os.latest.rawController) capsule(x+107,40,68,"Calibrate",Raised,Aqua);
        ring(cx,86,25,colors().glow);
        line(cx-20,86,cx+20,86,colors().shade);
        line(cx,66,cx,106,colors().shade);
        const int px=cx+pixel(values[side*2]*20),py=86+pixel(values[side*2+1]*20);
        line(cx,86,px,py,Aqua);
        dot(px,py,5,os.controller?Aqua:Dim);
        for(int axis=0;axis<2;++axis) {
            const bool selected=os.settingsRow==side*2+axis;
            capsule(x+11+axis*81,113,77,axis==0?"Flip X":"Flip Y",
                    selected?Aqua:colors().shade,selected?Night:Chalk);
        }
    }
    for(int n=0;n<4;++n)
        drawFace(n,faceX[n],faceY[n],held(os.latest,uint8_t(1<<faceOrder[n])));
    capsule(13,198,112,"X  Center sticks",os.settingsRow==4?Aqua:colors().shade,os.settingsRow==4?Night:Chalk);
    if(os.latest.rawController) capsule(136,198,103,"Map buttons",colors().shade,Chalk);
    char theme[28]; snprintf(theme,sizeof(theme),"Y  Theme  %s",colors().name);
    capsule(245,198,143,theme,os.settingsRow==5?Aqua:colors().shade,os.settingsRow==5?Night:Chalk);
    if(int32_t(os.calibrationNotice-os.readAt)>0) centered(200,225,"Saved",Aqua);
    else key(130,224,"X+Y","Hold in game to pause");
}
void calibrationView() {
    const auto& setup=os.setup;
    header(setup.buttons?"Map buttons":setup.side==0?"Calibrate left":"Calibrate right");
    capsule(323,9,65,"Cancel",colors().shade,Chalk);
    if(!os.latest.rawController) {
        centered(200,110,"Connect the controller to continue",Dim);
        return;
    }
    roundPanel(21,45,358,133,12,Night);
    if(setup.buttons) {
        for(int n=0;n<4;++n)
            drawFace(n,faceX[n],faceY[n]-63,n==setup.step,11);
        char prompt[20]; snprintf(prompt,sizeof(prompt),"Press %s",buttonName[faceOrder[setup.step]]);
        centered(200,140,prompt,Chalk,true);
    } else {
        constexpr int px[]={200,168,232,200,200}, py[]={101,101,101,69,133};
        ring(200,101,32,Dim);
        line(168,101,232,101,colors().shade);
        line(200,69,200,133,colors().shade);
        stroke(200,101,px[setup.step],py[setup.step],2,Aqua);
        dot(px[setup.step],py[setup.step],7,Aqua);
        centered(200,146,poseName[setup.step],Chalk,true);
        capsule(271,195,108,"Capture",Aqua,Night);
        centered(124,198,setup.step==0?"Let the stick settle at center.":"Keep it held as you tap Capture.",Dim);
    }
    if(*setup.notice) centered(200,221,setup.notice,Sun);
}
void records() {
    header("Records");
    capsule(332,8,56,"Back",colors().shade,Chalk);
    for(int id=0;id<GameCount;++id) {
        const auto& game=Games[id];
        const int y=43+id*37;
        roundPanel(11,y,378,32,7,Night);
        cover(id,16,y+4,40,24,0);
        text(64,y+10,game.info.name,Chalk);
        char progress[70];
        snprintf(progress,sizeof(progress),"%s  %lu",game.recordLabel(),static_cast<unsigned long>(game.record()));
        right(378,y+10,progress,game.info.accent);
    }
}
void pauseView() {
    roundPanel(96,39,208,166,12,mix(Games[os.running].info.accent,Night,.46f));
    roundPanel(98,41,204,162,10,Night);
    centered(200,53,"Paused",Chalk,true);
    centered(200,78,Games[os.running].info.name,Dim);
    const char* lines[]={"Resume","How to play","Restart title","Home"};
    for(int n=0;n<PauseItems;++n) {
        const bool selected=n==os.pauseChoice;
        capsule(128,PauseTop+PausePitch*n,144,lines[n],selected?Games[os.running].info.accent:Raised,selected?Night:Chalk);
    }
}
void gameView(float time,bool touch) {
    Games[os.running].draw(time,touch);
    if(touch) pauseIcon(371,6);
}
} // namespace

void start(uint32_t now) {
    os=Shell{};
    os.startAt=now;
    os.readAt=now;
    os.theme=int(min(2u,deckRead("theme")));
    os.choice=int(min(unsigned(GameCount-1),deckRead("gameSelect")));
    os.focus[os.choice]=1;
}
// Only the current screen receives the action, so tapping a menu item
// does not also make the player jump.
void advance(Input i,float dt,uint32_t now) {
    os.readAt=now;
    const bool connected=i.nano&&!os.controller;
    os.dirty|=os.controller!=i.nano;
    os.controller=i.nano;
    const bool wasTouch=os.touchMode;
    if(!i.nano || i.tx>=0) os.touchMode=true;
    else if(connected||i.pressed||fabsf(i.lx)+fabsf(i.ly)>.55f) os.touchMode=false;
    if(os.screen==Screen::Controls) {
        const auto& old=os.latest;
        os.dirty|=pixel(old.lx*20)!=pixel(i.lx*20) || pixel(old.ly*20)!=pixel(i.ly*20) ||
                  pixel(old.rx*20)!=pixel(i.rx*20) || pixel(old.ry*20)!=pixel(i.ry*20) ||
                  old.buttons!=i.buttons || i.tap;
        if(os.calibrationNotice && int32_t(now-os.calibrationNotice)>=0) {
            os.calibrationNotice=0;
            os.dirty=true;
        }
    }
    os.latest=i;
    for(int n=0;n<GameCount;++n) {
        const float prev=os.focus[n];
        os.focus[n]=approach(prev,n==os.choice?1.f:0.f,dt*8.f);
        if(os.screen==Screen::Home && !os.reducedMotion)
            os.dirty|=pixel(6*prev)!=pixel(6*os.focus[n]) || pixel(3*prev)!=pixel(3*os.focus[n]);
    }
    os.dirty|=wasTouch!=os.touchMode;
    switch(os.screen) {
        case Screen::Home: updateHome(i,now); break;
        case Screen::Collection: updateCollection(i,now); break;
        case Screen::Playing: updateGame(i,dt,now); break;
        case Screen::Pause: updatePause(i,now); break;
        case Screen::Controls: updateControls(i,now); break;
        case Screen::Calibration: updateCalibration(i,now); break;
        case Screen::Records: updateRecords(i); break;
        case Screen::Tutorial: {
            const bool wasReplaying=tutorial::replaying();
            if(tutorial::update(i,dt,os.reducedMotion)) finishTutorial();
            os.dirty|=i.tap || i.pressed || wasReplaying!=tutorial::replaying();
            break;
        }
    }
}
void setReducedMotion(bool reduced) { os.reducedMotion=reduced; os.dirty=true; }
// Draw the active screen and clear the redraw request.
void draw(uint32_t now) {
    const float t=os.reducedMotion?0.f:float(now-os.startAt)*.001f;
    os.dirty=false;
    switch(os.screen) {
        case Screen::Playing: gameView(os.gameClock[os.running],os.touchMode); break;
        case Screen::Pause: gameView(os.gameClock[os.running],os.touchMode); pauseView(); break;
        case Screen::Home: background(); home(t); break;
        case Screen::Collection: background(); collection(t); break;
        case Screen::Controls: background(); controlPanel(); break;
        case Screen::Calibration: background(); calibrationView(); break;
        case Screen::Records: background(); records(); break;
        case Screen::Tutorial: tutorial::draw(os.touchMode,os.reducedMotion); break;
    }
}
void setKeyboardInput(bool keyboard) {
    if(os.keyboard==keyboard) return;
    os.keyboard=keyboard;
    tutorial::setKeyboard(keyboard);
    os.dirty=true;
}
bool needsRedraw() {
    return os.dirty || os.screen==Screen::Playing ||
           (os.screen==Screen::Tutorial && (!os.reducedMotion || tutorial::replaying()));
}
int view() { return int(os.screen); }
int activeTitle() { return os.running; }
int selectedTitle() { return os.choice; }
void openTitle(int id) {
    if(id<0||id>=GameCount) return;
    choose(id);
    const bool fresh=!os.started[id];
    enterGame(id,false);
    // The web library goes straight into the level. Returning to an open
    // title keeps its state, and Restart still goes to the level picker.
    if(fresh) {
        static constexpr void (*begin[GameCount])()={
            game1::playNow,game2::playNow,game3::playNow,game4::playNow,game5::playNow
        };
        begin[id]();
    }
}
void openTutorial() {
    if(os.screen==Screen::Tutorial) return;
    if(os.screen==Screen::Home || os.screen==Screen::Collection) enterGame(os.choice,false);
    if(os.screen!=Screen::Playing && os.screen!=Screen::Pause) return;
    os.afterTutorial=os.screen;
    tutorial::start(os.running,os.keyboard,os.afterTutorial==Screen::Pause);
    screen(Screen::Tutorial);
}
void returnHome() {
    os.running=-1;
    screen(Screen::Home);
}
void pause() {
    if(os.screen==Screen::Tutorial) { finishTutorial(); return; }
    if(os.screen==Screen::Pause) { screen(Screen::Playing); return; }
    if(os.screen!=Screen::Playing) return;
    os.pauseChoice=0;
    screen(Screen::Pause);
}
}
