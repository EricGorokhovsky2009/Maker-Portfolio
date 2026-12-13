#include "studio.h"

namespace game2 {
using namespace deck;

extern const GameInfo Info = {
    "Skyloom", "Traversal adventure",
    "Restore the weatherworks through six suspended stations.", rgb(0xffc181)
};
void art(int x,int y,int w,int h,float time,bool wide);

namespace {
constexpr int StationCount=6, SignalCount=2, MaxPlatforms=16, MaxAnchors=6;
constexpr uint16_t Ink=rgb(0x0b1520), Lime=rgb(0xc9fab0), Beam=rgb(0xff7683);
constexpr float BodyRadius=5.5f, BodyHeight=16.f, TetherReach=123.f, Step=.012f;
constexpr const char* UnlockKey="g2station", *CacheKey="g2cache", *ClearKey="g2cleared";

struct Platform {
    float x,y,w;
    float horizontal=0,vertical=0,phase=0;
};
struct Vent { float x,y,w,h,forceX,forceY; };
struct Barrier { float x,y,w,h,offset; };
struct Palette { uint16_t sky, horizon, shadow, distant, near, trim; };
struct Station {
    const char* name;
    float end, spawnX, spawnY, exitX, exitY;
    Palette tone;
    Platform platforms[MaxPlatforms];
    Vec anchors[MaxAnchors];
    Vent vents[4];
    Barrier barriers[4];
    Vec signals[SignalCount], cache;
};
constexpr Palette palette(uint32_t sky,uint32_t horizon,uint32_t shadow,uint32_t distant,uint32_t near,uint32_t trim) {
    return {rgb(sky),rgb(horizon),rgb(shadow),rgb(distant),rgb(near),rgb(trim)};
}
constexpr Station Stations[] = {
    {
        "Slipway",966,29,183,925,181,
        palette(0x162831,0x558476,0x1b3140,0x426373,0x254354,0x79d5b3),
        {{0,184,127},{151,174,100},{273,174,119},{416,154,111},{557,175,99},
         {690,152,110},{829,181,137},{464,103,47}},
        {{190,85},{417,79},{493,65},{742,65},{864,96}},
        {{424,117,43,41,0,-125}}, {},
        {{329,159},{759,137}}, {487,86}
    },
    {
        "Glacial Lift",1037,29,182,996,166,
        palette(0x20253c,0x6c8aab,0x202d49,0x57688a,0x37486c,0x9fe1ef),
        {{0,183,121},{143,166,80},{247,138,86},{361,155,88,13,0,1.2f},
         {470,164,115},{619,136,83},{728,118,69},{822,149,83},{934,166,103},
         {670,76,43}},
        {{187,77},{316,62},{493,71},{622,52},{778,48},{888,73}},
        {{585,82,48,113,5,-240},{694,69,42,99,10,-139}}, {},
        {{280,123},{860,134}}, {691,60}
    },
    {
        "Roseglass",1090,29,182,1049,177,
        palette(0x342637,0xa96878,0x382841,0x88566b,0x633d58,0xffb893),
        {{0,183,132},{154,172,118},{285,165,109},{418,146,92},{535,175,100},
         {655,162,126},{811,132,112},{955,177,135},{434,94,60}},
        {{205,83},{356,76},{477,58},{605,85},{824,59},{945,79}},
        {{770,84,63,111,32,-174}}, {{329,70,12,112,.15f},{708,94,12,86,1.8f}},
        {{371,150},{873,117}}, {467,78}
    },
    {
        "Blue Maelstrom",1162,29,180,1122,172,
        palette(0x192943,0x55799e,0x1c2c47,0x49647f,0x294b66,0x96edf5),
        {{0,181,119},{145,164,86},{255,136,85},{374,113,70,9,0,2.f},{476,143,110},
         {613,174,102},{753,153,91},{873,127,86},{990,157,82},{1092,172,70},
         {700,90,51}},
        {{196,76},{354,57},{466,56},{655,67},{826,56},{974,65}},
        {{222,57,48,120,45,-170},{694,55,62,128,11,-265},{844,70,51,115,-28,-157}},
        {{535,68,13,96,1.52f}},
        {{421,97},{923,112}}, {730,74}
    },
    {
        "Night Orchard",1192,29,178,1152,171,
        palette(0x26223d,0x766092,0x2d2643,0x624b77,0x45385f,0xd9baf2),
        {{0,179,114},{144,159,97},{269,171,96},{398,140,83,0,10,.9f},
         {505,148,101},{638,120,70},{735,142,106},{863,171,90},{980,143,85},
         {1090,171,102},{299,92,49},{649,73,40}},
        {{164,79},{295,58},{440,60},{620,51},{766,59},{991,69}},
        {{270,60,37,133,-15,-202},{601,50,49,117,25,-206}},
        {{547,71,12,103,.66f},{900,85,13,108,2.12f}},
        {{445,125},{1018,128}}, {669,57}
    },
    {
        "Weather Loom",1278,31,182,1234,170,
        palette(0x292833,0xb87964,0x322b39,0x885b62,0x574353,0xffcc8e),
        {{0,183,114},{146,160,98},{274,140,93},{394,114,77},
         {505,145,92,12,0,2.1f},{620,162,84},{729,142,87},{846,115,72},
         {946,143,87},{1061,125,89},{1182,170,96},{834,67,47}},
        {{169,68},{332,50},{502,58},{709,66},{872,47},{1071,53}},
        {{235,71,52,110,23,-191},{695,56,52,131,9,-189},{813,45,42,119,13,-213}},
        {{321,54,11,104,.5f},{675,86,12,92,2.1f},{1090,51,13,100,1.3f}},
        {{440,99},{1104,110}}, {858,52}
    }
};
static_assert(sizeof(Stations)/sizeof(Stations[0])==StationCount,"Station layout count");

enum class Phase { Chart, Playing, Arrival };
struct Particle {
    Vec position,velocity;
    float age=0,life=0;
    uint16_t tone=0;
};
struct Run {
    Phase phase=Phase::Chart;
    int choice=0,station=0,unlocked=0,facing=1,ride=-1,anchor=-1;
    int touchIntent=0, deaths=0;
    unsigned hoops=0;
    int chain=0;
    float sail=0;
    unsigned caches=0,clears=0,signals=0;
    bool grounded=false,burstReady=true;
    float camera=0,time=0,transition=0,clock=0,coyote=0,buffer=0,burst=0,recharge=0;
    float shield=0,ropeLength=0,callout=0,catchWindow=0;
    const char* note="";
    Vec position,velocity,checkpoint,burstVector,aim;
    Repeat nav;
    Particle particles[36];
    Rng random;
} run;

const Station& current() { return Stations[run.station]; }

int countBits(unsigned bits) {
    int count=0;
    while(bits) { bits &= bits-1; ++count; }
    return count;
}

void say(const char* note,float time=1.1f) {
    run.note=note;
    run.callout=time;
}

const char* timeKey(int station,char (&key)[14]) {
    snprintf(key,sizeof(key),"g2time%d",station);
    return key;
}
uint32_t best(int station) {
    char key[14];
    const auto time=deckRead(timeKey(station,key));
    return time>=200 && time<=3600000 ? time : 0;
}
void formatTime(uint32_t ms,char (&label)[20]) {
    snprintf(label,sizeof(label),"%u:%02u.%02u",unsigned(ms/60000),unsigned((ms/1000)%60),unsigned((ms/10)%100));
}

// Sample at a fixed rate, independent of display refresh. A new best
// replaces only this station's ghost, never the original time record.
constexpr int SamplesPerSecond=12, MaxSamples=SamplesPerSecond*300;
struct Footprint { int16_t x,y; };
struct Route {
    uint32_t millis=0;
    int count=0;
    Footprint samples[MaxSamples];
} pace,recording;
const char* paceKey() {
    static char key[16];
    snprintf(key,sizeof(key),"g2ghost%d",run.station);
    return key;
}
void recordPosition() {
    if(recording.count>=MaxSamples||run.time*SamplesPerSecond<recording.count) return;
    recording.samples[recording.count++]={int16_t(pixel(run.position.x)),int16_t(pixel(run.position.y))};
}

Vec platformAt(const Platform& platform,float time) {
    const float wave=sinf(time*1.32f+platform.phase);
    return {platform.x+wave*platform.horizontal,platform.y+wave*platform.vertical};
}

Vec centerOfPlayer() { return run.position+Vec{0,-BodyHeight*.47f}; }

bool near(Vec first,Vec second,float reach) {
    return length2(first-second)<square(reach);
}

void emit(Vec at,int count,uint16_t tone,float spread,float duration=.38f) {
    for(auto& particle:run.particles) {
        if(count<=0) break;
        if(particle.age<particle.life) continue;
        const float angle=run.random.range(0,Pi*2);
        particle={at,polar(angle)*run.random.range(spread*.24f,spread),0,duration,tone};
        --count;
    }
}

// Set the starting platform and reset the rope, momentum and checkpoint
// when I enter a station.
void selectStation(int index) {
    run.phase=Phase::Playing;
    run.station=index;
    const auto& station=current();
    run.position=run.checkpoint={station.spawnX,station.spawnY-1};
    run.velocity={};
    run.camera=0;
    run.signals=run.hoops=run.chain=0; run.sail=0;
    run.touchIntent=0;
    run.facing=1;
    run.aim=unit({.43f,-1});
    run.ride=0;
    run.anchor=-1;
    run.grounded=true;
    run.burstReady=true;
    run.clock=run.time=run.transition=run.buffer=run.burst=run.recharge=run.callout=0;
    run.coyote=.1f;
    run.shield=.4f;
    run.deaths=0;
    run.catchWindow=0;
    recording.count=0;
    recordPosition();
    if(!deckReadBytes(paceKey(),&pace,sizeof(pace))||pace.millis!=best(index)||
        pace.count<2||pace.count>MaxSamples) pace.count=0;
    for(auto& particle:run.particles) particle={};
}

void recover() {
    emit(centerOfPlayer(),15,Beam,64);
    run.position=run.checkpoint;
    run.velocity={};
    run.anchor=run.ride=-1;
    run.grounded=false;
    run.burst=run.buffer=run.coyote=run.recharge=0;
    run.burstReady=true;
    run.shield=.90f;
    run.touchIntent=0;
    run.sail=0; run.chain=0; run.catchWindow=0; ++run.deaths;
    run.camera=limit(run.position.x-127,0.f,current().end-Width);
}

void finishStation() {
    char key[14];
    const uint32_t millis=uint32_t(limit(run.time*1000.f,200.f,3600000.f));
    const auto previous=best(run.station);
    if(previous==0||millis<previous) {
        deckWrite(timeKey(run.station,key),millis);
        if(recording.count<MaxSamples) {
            recording.millis=millis;
            deckWriteBytes(paceKey(),&recording,sizeof(recording));
        }
    }
    const unsigned newlyCleared=run.clears|(1u<<run.station);
    if(run.clears!=newlyCleared) {
        run.clears=newlyCleared;
        deckWrite(ClearKey,run.clears);
    }
    if(run.station+1>run.unlocked&&run.station+1<StationCount) {
        run.unlocked=run.station+1;
        deckWrite(UnlockKey,run.unlocked);
    }
    run.phase=Phase::Arrival;
    run.transition=0;
    emit(centerOfPlayer(),18,Gold,78);
}

bool barrierOn(const Barrier& barrier) {
    const float phase=fmodf(run.clock+barrier.offset,3.2f);
    return phase<1.43f;
}

int closestAnchor(Vec aim) {
    const auto from=centerOfPlayer();
    int result=-1;
    float low=1e6f;
    for(int n=0;n<MaxAnchors;++n) {
        const auto target=current().anchors[n];
        if(target.x<=0) continue;
        const Vec delta=target-from;
        const float distance=length(delta);
        if(distance>TetherReach || distance<11 || delta.y>36) continue;
        const Vec direction=delta*(1/distance);
        const float projection=direction.x*aim.x+direction.y*aim.y;
        const float score=distance-39*projection;
        if(score<low) { result=n; low=score; }
    }
    return result;
}

bool latch(int index) {
    if(index<0) { say("Anchor out of reach",.65f); return false; }
    const auto endpoint=current().anchors[index];
    const auto body=centerOfPlayer();
    const float distance=length(endpoint-body);
    if(distance>TetherReach||distance<11) return false;
    run.anchor=index;
    cue("hook");
    run.ropeLength=max(19.f,distance*.88f);
    emit(endpoint,6,Aqua,29);
    return true;
}

void tapTether(const Input& input) {
    if(!input.tap||input.ty<32||input.ty>194) return;
    const Vec target={float(input.tx)+run.camera,float(input.ty)};
    for(int n=0;n<MaxAnchors;++n) {
        if(current().anchors[n].x>0 && near(current().anchors[n],target,16.f)) {
            if(run.anchor==n) run.anchor=-1;
            else if(!latch(n)) say("Anchor out of reach",.65f);
            return;
        }
    }
}

// A slack rope does nothing. When I get too far from the anchor, move me
// back along the rope until I am exactly one rope length away.
void applyTether() {
    if(run.anchor<0) return;
    const auto endpoint=current().anchors[run.anchor];
    const Vec delta=centerOfPlayer()-endpoint;
    const float lengthNow=length(delta);
    if(lengthNow<=run.ropeLength||lengthNow<.001f) return;
    const Vec outward=delta*(1.f/lengthNow);
    const float pull=lengthNow-run.ropeLength;
    run.position+=outward*(-pull);
    // The dot product gives the speed along the rope. I only cancel the
    // outward part, so I keep swinging and can still move back toward the anchor.
    const float radial=outward.x*run.velocity.x+outward.y*run.velocity.y;
    if(radial>0) run.velocity+=outward*(-radial);
}

void launchBurst(Vec direction) {
    if(!run.burstReady) return;
    run.anchor=-1;
    run.ride=-1;
    run.grounded=false;
    run.coyote=0;
    run.burstReady=false;
    run.burst=.205f;
    cue("gust");
    run.burstVector=unit(direction)*267.f;
    run.velocity=run.burstVector;
    emit(centerOfPlayer(),11,Sun,83,.34f);
}

void chargeSignal(const Input& input) {
    const auto& station=current();
    if(!press(input,Y)&&!input.tap) return;
    for(int n=0;n<SignalCount;++n) {
        if(run.signals&(1u<<n)) continue;
        const auto relay=station.signals[n];
        if(!near(centerOfPlayer(),relay,26)) continue;
        if(!press(input,Y) && !near(relay,{float(input.tx)+run.camera,float(input.ty)},25)) continue;
        run.signals|=1u<<n;
        cue("relay");
        run.checkpoint={relay.x,relay.y+13};
        // Relay platforms may be moving. Respawn above the relay and fall onto its deck.
        run.checkpoint.y-=18;
        run.burstReady=true;
        emit(relay,12,Lime,63,.61f);
        say(run.signals==3?"Exit open":"Relay linked");
        return;
    }
}

// Put a wind gate in the swing arc below each anchor. Each ring
// refills the burst once per station. Staying airborne builds up speed.
Vec gate(Vec anchor) { return anchor+Vec{21.f,49.f}; }
void collectibles() {
    const auto& station=current();
    if(run.grounded) run.chain=0;
    for(int n=0;n<MaxAnchors;++n) {
        const auto anchor=station.anchors[n];
        if(anchor.x<=0||(run.hoops&(1u<<n))||run.grounded) continue;
        const auto hoop=gate(anchor);
        if(!near(centerOfPlayer(),hoop,12)) continue;
        run.hoops|=1u<<n;
        ++run.chain;
        cue("ring",run.chain);
        run.sail=.78f;
        run.burstReady=true;
        run.velocity.x+=run.facing*min(54,24+10*run.chain);
        run.velocity.y=min(run.velocity.y,-43.f);
        emit(hoop,18,Gold,62,.61f);
        say(run.chain>1?"Chain! Burst restored":"Tailwind! Burst ready",.87f);
    }
    const unsigned bit=1u<<run.station;
    if(!(run.caches&bit) && near(centerOfPlayer(),station.cache,13)) {
        run.caches|=bit;
        deckWrite(CacheKey,run.caches);
        run.burstReady=true;
        emit(station.cache,16,Gold,73,.56f);
        say("Weatherglass recovered");
    }
    if(run.signals==3 && near(centerOfPlayer(),{station.exitX,station.exitY-15},22))
        finishStation();
}

// Update the pilot in short time steps so that a slow draw does not
// turn into one large jump through a platform.
void stepPlayer(float steer,float reel,float dt) {
    const auto& station=current();
    const float oldClock=run.clock;
    run.clock+=dt;
    if(run.ride>=0) {
        const auto& deck=station.platforms[run.ride];
        run.position+=platformAt(deck,run.clock)-platformAt(deck,oldClock);
    }
    const Vec previous=run.position;
    const float oldBurst=run.burst;
    run.burst=max(0.f,run.burst-dt);
    if(oldBurst>0) {
        run.velocity=run.burstVector;
        if(run.random.pick(4)==0) emit(centerOfPlayer(),1,Sun,28,.22f);
    } else {
        float airX=0,airY=0;
        for(const auto& vent:station.vents) {
            const auto body=centerOfPlayer();
            if(vent.w>0&&body.x>=vent.x&&body.x<=vent.x+vent.w&&body.y>=vent.y&&body.y<=vent.y+vent.h) {
                airX+=vent.forceX;
                airY+=vent.forceY;
            }
        }
        const float cap=run.grounded?121.f:run.sail>0?193.f:146.f;
        if(fabsf(steer)>.05f) {
            if(run.anchor>=0) run.velocity.x+=steer*248.f*dt;
            else run.velocity.x=approach(run.velocity.x,steer*cap,(run.grounded?785.f:340.f)*dt);
        } else if(run.grounded) run.velocity.x=approach(run.velocity.x,0.f,660.f*dt);
        else run.velocity.x*=max(.0f,1-.45f*dt);
        run.velocity.x=limit(run.velocity.x+airX*dt,-212.f,212.f);
        const float gravity=airY<0?180.f:run.sail>0?231.f:390.f;
        run.velocity.y=limit(run.velocity.y+(gravity+airY)*dt,-206.f,221.f);
    }

    run.position+=run.velocity*dt;
    if(run.anchor>=0) {
        run.ropeLength=limit(run.ropeLength+reel*59.f*dt,19.f,TetherReach);
        applyTether();
    }
    run.position.x=limit(run.position.x,BodyRadius,station.end-BodyRadius);
    if(run.position.y<17) { run.position.y=17; run.velocity.y=max(0.f,run.velocity.y); }
    int landing=-1;
    float deckY=1000;
    if(run.velocity.y>=-1 && run.position.y>=previous.y) {
        for(int n=0;n<MaxPlatforms;++n) {
            const auto& deck=station.platforms[n];
            if(deck.w<=0) break;
            const auto pos=platformAt(deck,run.clock);
            if(run.position.x+BodyRadius<=pos.x || run.position.x-BodyRadius>=pos.x+deck.w) continue;
            if(previous.y>platformAt(deck,oldClock).y+2 || run.position.y<pos.y || pos.y>=deckY) continue;
            deckY=pos.y;
            landing=n;
        }
    }
    const bool landed=landing>=0;
    if(landed) {
        if(!run.grounded&&run.velocity.y>88) {
            emit({run.position.x,deckY},5,current().tone.trim,41,.24f);
            cue("land");
        }
        run.position.y=deckY;
        run.velocity.y=0;
        run.coyote=.105f;
        run.recharge+=dt;
        if(run.recharge>.085f) run.burstReady=true;
    } else {
        run.recharge=0;
        run.coyote=max(0.f,run.coyote-dt);
    }
    run.grounded=landed;
    run.ride=landing;
    if(run.position.y>232) { recover(); return; }
    if(oldBurst<=0 && run.shield<=0) {
        for(const auto& barrier:station.barriers) {
            if(barrier.w<=0||!barrierOn(barrier)) continue;
            if(run.position.x+BodyRadius>=barrier.x && run.position.x-BodyRadius<=barrier.x+barrier.w &&
               run.position.y>=barrier.y && run.position.y-BodyHeight<=barrier.y+barrier.h) {
                recover();
                return;
            }
        }
    }
}

void advanceFlight(const Input& i,float dt) {
    const auto& station=current();
    run.time+=dt;
    run.sail=max(0.f,run.sail-dt);
    run.callout=max(0.f,run.callout-dt);
    run.shield=max(0.f,run.shield-dt);
    if(i.nano && (fabsf(i.lx)>.14f || (i.pressed&(A|B|X|Y)))) run.touchIntent=0;
    if(tap(i,4,197,132,43)) {
        const int direction=i.tx<70?-1:1;
        run.touchIntent=run.touchIntent==direction?0:direction;
    }
    float steer=fabsf(i.lx)>.13f ? i.lx : float(run.touchIntent);
    if(fabsf(steer)>.2f) run.facing=steer>0?1:-1;
    const Vec rightStick={i.rx,i.ry};
    run.aim=length2(rightStick)>.18f?unit(rightStick):unit({.43f*run.facing,-1});
    const bool jump=press(i,A)||tap(i,253,197,72,43);
    const bool burst=press(i,B)||tap(i,328,197,72,43);
    if(jump) run.buffer=.16f;
    if(press(i,X)) {
        if(run.anchor>=0) run.anchor=-1;
        else run.catchWindow=.155f;
    }
    // Pressing tether a few frames before the anchor lights up should work.
    if(run.catchWindow>0) {
        const int index=closestAnchor(run.aim);
        run.catchWindow-=dt;
        if(index>=0) { latch(index); run.catchWindow=0; }
        else if(run.catchWindow<=0) say("Anchor out of reach",.65f);
    }
    if(i.tap) run.catchWindow=0;
    tapTether(i);
    chargeSignal(i);
    if(burst) {
        Vec direction=length2({i.rx,i.ry})>.23f?Vec{i.rx,i.ry}:Vec{steer,i.ly};
        if(length2(direction)<.17f) direction={float(run.facing),0};
        launchBurst(direction);
    }
    if(run.buffer>0 && run.burst<=0 && (run.coyote>0||run.anchor>=0)) {
        // Jumping off a taut rope keeps tangential speed. Steering into
        // the release gives a bit more reach than dropping straight down.
        if(run.anchor>=0 && run.velocity.x*steer>32) {
            run.velocity.x+=steer*25;
            emit(centerOfPlayer(),6,Chalk,35,.25f);
        }
        run.velocity.y=min(run.velocity.y,-167.f);
        cue("jump");
        run.grounded=false;
        run.ride=run.anchor=-1;
        run.coyote=run.buffer=0;
    }
    run.buffer=max(0.f,run.buffer-dt);
    float reel=i.ly;
    if(run.anchor>=0&&i.tx>=0&&i.ty<195&&
       near(station.anchors[run.anchor],{float(i.tx)+run.camera,float(i.ty)},17.f)) reel=-1;
    const int slices=max(1,int(ceilf(dt/Step)));
    for(int n=0;n<slices;++n) stepPlayer(steer,reel,dt/slices);
    recordPosition();
    collectibles();
    if(run.signals!=3 && near(centerOfPlayer(),{station.exitX,station.exitY-14},28) && run.callout<=0)
        say("Both relays needed",1.3f);
    const float lead=limit(run.velocity.x*.20f,-39.f,38.f);
    const float target=limit(run.position.x-141+lead,0.f,station.end-Width);
    run.camera+=(target-run.camera)*min(1.f,dt*8.8f);
}

float screenX(float world) { return world-run.camera; }
bool visible(float x,float left=15,float right=15) { return x>=-left&&x<=Width+right; }

void lozenge(float x,float y,float radius,uint16_t a,uint16_t b) {
    triangle({x,y-radius},{x+radius,y},{x,y+radius},a);
    triangle({x,y-radius},{x-radius,y},{x,y+radius},b);
}

void stars(int x,int y,int w,int h,uint16_t sky,uint16_t warm,float time,int seed) {
    if(w<7||h<7) return;
    for(int n=0;n<23;++n) {
        const int xx=x+(n*59+seed*73)%w, yy=y+(n*37+seed*11)%h;
        const float shine=.25f+.23f*sinf(time*1.6f+n*2.1f);
        rect(xx,yy,n%8==0?2:1,1,mix(sky,warm,shine));
    }
}

void ridgelines(int x,int y,int w,int h,const Palette& tone,float camera) {
    if(w<11||h<11) return;
    for(int layer=0;layer<2;++layer) {
        const int gap=max(24,w/5), base=y+h*(75+layer*13)/100;
        const int shift=int(camera*(layer==0?.093f:.22f));
        const auto side=layer==0?tone.distant:tone.near;
        for(int n=-2;n<w/gap+3;++n) {
            const int xx=x+n*gap-shift%gap;
            const int peak=base-h*(21+(n+9+shift/gap)*31%21)/100;
            triangle({float(xx-12),float(base+1)},{float(xx+gap*.52f),float(peak)},
                     {float(xx+gap+12),float(base+1)},side);
            triangle({float(xx+gap*.53f),float(peak)},{float(xx+gap+12),float(base+1)},
                     {float(xx+gap*.52f),float(base+1)},mix(side,tone.shadow,.25f));
        }
        rect(x,base,w,y+h-base,side);
    }
}

void sky(float time) {
    landscape(2,time,run.camera,run.station);
}

void deckPlatform(const Platform& deck,const Palette& tone,float clock) {
    const Vec pos=platformAt(deck,clock);
    const int x=pixel(screenX(pos.x)), y=pixel(pos.y), w=pixel(deck.w);
    if(x+w<0||x>400) return;
    const auto steel=mix(tone.near,Ink,.53f);
    const bool moving=deck.horizontal!=0||deck.vertical!=0;
    const auto edge=moving?Sun:tone.trim;
    rect(x,y,w,5,mix(steel,edge,.44f));
    rect(x,y+6,w,8,steel);
    rect(x+1,y,w-2,1,edge);
    rect(x+3,y+3,w-6,1,mix(edge,steel,.61f));
    for(int n=8;n<w-5;n+=19) {
        dot(x+n,y+6,1,mix(tone.trim,steel,.46f));
        line(x+n-2,y+10,x+n+3,y+13,mix(steel,tone.near,.55f));
    }
    for(int side:{0,1}) {
        const int support=x+(side?w-16:11);
        quad({float(support-5),float(y+13)},{float(support+9),float(y+13)},
             {float(support+2),float(y+24)},{float(support-2),float(y+24)},steel);
    }
    for(int j=5;j+12<w;j+=16) {
        const int drop=12+(j*37)%24;
        line(x+j,y+11,x+j+8,y+drop,steel);
        line(x+j+8,y+drop,x+j+16,y+11,steel);
        if(j%3==0) line(x+j+8,y+drop,x+j+8,y+drop+9,steel);
        rect(x+j,y+6,5,2,j%3?rgb(0xdb774a):Chalk);
    }
    if(moving) {
        const int center=x+w/2;
        rect(center-7,y+8,15,1,Sun);
        dot(center,y+8,2,Chalk);
    }
}

void ventGraphic(const Vent& vent,float time,uint16_t base) {
    const auto x=screenX(vent.x);
    if(x+vent.w<0||x>400) return;
    for(int n=0;n<8;++n) {
        const float phase=fmodf(time*(.66f+(n%3)*.13f)+n*.149f,1.f);
        const float y=vent.y+vent.h*(1-phase);
        const float center=x+5+fmodf(n*13.f,max(7.f,vent.w-12));
        const float wave=3*sinf(time*3+n);
        const auto c=mix(base,Aqua,.22f+.28f*(1-fabsf(phase-.5f)*2));
        line(pixel(center+wave),pixel(y),pixel(center+wave+(vent.forceX*.065f)),pixel(y-7),c);
    }
    const int grateY=pixel(vent.y+vent.h-2), grateX=pixel(x+vent.w*.15f);
    for(int n=0;n<5;++n) rect(grateX+n*5,grateY,3,2,mix(base,Aqua,.34f));
}

void barrierGraphic(const Barrier& barrier,float time,const Palette& tone) {
    const int x=pixel(screenX(barrier.x)),y=pixel(barrier.y),bottom=pixel(barrier.y+barrier.h);
    if(!visible(x)) return;
    const bool live=barrierOn(barrier);
    const auto c=mix(tone.shadow,live?Beam:Sun,live?.68f:.29f);
    const int width=pixel(barrier.w);
    roundPanel(x-5,y-5,width+10,10,3,tone.shadow);
    roundPanel(x-5,bottom-5,width+10,10,3,tone.shadow);
    dot(x+width/2,y,3,c); dot(x+width/2,bottom,3,c);
    if(live) {
        line(x+2,y+5,x+2,bottom-5,mix(Beam,tone.shadow,.26f));
        line(x+width-2,y+5,x+width-2,bottom-5,mix(Beam,Chalk,.28f));
        for(int yy=y+7;yy<bottom-4;yy+=9) {
            const int wobble=int(sinf(time*12+yy*.3f)*3);
            line(x+4,yy,x+width-4,yy+wobble,c);
        }
    } else {
        for(int yy=y+9;yy<bottom-4;yy+=11) rect(x+width/2,yy,1,3,c);
    }
}

void relayGraphic(Vec at,int index,float time,bool touch) {
    const int x=pixel(screenX(at.x)),y=pixel(at.y);
    if(!visible(x)) return;
    const bool linked=(run.signals&(1u<<index))!=0;
    const auto tone=linked?Lime:Aqua;
    roundPanel(x-10,y+8,20,7,3,Ink);
    line(x-6,y+9,x-6,y-3,mix(tone,Panel,.56f));
    line(x+6,y+9,x+6,y-3,mix(tone,Panel,.56f));
    const float lift=sinf(time*3+index)*2;
    lozenge(float(x),y-3+lift,linked?5.f:7.f,tone,mix(tone,Panel,.42f));
    ring(x,y-3,11,linked?mix(tone,Panel,.27f):mix(tone,Panel,.56f),time*(linked?.53f:1.55f),Pi*1.43f);
    if(!linked&&near(centerOfPlayer(),at,26)) {
        if(!run.grounded) return;
        const int hintX=max(25,min(375,x));
        const char* label=touch?"Link":"Y  Link";
        roundPanel(hintX-22,y-34,44,15,6,Ink);
        centered(hintX,y-32,label,Chalk);
    }
}

void pilot(float xf,float yf,float scale,int facing,float stride,float flutter,bool burst) {
    auto point=[&](float xx,float yy)->Vec {
        return {xf+xx*scale*facing,yf+yy*scale};
    };
    auto drawLine=[&](float ax,float ay,float bx,float by,uint16_t c){
        const auto a=point(ax,ay),b=point(bx,by);
        stroke(a.x,a.y,b.x,b.y,1.15f*scale,c);
    };
    const auto base=mix(Ink,Gold,.27f);
    const auto jacket=burst?Sun:rgb(0xed926c);
    const auto pale=rgb(0xffdec1);
    const auto head=point(.5f,-14.5f);
    const auto satchel=point(-3.8f,-8);
    triangle(point(-1,-10),point(-7-flutter*.26f,-11.5f+flutter),point(-6,-7.2f),rgb(0xf2798b));
    triangle(point(-3,-12),point(3.6f,-12),point(4.9f,-4.4f),jacket);
    triangle(point(-4.7f,-5),point(-3,-12),point(4.5f,-5),mix(jacket,pale,.23f));
    dot(pixel(satchel.x),pixel(satchel.y),max(1,pixel(scale*1.8f)),base);
    fillEllipse(head.x,head.y,4.1f*scale,4.1f*scale,Ink);
    fillEllipse(head.x,head.y-scale*.7f,3.4f*scale,3.4f*scale,pale);
    drawLine(.7f,-14.9f,4.1f,-14.9f,rgb(0x245464));
    drawLine(-1,-5,-1+stride,-.8f,Ink);
    drawLine(2.2f,-5,2.7f-stride,-.8f,Ink);
    drawLine(-1+stride,-.8f,1.5f+stride,-.8f,pale);
    drawLine(2.7f-stride,-.8f,4.4f-stride,-.8f,pale);
}

void anchorGraphic(int index,Vec at,float time,int aimed) {
    const int x=pixel(screenX(at.x)),y=pixel(at.y);
    if(!visible(x)) return;
    line(x,y-18,x,y-7,mix(current().tone.near,Chalk,.27f));
    const bool active=run.anchor==index;
    const bool close=near(at,centerOfPlayer(),TetherReach);
    const auto c=active?Chalk:close?Aqua:mix(Panel,current().tone.trim,.70f);
    dot(x,y,8,mix(Ink,current().tone.trim,.23f));
    ring(x,y,7,c);
    lozenge(float(x),float(y),3.f,c,active?Aqua:Panel);
    if(index==aimed) ring(x,y,10,Sun,time*1.3f+index,Pi*1.57f);
    else if(close) ring(x,y,10,mix(c,current().tone.shadow,.43f),time*1.8f+index,Pi*.86f);
}

void exitGraphic(float time) {
    const auto& station=current();
    const float x=screenX(station.exitX),y=station.exitY;
    if(!visible(x,46,46)) return;
    const bool open=run.signals==3;
    const auto trim=open?Gold:mix(station.tone.trim,Ink,.52f);
    roundPanel(pixel(x)-19,pixel(y)-45,38,45,10,Ink);
    roundPanel(pixel(x)-16,pixel(y)-42,32,39,9,mix(Ink,trim,.23f));
    ring(pixel(x),pixel(y)-28,14,trim,time*(open?1.7f:.3f),Pi*1.86f);
    for(int n=0;n<8;++n) {
        const auto flicker=(1+sinf(time*5+n))*.5f;
        const int yy=pixel(y)-9-n*3;
        const int xx=pixel(x)-10+int(n%3*6);
        if(open) rect(xx,yy,14-n%4*2,1,mix(trim,Chalk,flicker*.47f));
    }
    for(int n=0;n<SignalCount;++n) dot(pixel(x)-5+n*10,pixel(y)-37,2,(run.signals&(1u<<n))?Lime:Dim);
}

void touchAction(int x,int width,const char* label,bool active,uint16_t accent) {
    roundPanel(x,201,width,34,9,active?mix(Ink,accent,.49f):Ink);
    centered(x+width/2,213,label,active?Chalk:accent);
}

// Draw the flight controls on the touchscreen when touch mode is active.
void flightHud(bool touch) {
    const auto& station=current();
    const int labelWidth=textWidth(station.name)+18;
    roundPanel(10,8,labelWidth,24,8,Ink);
    text(19,15,station.name,Chalk);
    roundPanel(305,8,54,24,8,Ink);
    for(int n=0;n<SignalCount;++n) {
        const int x=322+n*18;
        const bool linked=(run.signals&(1u<<n))!=0;
        lozenge(float(x),20.f,5.f,linked?Lime:Raised,linked?Aqua:Panel);
    }
    if(run.callout>0) {
        const int w=textWidth(run.note)+16;
        const int center=10+labelWidth+(295-labelWidth)/2;
        const int y=w>287-labelWidth ? 36 : 9;
        roundPanel(center-w/2,y,w,22,6,Ink);
        centered(center,y+6,run.note,Chalk);
    } else if(pace.count>0) {
        char timer[20];
        formatTime(uint32_t(run.time*1000),timer);
        const int center=10+labelWidth+(295-labelWidth)/2;
        roundPanel(center-43,8,86,24,8,Ink);
        centered(center,15,timer,run.time*1000<pace.millis?Aqua:Sun);
    }
    const int bx=touch?188:348, by=touch?218:226;
    roundPanel(bx-13,by-8,26,16,7,Ink);
    const auto charge=run.burstReady?Sun:Raised;
    triangle({float(bx-2),float(by-5)},{float(bx-6),float(by)},{float(bx+4),float(by)},charge);
    triangle({float(bx-3),float(by-1)},{float(bx+6),float(by-1)},{float(bx+2),float(by+5)},charge);
    if(touch) {
        touchAction(7,58,"Left",run.touchIntent<0,Chalk);
        touchAction(74,58,"Right",run.touchIntent>0,Chalk);
        touchAction(260,61,"Jump",false,Chalk);
        touchAction(333,60,"Burst",false,run.burstReady?Sun:Dim);
    } else {
        roundPanel(10,216,111,15,5,Ink);
        const float fraction=run.position.x/current().end;
        rect(18,223,94,1,mix(station.tone.trim,Panel,.44f));
        dot(18+pixel(94.f*fraction),223,3,Chalk);
    }
}

void flight(float time,bool touch) {
    const auto& station=current();
    sky(time);
    for(int n=0;n<MaxAnchors;++n) {
        const auto at=station.anchors[n];
        if(at.x<=0||(run.hoops&(1u<<n))) continue;
        const auto ringAt=gate(at);
        const int x=pixel(screenX(ringAt.x)),y=pixel(ringAt.y);
        if(!visible(x)) continue;
        for(int k=0;k<2;k++) {
            const float phase=k*Pi+time*1.8f;
            ring(x,y,10,Ink,phase,2.6f);
            ring(x,y,9,Gold,phase,2.6f);
            ring(x,y,8,Chalk,phase,.8f);
        }
        for(int k=-3;k<=2;k+=4){
            stroke(x+k,y-3,x+k+3,y,1.6f,Ink);
            stroke(x+k,y+3,x+k+3,y,1.6f,Ink);
            stroke(x+k,y-2,x+k+2,y,.8f,Chalk);
            stroke(x+k,y+2,x+k+2,y,.8f,Chalk);
        }
    }
    for(const auto& vent:station.vents) if(vent.w>0) ventGraphic(vent,time,station.tone.near);
    for(const auto& deck:station.platforms) if(deck.w>0) deckPlatform(deck,station.tone,run.clock);
    for(const auto& barrier:station.barriers) if(barrier.w>0) barrierGraphic(barrier,time,station.tone);
    const int aimed=!touch&&run.anchor<0?closestAnchor(run.aim):-1;
    for(int n=0;n<MaxAnchors;++n) if(station.anchors[n].x>0) anchorGraphic(n,station.anchors[n],time,aimed);
    for(int n=0;n<SignalCount;++n) relayGraphic(station.signals[n],n,time,touch);
    exitGraphic(time);
    if(!(run.caches&(1u<<run.station))) {
        const auto cache=station.cache;
        const float x=screenX(cache.x), lift=2*sinf(time*3);
        if(visible(x)) {
            lozenge(x,cache.y+lift,5.f,Gold,mix(Gold,Sun,.31f));
            ring(pixel(x),pixel(cache.y+lift),8,mix(Gold,station.tone.near,.45f),-time*1.54f,Pi*1.53f);
        }
    }
    if(run.anchor>=0) {
        const auto point=station.anchors[run.anchor];
        const auto at=centerOfPlayer();
        stroke(screenX(point.x),point.y,screenX(at.x),at.y,3.f,mix(station.tone.near,Aqua,.34f));
        stroke(screenX(point.x),point.y,screenX(at.x),at.y,1.f,Aqua);
        const auto pulse=point+(at-point)*fmodf(time*2.4f,1);
        fillEllipse(screenX(pulse.x),pulse.y,1.8f,1.8f,Chalk);
    }
    for(const auto& particle:run.particles) {
        if(particle.age>=particle.life) continue;
        const int x=pixel(screenX(particle.position.x)),y=pixel(particle.position.y);
        if(!visible(x)) continue;
        const float fade=particle.age/particle.life;
        const auto color=mix(particle.tone,station.tone.near,fade*.81f);
        rect(x,y,fade<.38f?2:1,fade<.3f?2:1,color);
    }
    // A fine mint outline follows my fastest route. Never connect two
    // samples over a fall and respawn with a line across the whole map.
    const float cursor=run.time*SamplesPerSecond;
    const int j=int(cursor);
    if(j>=0&&j+1<pace.count) {
        auto sample=[](int i) {
            return Vec{screenX(pace.samples[i].x),float(pace.samples[i].y)};
        };
        auto a=sample(j),b=sample(j+1);
        const Vec pos=length2(b-a)<1024?a+(b-a)*(cursor-j):a;
        if(visible(pos.x)&&length2(pos-Vec{screenX(run.position.x),run.position.y})>180) {
            for(int k=0;k<8&&k<=j;k++) {
                const auto pt=sample(j-k);
                if(length2(pt-pos)>8100) break;
                fillEllipse(pt.x,pt.y-9,1.35f-.1f*k,1.35f-.1f*k,mix(Aqua,Ink,.09f*k));
            }
            const int x=pixel(pos.x),y=pixel(pos.y);
            ring(x,y-17,4,Aqua);
            line(x-2,y-12,x-4,y-5,Aqua);line(x+2,y-12,x+4,y-5,Aqua);
            line(x-4,y-5,x+4,y-5,Aqua);
            line(x-1,y-5,x-3,y,Aqua);line(x+1,y-5,x+3,y,Aqua);
        }
    }
    const float x=screenX(run.position.x), y=run.position.y;
    if(run.burst>0) {
        const auto direction=unit(run.burstVector);
        const Vec origin={x,y-8};
        for(int n=0;n<3;++n) {
            const float distance=7+9*n;
            const Vec tail=origin-direction*distance;
            const auto color=mix(Sun,station.tone.near,.41f+n*.13f);
            line(pixel(origin.x-direction.x*4),pixel(origin.y-direction.y*4),
                 pixel(tail.x),pixel(tail.y),color);
        }
    }
    const int dir=run.facing;
    for(int i=0;i<14;++i) {
        float dy=2*sinf(time*8-i*.43f),lift=limit(run.velocity.y*.03f,-5,5);
        stroke(x-i*dir,y-15+dy-lift*i/14,x-(i+1)*dir,y-15+dy-lift*(i+1)/14,
               2.7f-i*.14f,run.sail>0?Chalk:rgb(0xf24d2c));
    }
    const float stride=run.grounded ? sinf(time*(4+fabsf(run.velocity.x)*.087f))*min(2.7f,fabsf(run.velocity.x)*.03f) : 1.4f;
    if(run.shield<=0 || int(run.shield*16)%2==0)
        pilot(x,y,1.24f,run.facing,stride,sinf(time*9)*1.38f-run.velocity.y*.018f,run.burst>0);
    flightHud(touch);
}

void chart(float time) {
    const auto& station=Stations[run.choice];
    gradient(0,0,400,240,mix(Ink,station.tone.sky,.68f),station.tone.near);
    stars(8,5,384,83,station.tone.sky,Chalk,time,run.choice);
    text(17,14,"Skyloom",Chalk,true);
    text(18,44,"Weatherworks",station.tone.trim);
    {
        const RasterClip clip(211,9,174,101);
        cover(1,211,9,174,101,time);
    }
    const int center=34+run.choice*65;
    for(int n=0;n<StationCount-1;++n) {
        const int ax=34+n*65,bx=ax+65;
        line(ax+18,138,bx-18,138,n<run.unlocked?station.tone.trim:Raised);
    }
    for(int n=0;n<StationCount;++n) {
        const int x=34+n*65;
        const bool open=n<=run.unlocked, active=n==run.choice, cleared=(run.clears&(1u<<n))!=0;
        const auto trim=active?station.tone.trim:open?Dim:Raised;
        dot(x,138,18,mix(Ink,trim,active?.49f:.31f));
        dot(x,138,15,Ink);
        if(active) ring(x,138,19,trim);
        if(!open) {
            roundPanel(x-4,136,8,6,2,Raised);
            ring(x,135,3,Raised,Pi,Pi);
        } else {
            char number[4];
            snprintf(number,sizeof(number),"%d",n+1);
            centered(x,131,number,cleared?Lime:Chalk);
        }
        if(run.caches&(1u<<n)) lozenge(float(x),161.f,3,Gold,Sun);
    }
    line(center,158,center,166,station.tone.trim);
    const bool open=run.choice<=run.unlocked;
    roundPanel(45,176,310,51,10,Ink);
    text(57,183,station.name,Chalk);
    const auto saved=best(run.choice);
    if(saved) {
        char label[20]; formatTime(saved,label);
        text(57,203,label,Dim);
    } else if(!open) text(57,203,"Locked",Dim);
    const int collected=countBits(run.caches);
    char counter[15]; snprintf(counter,sizeof(counter),"%d / %d",collected,StationCount);
    lozenge(169.f,209.f,4,Gold,Sun);
    text(178,203,counter,Dim);
    capsule(246,190,94,open?"Launch":"Locked",open?station.tone.trim:Raised,open?Ink:Dim);
    roundPanel(13,198,22,24,7,Ink);
    line(20,211,27,211,Chalk); line(20,211,24,207,Chalk); line(20,211,24,215,Chalk);
}

void arrival() {
    roundPanel(55,56,290,126,14,mix(Ink,current().tone.trim,.35f));
    roundPanel(57,58,286,122,13,Ink);
    const bool final=run.station+1==StationCount;
    centered(200,73,final?"The sky is open":"Station restored",Chalk,true);
    centered(200,101,current().name,current().tone.trim);
    char label[20]; formatTime(uint32_t(limit(run.time*1000.f,200.f,3600000.f)),label);
    centered(200,119,label,Dim);
    capsule(140,145,120,final?"Chart":"Continue",current().tone.trim,Ink);
}
}

void start() {
    run={};
    run.caches=deckRead(CacheKey)&((1u<<StationCount)-1u);
    run.clears=deckRead(ClearKey)&((1u<<StationCount)-1u);
    const auto unlock=deckRead(UnlockKey);
    run.unlocked=unlock<StationCount?int(unlock):0;
    while(run.unlocked+1<StationCount&&(run.clears&(1u<<run.unlocked))) ++run.unlocked;
    run.choice=run.unlocked;
    run.phase=Phase::Chart;
}

// Start at the saved or first unlocked location when opened from the web.
void playNow() {
    selectStation(run.choice);
}

bool backRequested(const Input& input) {
    return run.phase==Phase::Chart&&(press(input,B)||tap(input,6,192,36,44));
}

void update(const Input& input,float dt,uint32_t now) {
    dt=limit(dt,0.f,.06f);
    if(run.phase==Phase::Chart) {
        const int next=run.nav.step(input.lx,now);
        if(next) run.choice=(run.choice+next+StationCount)%StationCount;
        if(tap(input,3,111,394,49)) run.choice=min(StationCount-1,(input.tx-3)/65);
        if((press(input,A)||tap(input,238,180,111,43))&&run.choice<=run.unlocked)
            selectStation(run.choice);
        return;
    }
    if(run.phase==Phase::Arrival) {
        run.transition+=dt;
        if(run.transition>.38f&&(press(input,A)||tap(input,137,137,126,38))) {
            if(run.station+1<StationCount) selectStation(run.station+1);
            else { run.phase=Phase::Chart; run.choice=run.station; run.nav.clear(); }
        } else if(press(input,B)) {
            run.phase=Phase::Chart;
            run.choice=run.station;
            run.nav.clear();
        }
        return;
    }
    for(auto& particle:run.particles) {
        if(particle.age>=particle.life) continue;
        particle.age+=dt;
        particle.position+=particle.velocity*dt;
        particle.velocity.y+=dt*19;
    }
    advanceFlight(input,dt);
}

void draw(float time,bool touch) {
    if(run.phase==Phase::Chart) { chart(time); return; }
    flight(time,touch);
    if(run.phase==Phase::Arrival) arrival();
}

void art(int x,int y,int w,int h,float time,bool wide) {
    if(w<=1||h<=1) return;
    const auto& tone=Stations[0].tone;
    const RasterClip clip(x,y,w,h);
    gradient(x,y,w,h,rgb(0x121d30),rgb(0x506f71));
    if(wide) {
        const int still=w*45/100;
        for(int n=0;n<still;n+=5)
            rect(x+n,y,min(5,still-n),h,mix(rgb(0x101a27),rgb(0x1d2c39),n/float(max(1,still))));
    }
    const float cx=x+w*(wide?.75f:.57f),cy=y+h*.48f;
    const float unitScale=max(2.f,min(float(w),float(h))*.15f);
    dot(pixel(cx),pixel(cy-unitScale*.36f),max(1,pixel(unitScale*1.5f)),mix(tone.horizon,Gold,.63f));
    dot(pixel(cx),pixel(cy-unitScale*.36f),max(1,pixel(unitScale*1.22f)),mix(Gold,Chalk,.27f));
    if(!wide) stars(x,y,w,h/2,tone.sky,Chalk,time,7);
    const int start=wide?x+w*43/100:x;
    ridgelines(start,y+int(h*.42f),x+w-start,int(h*.58f),tone,9);
    const float anchorX=cx+unitScale*1.75f,anchorY=cy-unitScale*1.27f;
    const float heroX=cx-unitScale*.17f,heroY=cy+unitScale*1.55f;
    line(pixel(anchorX),pixel(anchorY),pixel(heroX),pixel(heroY-unitScale*.54f),Aqua);
    const int radius=max(2,pixel(unitScale*.34f));
    ring(pixel(anchorX),pixel(anchorY),radius,Aqua);
    dot(pixel(anchorX),pixel(anchorY),max(1,radius/3),Chalk);
    const float scale=max(.25f,unitScale/17);
    pilot(heroX,heroY,scale,1,1.6f,sinf(time*3)*2.2f,false);
    line(pixel(heroX-unitScale*1.1f),pixel(heroY+unitScale*.22f),pixel(heroX-unitScale*.43f),pixel(heroY+unitScale*.14f),mix(tone.trim,Aqua,.40f));
    if(h>34) {
        const int edgeX=pixel(cx+unitScale*1.75f),edgeY=pixel(heroY+unitScale*.46f);
        rect(edgeX,edgeY,max(5,pixel(2.2f*unitScale)),2,tone.trim);
        quad({float(edgeX),float(edgeY+2)},{float(x+w),float(edgeY+2)},
             {float(x+w),float(edgeY+8)},{float(edgeX+5),float(edgeY+6)},Ink);
    }
}

uint32_t record() { return uint32_t(countBits(deckRead(CacheKey)&((1u<<StationCount)-1u))); }
const char* recordLabel() { return "Weatherglass"; }
const char* controls() { return "Arrows move, up/down reel · Z jump · X burst · C tether · V link · Cross gold rings in midair to recharge your burst. Chain them for speed. Race your best route on the next run."; }
}
