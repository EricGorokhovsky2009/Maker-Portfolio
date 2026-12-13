#include "studio.h"

namespace game3 {

extern const deck::GameInfo Info = {
    "Rimehaven", "Colony strategy", "Build a coastal outpost and evacuate its crew before the long freeze.",
    rgb(0x78dbc9)
};

namespace {
using namespace deck;

constexpr int Cols = 6, Rows = 5, Cells = Cols * Rows;
constexpr int MapX = 10, MapY = 66, TileW = 37, TileH = 27;
constexpr uint16_t Deep = rgb(0x0d202c), Ice = rgb(0xc9f5f8), Mint = rgb(0x86edde);
constexpr uint16_t Sand = rgb(0xf3d989), Clay = rgb(0xf39488), Snow = rgb(0xe6faf9);
constexpr uint16_t Land = rgb(0x345868), DarkLand = rgb(0x274553), RidgeInk = rgb(0x50657c);
constexpr uint32_t SaveVersion = 0x52494d32;

enum class Surface : uint8_t { Shelf, Ridge, Beach, Spring, Wreck };
enum class Unit : uint8_t { Empty, Hub, Walkway, Turbine, Solar, Pump, Garden, Smelter, Cell, Wall, Relay, Pier, Count };
enum class Sky : uint8_t { Clear, Wind, Frost, Surge };
enum class Screen : uint8_t { Sites, Map, Workshop, Forecast, Debrief, Result, Restart };
enum class Issue : uint8_t { None, Isolated, NoPower, NoWater, Flood, Shed, NoCrew };

struct Blueprint {
    const char* name;
    const char* description;
    uint16_t tone;
    uint8_t cost, power;
};

constexpr Blueprint Blueprints[] = {
    {"Empty", "", Dim, 0, 0},
    {"Habitat", "Distributes heat and power.", Ice, 0, 0},
    {"Walkway", "Routes through floodwater.", Ice, 1, 0},
    {"Wind rotor", "Makes power on ridges.", Mint, 3, 0},
    {"Solar wing", "Generates on clear days.", Sand, 3, 0},
    {"Water intake", "Pumps water at springs or beaches.", Aqua, 3, 1},
    {"Greenhouse", "Uses less water next to an active pump.", rgb(0xa9dd82), 3, 2},
    {"Salvager", "Turns wreckage into 4 alloy.", Clay, 3, 2},
    {"Battery bank", "Stores 7 extra charge.", rgb(0xb8abff), 3, 0},
    {"Breakwater", "Keeps adjacent lots dry.", rgb(0x9fbdcd), 2, 0},
    {"Weather relay", "Charges 1 signal per powered day.", Sand, 4, 2},
    {"Ferry pier", "Boards 2 crew with rations and water.", Mint, 4, 2},
};

struct Site {
    const char* name;
    const char* subtitle;
    const char* map;
    const char* weather;
    uint8_t deadline, people, signals;
    uint16_t color;
};

constexpr Site Sites[] = {
    {"Lantern Bay", "Sheltered landing", "srr..m...s..m.H.........bbbbb.",
     "CWWFCSWCFWCSWCFWC", 16, 6, 2, Mint},
    {"Sable Reach", "Storm coast", "r..mr...s......H..m....sbb.bbb",
     "WCFSWSCWFSSCFWCFSWCFWS", 21, 8, 3, Sand},
    {"North Passage", "The late evacuation", "s..mrrr......H..m.....s.bbbbbb",
     "CFFWSWFCCSFFWSSWCCFSWFCSW", 24, 10, 4, Clay},
};

struct Outpost {
    uint32_t version = SaveVersion;
    uint8_t site = 0, day = 1;
    uint8_t crew = 0, evacuated = 0, alloy = 0, ration = 0, water = 0, charge = 0;
    uint8_t signal = 0, orders = 2, stress = 0;
    uint8_t buildings[Cells]{};
    uint8_t shed[Cells]{};
};

struct Report {
    Sky sky = Sky::Clear;
    int production = 0, draw = 0, drained = 0;
    int water = 0, rations = 0, alloy = 0, boarded = 0, lost = 0;
    bool thawed = true, drinking = true, fed = true;
    Issue issues[Cells]{};
};

struct Colony {
    Outpost out, saved;
    Report yesterday;
    Screen screen = Screen::Sites;
    Repeat horizontal, vertical;
    uint8_t selection = 0, tile = 0, option = 0;
    uint8_t completed = 0;
    bool haveSaved = false, won = false;
    const char* notice = "";
    uint32_t noticeUntil = 0, now = 0;
    float dockPulse = 0;
};

Colony colony;

const Site& site(const Outpost& s) { return Sites[s.site]; }
const Blueprint& blueprint(Unit unit) { return Blueprints[int(unit)]; }
Unit unitAt(const Outpost& s,int tile) { return Unit(s.buildings[tile]); }
int row(int tile) { return tile / Cols; }
int column(int tile) { return tile % Cols; }
int coordinate(int x,int y) { return y * Cols + x; }

Surface terrain(const Outpost& s,int tile) {
    switch(site(s).map[tile]) {
        case 'r': return Surface::Ridge;
        case 'b': return Surface::Beach;
        case 's': return Surface::Spring;
        case 'm': return Surface::Wreck;
        default: return Surface::Shelf;
    }
}

int hub(const Outpost& s) {
    for(int i=0;i<Cells;++i) if(site(s).map[i]=='H') return i;
    return 14;
}

bool adjacent(int a,int b) {
    return abs(column(a)-column(b))+abs(row(a)-row(b))==1;
}

Sky weather(const Outpost& s,int offset=0) {
    const int dawn=min(int(site(s).deadline),max(0,int(s.day)+offset-1));
    switch(site(s).weather[dawn]) {
        case 'W': return Sky::Wind;
        case 'F': return Sky::Frost;
        case 'S': return Sky::Surge;
        default: return Sky::Clear;
    }
}

const char* skyName(Sky sky) {
    switch(sky) {
        case Sky::Clear: return "Clear";
        case Sky::Wind: return "Gale";
        case Sky::Frost: return "Whiteout";
        case Sky::Surge: return "Surge";
    }
    return "";
}

uint16_t skyTone(Sky sky) {
    switch(sky) {
        case Sky::Clear: return Sand;
        case Sky::Wind: return Mint;
        case Sky::Frost: return Ice;
        case Sky::Surge: return Clay;
    }
    return Ice;
}

bool flood(const Outpost& s,int i,Sky sky) {
    if(sky!=Sky::Surge || unitAt(s,i)==Unit::Hub || unitAt(s,i)==Unit::Walkway || unitAt(s,i)==Unit::Wall)
        return false;
    const auto surface=terrain(s,i);
    if(surface!=Surface::Beach && (surface!=Surface::Shelf || row(i)!=Rows-1)) return false;
    for(int n=0;n<Cells;++n)
        if(unitAt(s,n)==Unit::Wall && adjacent(n,i)) return false;
    return true;
}

struct Wiring {
    bool reached[Cells]{};
    int capacity=4, generation=0;
};

Wiring route(const Outpost& s,Sky sky) {
    Wiring w;
    int queue[Cells]{};
    int count=1;
    queue[0]=hub(s);
    w.reached[queue[0]]=true;
    for(int n=0;n<count;++n) {
        for(int i=0;i<Cells;++i) {
            if(w.reached[i] || !adjacent(queue[n],i) || unitAt(s,i)==Unit::Empty || flood(s,i,sky))
                continue;
            w.reached[i]=true;
            queue[count++]=i;
        }
    }
    w.generation=2;
    for(int i=0;i<Cells;++i) {
        if(!w.reached[i] || s.shed[i]) continue;
        switch(unitAt(s,i)) {
            case Unit::Turbine: w.generation+=sky==Sky::Wind ? 6 : sky==Sky::Surge ? 5 : sky==Sky::Frost ? 2 : 3; break;
            case Unit::Solar: w.generation+=sky==Sky::Clear ? 6 : sky==Sky::Wind ? 4 : 1; break;
            case Unit::Cell: w.capacity+=7; break;
            default: break;
        }
    }
    return w;
}

bool supports(const Outpost& s,int i,Unit unit) {
    const auto ground=terrain(s,i);
    switch(unit) {
        case Unit::Turbine: return ground==Surface::Ridge;
        case Unit::Solar: return ground!=Surface::Beach;
        case Unit::Pump: return ground==Surface::Spring || ground==Surface::Beach;
        case Unit::Garden: return ground==Surface::Shelf || ground==Surface::Spring;
        case Unit::Smelter: return ground==Surface::Wreck;
        case Unit::Wall: return ground==Surface::Beach || ground==Surface::Shelf;
        case Unit::Relay: return ground==Surface::Ridge || ground==Surface::Shelf;
        case Unit::Pier: return ground==Surface::Beach;
        case Unit::Walkway:
        case Unit::Cell: return true;
        default: return false;
    }
}

bool buildable(const Outpost& s,int i,Unit unit) {
    return unitAt(s,i)==Unit::Empty && supports(s,i,unit);
}

int nextResource(int current,int change) { return max(0,min(28,current+change)); }

// A greenhouse can reuse water from an adjacent working pump, and a
// habitat's waste heat keeps it warm. A flooded lot breaks the link.
bool linked(const Outpost& s,int tile,Unit neighbor,const Report& report) {
    for(int i=0;i<Cells;++i)
        if(adjacent(tile,i)&&unitAt(s,i)==neighbor&&report.issues[i]==Issue::None) return true;
    return false;
}
Report settle(Outpost& s) {
    Report report;
    report.sky=weather(s);
    const auto wiring=route(s,report.sky);
    report.production=wiring.generation;
    const int supply=wiring.generation+min(int(s.charge),wiring.capacity);
    int energy=supply;
    int water=s.water, ration=s.ration, alloy=s.alloy;
    bool running[Cells]={};
    const int need=(s.crew+3)/4;
    int shift=max(2,need+2);
    const int heat=report.sky==Sky::Frost?3:1;
    if(energy>=heat) energy-=heat;
    else {
        energy=0;
        report.thawed=false;
    }
    for(int i=0;i<Cells;++i) {
        if(unitAt(s,i)==Unit::Empty) continue;
        report.issues[i]=flood(s,i,report.sky)?Issue::Flood:!wiring.reached[i]?Issue::Isolated:
                         s.shed[i]?Issue::Shed:Issue::None;
    }

    // Serve life support before field production. Shift capacity falls as crews leave.
    constexpr Unit Order[]={Unit::Pump,Unit::Garden,Unit::Relay,Unit::Pier,Unit::Smelter};
    for(Unit unit:Order) for(int i=0;i<Cells;++i) {
        if(unitAt(s,i)!=unit || report.issues[i]!=Issue::None) continue;
        if(unit==Unit::Relay && s.signal>=site(s).signals) continue;
        if(unit==Unit::Pier && (s.signal<site(s).signals || s.crew==0)) continue;
        if(shift<=0) { report.issues[i]=Issue::NoCrew; continue; }
        int irrigation=2;
        if(unit==Unit::Garden)
            for(int pump=0;pump<Cells;++pump)
                if(running[pump]&&adjacent(i,pump)&&unitAt(s,pump)==Unit::Pump) irrigation=1;
        const bool sheltered=unit==Unit::Garden&&linked(s,i,Unit::Hub,report);
        const int power=blueprint(unit).power+(unit==Unit::Garden&&report.sky==Sky::Frost&&!sheltered?1:0);
        if(energy<power) { report.issues[i]=Issue::NoPower; continue; }
        if(unit==Unit::Garden && water<irrigation) { report.issues[i]=Issue::NoWater; continue; }
        const int passengers=min(int(s.crew),2);
        if(unit==Unit::Pier && (water<need+passengers || ration<need+passengers)) {
            report.issues[i]=Issue::NoWater;
            continue;
        }
        --shift;
        energy-=power;
        running[i]=true;
        switch(unit) {
            case Unit::Pump: water+=terrain(s,i)==Surface::Spring ? 5 : 4; break;
            case Unit::Garden: water-=irrigation; ration+=5; break;
            case Unit::Smelter: alloy+=4; break;
            case Unit::Relay: ++s.signal; break;
            case Unit::Pier:
                water-=passengers;
                ration-=passengers;
                s.crew-=passengers;
                s.evacuated+=passengers;
                report.boarded+=passengers;
                break;
            default: break;
        }
    }

    const int remaining=(s.crew+3)/4;
    report.fed=ration>=remaining;
    report.drinking=water>=remaining;
    if(!report.fed || !report.drinking || !report.thawed) {
        s.stress=min(6,int(s.stress)+int(!report.fed)+int(!report.drinking)+int(!report.thawed));
        if(s.stress>=3 && s.crew) {
            --s.crew;
            ++report.lost;
            s.stress-=3;
        }
    } else if(s.stress) --s.stress;
    ++alloy; // Shore patrol can recover a small amount even when the salvager is shed.
    report.draw=supply-energy;
    const int nextCharge=min(energy,wiring.capacity);
    report.drained=nextCharge-int(s.charge);
    s.charge=nextCharge;
    const int newWater=nextResource(water,-remaining), newRation=nextResource(ration,-remaining);
    report.water=newWater-s.water;
    report.rations=newRation-s.ration;
    report.alloy=nextResource(alloy,0)-s.alloy;
    s.water=newWater;
    s.ration=newRation;
    s.alloy=nextResource(alloy,0);
    ++s.day;
    s.orders=2;
    return report;
}

int maxOrders(const Outpost& s) { return s.crew<3 ? 1 : 2; }

bool validSave(const Outpost& s) {
    if(s.version!=SaveVersion || s.site>=3 || s.day<1 || s.day>site(s).deadline ||
       s.crew<1 || s.crew+s.evacuated>site(s).people || s.ration>28 || s.water>28 ||
       s.alloy>28 || s.charge>28 || s.signal>site(s).signals || s.orders>2 || s.stress>6)
        return false;
    for(int i=0;i<Cells;++i) {
        const auto unit=unitAt(s,i);
        if(s.buildings[i]>=int(Unit::Count) || (unit==Unit::Hub)!=(i==hub(s)) || s.shed[i]>1)
            return false;
        if(unit!=Unit::Empty && unit!=Unit::Hub && !supports(s,i,unit)) return false;
    }
    return true;
}

void remember() {
    colony.saved=colony.out;
    colony.haveSaved=true;
    deckWriteBytes("g3Outpost",&colony.saved,sizeof(colony.saved));
}

void beginSite(int id) {
    colony.out={};
    auto& run=colony.out;
    run.site=id;
    run.crew=site(run).people;
    run.ration=12+id*2;
    run.water=13+id*2;
    run.alloy=12+id;
    run.charge=3;
    run.buildings[hub(run)]=int(Unit::Hub);
    colony.tile=hub(run);
    colony.yesterday={};
    colony.screen=Screen::Map;
    colony.notice="";
    colony.horizontal.clear();
    colony.vertical.clear();
    remember();
}

void resume() {
    colony.out=colony.saved;
    colony.tile=hub(colony.out);
    colony.screen=Screen::Map;
    colony.yesterday={};
}

void nextDay() {
    colony.yesterday=settle(colony.out);
    cue("dawn",colony.yesterday.boarded);
    colony.out.orders=maxOrders(colony.out);
    colony.dockPulse=colony.yesterday.boarded?1.3f:0.f;
    colony.notice="";
    colony.won=colony.out.evacuated>=site(colony.out).people-1;
    if(colony.won || !colony.out.crew || colony.out.day>site(colony.out).deadline) {
        if(colony.won) {
            colony.completed|=1<<colony.out.site;
            deckWrite("g3Relays",colony.completed);
        }
        colony.haveSaved=false;
        const Outpost reset{};
        deckWriteBytes("g3Outpost",&reset,sizeof(reset));
    }
    const bool finished=colony.won || !colony.out.crew || colony.out.day>site(colony.out).deadline;
    colony.screen=finished?Screen::Result:Screen::Debrief;
    if(!finished) remember();
}

const char* warning(Issue issue) {
    switch(issue) {
        case Issue::Isolated: return "Isolated";
        case Issue::NoPower: return "Power cut";
        case Issue::NoWater: return "Supplies short";
        case Issue::Flood: return "Flooded";
        case Issue::Shed: return "Offline";
        case Issue::NoCrew: return "Crew committed";
        default: return "";
    }
}

bool canShed(Unit unit) {
    return unit!=Unit::Empty && unit!=Unit::Hub && unit!=Unit::Walkway && unit!=Unit::Wall;
}

void message(const char* body) {
    colony.notice=body;
    colony.noticeUntil=colony.now+1800;
}

int maxSite() {
    if((colony.completed&3)==3) return 2;
    return colony.completed&1 ? 1 : 0;
}

void toggle() {
    const auto unit=unitAt(colony.out,colony.tile);
    if(!canShed(unit)) return;
    colony.out.shed[colony.tile]^=1;
    message(colony.out.shed[colony.tile]?"Offline":"Online");
}

void openWorkshop() {
    colony.option=0;
    colony.horizontal.clear();
    colony.vertical.clear();
    colony.screen=Screen::Workshop;
}

int buildOptions(Unit result[10]) {
    int count=0;
    for(int n=int(Unit::Walkway);n<int(Unit::Count);++n) {
        if(buildable(colony.out,colony.tile,Unit(n))) result[count++]=Unit(n);
    }
    return count;
}

void build(Unit unit) {
    auto& s=colony.out;
    if(!buildable(s,colony.tile,unit)) return;
    if(!s.orders) { message("No work orders left"); return; }
    const int price=blueprint(unit).cost;
    if(s.alloy<price) { message("Need more alloy"); return; }
    s.buildings[colony.tile]=int(unit);
    s.shed[colony.tile]=0;
    --s.orders;
    s.alloy-=price;
    cue("build",price);
    colony.screen=Screen::Map;
    message(blueprint(unit).name);
}

void salvage() {
    auto& s=colony.out;
    const auto unit=unitAt(s,colony.tile);
    if(unit==Unit::Empty || unit==Unit::Hub) return;
    if(!s.orders) { message("No work orders left"); return; }
    --s.orders;
    s.alloy=nextResource(s.alloy,blueprint(unit).cost/2);
    s.buildings[colony.tile]=0;
    s.shed[colony.tile]=0;
    colony.screen=Screen::Map;
    cue("undo");
    message("Lot cleared");
}

void moveCursor(int x,int y) {
    const int old=colony.tile;
    const int nx=max(0,min(Cols-1,column(old)+x));
    const int ny=max(0,min(Rows-1,row(old)+y));
    colony.tile=coordinate(nx,ny);
    if(colony.tile!=old) colony.notice="";
}

void mineral(int x,int y,int size,uint16_t c) {
    quad({float(x-size),float(y)}, {float(x),float(y-size)}, {float(x+size),float(y)},
         {float(x),float(y+size)}, c);
}

void rotor(int x,int y,int radius,float time,uint16_t tint) {
    line(x,y,x,y+radius+3,mix(tint,Deep,.3f));
    const float turn=time*1.7f;
    for(int blade=0;blade<3;++blade) {
        const Vec center{float(x),float(y)};
        const Vec arm=polar(turn+blade*2*Pi/3);
        const Vec side{-arm.y,arm.x};
        triangle(center,center+arm*float(radius)+side*2,center+arm*float(radius-2)-side,tint);
    }
    dot(x,y,1,Snow);
}

void silhouette(Unit unit,int x,int y,float t,bool active) {
    const uint16_t tone=active?blueprint(unit).tone:mix(blueprint(unit).tone,Panel,.58f);
    const auto shadow=mix(tone,Deep,.55f);
    if(unit==Unit::Empty) return;
    ellipse(x,y+5,10,4,rgb(0x182e3a));
    switch(unit) {
        case Unit::Hub:
            rect(x-9,y-4,19,10,mix(tone,Land,.37f));
            triangle({float(x-12),float(y-3)},{float(x),float(y-12)},{float(x+12),float(y-3)},tone);
            rect(x+5,y-12,3,8,Deep);
            for(int j=0;j<4;j++) {
                float a=fmodf(t*6+j*2.5f,10.f);
                fillEllipse(x+6+a*.67f,y-11-a,1+a*.14f,1+a*.16f,mix(Snow,Ice,a*.09f));
            }
            stroke(x-11,y-4,x,y-12,2,Snow);
            stroke(x,y-12,x+11,y-4,2,Snow);
            rect(x-2,y,4,7,Deep);
            for(int dx:{-7,4}) {rect(x+dx,y-2,4,4,Deep);rect(x+dx+1,y-1,2,3,active?Gold:Dim);}
            break;
        case Unit::Walkway:
            rect(x-11,y-2,22,6,shadow);
            for(int slat=-8;slat<=8;slat+=4) line(x+slat,y-2,x+slat,y+3,tone);
            break;
        case Unit::Turbine:
            rotor(x,y-2,10,active?t:.1f,tone);
            break;
        case Unit::Solar:
            quad({float(x-10),float(y+3)},{float(x-6),float(y-7)},{float(x+10),float(y-7)},{float(x+7),float(y+3)},shadow);
            for(int n=-5;n<=7;n+=4) line(x+n,y-5,x+n-3,y+1,tone);
            line(x-8,y-2,x+8,y-2,tone);
            break;
        case Unit::Pump:
            rect(x-7,y-3,13,9,shadow);
            ellipse(x-1,y-3,7,3,tone);
            line(x+6,y,x+11,y+2,tone);
            dot(x+10,y+5,1,tone);
            break;
        case Unit::Garden:
            ellipse(x,y+1,9,7,shadow);
            ring(x,y+1,8,tone,Pi,Pi);
            for(int n=-5;n<=5;n+=3) line(x+n,y+4,x+n,y-2+(n%3),tone);
            break;
        case Unit::Smelter:
            rect(x-8,y-4,17,10,shadow);
            rect(x+4,y-9,4,10,tone);
            rect(x-6,y+1,8,4,tone);
            if(active) dot(x+5,y-10-int(fmodf(t*9,4)),1,Clay);
            break;
        case Unit::Cell:
            roundPanel(x-9,y-5,19,11,2,shadow);
            rect(x+9,y-3,2,6,tone);
            rect(x-6,y-2,12,5,tone);
            break;
        case Unit::Wall:
            for(int n=-8;n<=8;n+=4) rect(x+n,y-(n%3)-4,4,8+n%3,shadow);
            line(x-10,y-4,x+10,y-4,tone);
            break;
        case Unit::Relay:
            line(x-4,y+4,x,y-9,shadow);
            line(x+4,y+4,x,y-9,tone);
            ring(x,y-7,5,tone,Pi*1.15f,Pi*.72f);
            if(active) dot(x+pixel(sinf(t*7)),y-7,2,Sand);
            break;
        case Unit::Pier:
            rect(x-8,y-5,10,9,shadow);
            rect(x-1,y+1,11,4,tone);
            triangle({float(x-2),float(y+5)},{float(x+11),float(y+5)},{float(x+7),float(y+9)},tone);
            break;
        default: break;
    }
}

void skyMark(Sky sky,int x,int y) {
    const auto c=skyTone(sky);
    if(sky==Sky::Clear) {
        dot(x,y,3,c);
        for(int n=0;n<8;++n) {
            const auto p=polar(n*Pi*.25f);
            line(x+pixel(p.x*5),y+pixel(p.y*5),x+pixel(p.x*7),y+pixel(p.y*7),c);
        }
    } else if(sky==Sky::Wind) {
        for(int n=0;n<3;++n) line(x-6+n,y-4+n*4,x+5-n,y-4+n*4,c);
    } else if(sky==Sky::Frost) {
        for(int n=0;n<3;++n) {
            const auto p=polar(n*Pi/3);
            line(x-pixel(p.x*6),y-pixel(p.y*6),x+pixel(p.x*6),y+pixel(p.y*6),c);
        }
    } else {
        for(int n=0;n<3;++n)
            line(x-6+n*4,y+2,x-2+n*4,y-2,c);
    }
}

void atlas(int x,int y,int w,int h,float t,bool wide) {
    RasterClip bounds(x,y,w,h);
    gradient(x,y,w,h,rgb(0x081823),rgb(0x487487));
    const int mid=x+(wide?w*3/4:w/2), horizon=y+h*3/5;
    if(w>=60) {
        const int aurora=h/7;
        for(int n=0;n<10;++n) {
            const float left=x+w*n/10.0f;
            const float far=left+w/9.0f;
            const float height=sinf(t*.5f+n*.38f)*h*.08f;
            quad({left,y+aurora+height},{far,y+aurora+height-2},
                 {far,y+h*.49f-height},{left,y+h*.49f-height},
                 mix(rgb(0x173849),rgb(0x276b6b),.30f+n*.038f));
        }
    }
    for(int n=0;n<7;++n) {
        const int bx=x+(n-1)*w/5;
        const int top=h/5+(n*11)%max(1,h/6);
        triangle({float(bx),float(horizon+2)},{float(bx+w/10),float(horizon-top)},
                 {float(bx+w/4),float(horizon+2)},mix(rgb(0x274759),rgb(0x557989),(n%3)*.14f));
        triangle({float(bx+w/15),float(horizon-top/2)},{float(bx+w/10),float(horizon-top)},
                 {float(bx+w/8),float(horizon-top/2)},rgb(0x73909e));
    }
    gradient(x,horizon,w,y+h-horizon,rgb(0x254f68),rgb(0x102e41));
    const int dock=y+h*7/9;
    for(int band=horizon+4;band<y+h-2;band+=max(3,h/10)) {
        const int drift=int(fmodf((t+band)*9,max(1,w/4)));
        line(x+drift,band,x+drift+w/9,band,rgb(0x487489));
        line(x+w*5/8+drift,band,x+w*5/8+drift+w/10,band,rgb(0x315e76));
    }
    const float f=max(1,h)/56.f;
    const int islandHalf=max(9,w/5);
    quad({float(mid-islandHalf),float(dock+1)},{float(mid-islandHalf/2),float(dock-h/9)},
         {float(mid+islandHalf/2),float(dock-h/9)},{float(mid+islandHalf),float(dock+1)},rgb(0x506e77));
    line(mid-islandHalf,dock,mid+islandHalf,dock,rgb(0xb2dbd8));
    const int house=max(4,int(13*f)), roof=max(3,int(8*f));
    rect(mid-house/2,dock-roof,house,roof,rgb(0x95d1d1));
    triangle({float(mid-house/2-2),float(dock-roof)},{float(mid),float(dock-roof*2)},
             {float(mid+house/2+2),float(dock-roof)},Snow);
    rect(mid-1,dock-4,max(2,house/5),3,Sand);
    rotor(mid+islandHalf/2,dock-max(6,int(f*13)),max(4,int(f*9)),t,Mint);
    const int lightX=mid-islandHalf/2;
    line(lightX,dock-h/5,lightX,dock,Mint);
    if(sinf(t*3.7f)>.0f) dot(lightX,dock-h/5,max(1,int(2*f)),Sand);
    if(wide) {
        for(int fade=0;fade<w/2;fade+=3) {
            const auto c=mix(rgb(0x102533),rgb(0x081722),1-fade/float(w/2));
            const int below=y+h-(fade*h)/(w*2);
            rect(x+fade,below,3,y+h-below,c);
        }
    }
}

void signedValue(char* out,int n) {
    snprintf(out,12,n>0?"+%d":"%d",n);
}

void stat(int x,int y,const char* label,int amount,uint16_t color,int change=0) {
    char total[12], delta[12];
    snprintf(total,sizeof(total),"%d",amount);
    text(x,y,label,Dim);
    text(x,y+13,total,color,true);
    if(change) {
        signedValue(delta,change);
        text(x+29,y+16,delta,change>0?Mint:Clay);
    }
}

void header(const Outpost& s) {
    const int y=5;
    stat(12,y,"ALLOY",s.alloy,Clay);
    stat(72,y,"RATIONS",s.ration,Sand);
    stat(137,y,"WATER",s.water,Ice);
    stat(195,y,"CHARGE",s.charge,Mint);
    stat(256,y,"CREW",s.crew,Snow);
    stat(305,y,"SAFE",s.evacuated,Mint);
}

const char* terrainName(Surface surface) {
    switch(surface) {
        case Surface::Ridge: return "Wind ridge";
        case Surface::Beach: return "Tidal shelf";
        case Surface::Spring: return "Fresh spring";
        case Surface::Wreck: return "Wreckage";
        default: return "Dry shelf";
    }
}

void paintTile(const Outpost& s,int i,const Wiring& wiring,const Report& estimate,float t) {
    const int x=MapX+column(i)*TileW, y=MapY+row(i)*TileH;
    const auto ground=terrain(s,i);
    const auto unit=unitAt(s,i);
    const bool wet=flood(s,i,estimate.sky);
    auto c=ground==Surface::Ridge?RidgeInk:ground==Surface::Beach?rgb(0x356875):
           ground==Surface::Spring?rgb(0x326776):ground==Surface::Wreck?rgb(0x675454):Land;
    if((column(i)+row(i))%2) c=mix(c,DarkLand,.16f);
    if(wet) c=rgb(0x245e81);
    // Break up the snow shelf with wind-cut edges, drifts and exposed rock.
    const int seed=i*41%23;
    const bool land=ground!=Surface::Beach&&!wet;
    if(land) {
        c=mix(c,rgb(0xa7c7d7),.39f+seed*.009f);
        rect(x,y+2,TileW-1,TileH-1,mix(c,Deep,.57f));
        gradient(x,y,TileW-1,TileH-3,mix(c,Ice,.32f),c);
        for(int j=0;j<16;j++) {
            int xx=x+2+(seed*j+11*j)%27, yy=y+2+(j*7+seed)%20;
            stroke(xx,yy,xx+1+j%5,yy-1,.54f,mix(c,j%6?Snow:Deep,.18f));
        }
        line(x,y,x+TileW-3,y,mix(c,Snow,.63f));
        // The edge of the pack ice sticks out over the tide. Keep the
        // squares legible in the interior so each lot can still be tapped.
        if(row(i)==Rows-1 || terrain(s,i+Cols)==Surface::Beach) {
            for(int j=0;j<6;++j) {
                int left=x+j*6, high=y+21+(seed*7+j*13)%4;
                int low=y+24+(seed+j*j)%4;
                rect(left,high,6,low-high+1,mix(c,Deep,.2f+.08f*((j+seed)%5)));
                line(left,high,left+5,high-1,Ice);
                stroke(left+1,high+1,left+1,low,.8f,mix(c,Ice,.37f));
            }
        }
    } else {
        // The last row is usable shore. Empty water used to look like
        // the end of the board and hid the only places to put a pier.
        auto glint=mix(Deep,Ice,.31f+.08f*sinf(t*1.8f+i));
        for(int j=0;j<4;++j) {
            line(x+3+j*8,y+TileH-3,x+6+j*8,y+TileH-3,glint);
            dot(x+1,y+2+j*6,1,glint);
        }
        for(int k=0;k<7;k++) {
            float xx=x+3+(17*k+seed)%29, yy=y+6+(seed+k*5)%14;
            float swell=.76f*sinf(t*2.3f+xx*.28f);
            stroke(xx,yy+swell,xx+k%4+1,yy-1+swell,.88f,k%3?glint:Ice);
        }
    }
    const int cx=x+(TileW-2)/2,cy=y+TileH/2;
    const auto edge=mix(c,Deep,.31f);
    if(unit==Unit::Empty) {
        if(ground==Surface::Ridge) {
            for(int j=0;j<3;j++) {
                float peak=cx-9+j*9, h=y+3+(j==1?0:6)+((seed+j*7)%4), foot=y+19+(j%2)*3;
                float w=j==1?11.f:8.f;
                triangle({peak-w,foot},{peak,h},{peak+w,foot},rgb(0x4e7784));
                triangle({peak-3,foot},{peak,h},{peak+w,foot},rgb(0x244159));
                triangle({peak-w*.62f,h+(foot-h)*.62f},{peak,h},{peak+3,h+5},Snow);
                triangle({peak-1,h+3},{peak,h},{peak+5,h+8},Ice);
                stroke(peak+1,h+6,peak+4,foot-2,.66f,rgb(0x6596a7));
            }
        } else if(ground==Surface::Wreck) {
            // Half-buried ribs and the last two orange hold covers.
            Vec a={cx-10.f,cy+5.f}, z={cx+10.f,cy-4.f};
            stroke(a.x+2,a.y+2,z.x+1,z.y+2,8,edge);
            stroke(a.x,a.y,z.x,z.y,9,Deep);
            stroke(a.x,a.y,z.x,z.y,6,rgb(0xb34e2c));
            for(int n=-8;n<=8;n+=4) {
                float yy=cy-n*.45f;
                stroke(cx+n-1,yy-4,cx+n+2,yy+3,1.4f,n%8?Sand:rgb(0x633739));
            }
            stroke(cx-10,cy+1,cx-2,cy-3,1.4f,Snow);
            stroke(cx+7,cy-6,cx+6,cy-11,1.3f,Deep);
            dot(cx+6,cy-11,1,Clay);
        } else if(ground==Surface::Spring) {
            ellipse(cx,cy+2,12,6,edge);
            ellipse(cx,cy,12,6,Ice);
            ellipse(cx,cy+1,11,5,rgb(0x155672));
            ellipse(cx,cy+1,8,4,rgb(0x28a9bb));
            ellipse(cx,cy,4,2,rgb(0x106484));
            for(int n=0;n<3;n++) {
                float drift=fmodf(t*5+3.f*n,9.f);
                float left=cx-3+n*3+sinf(drift*.5f);
                fillEllipse(left,cy-drift,.9f,.78f,mix(Snow,c,drift*.09f));
            }
            stroke(cx-8,cy,cx-4,cy-2,1,Snow);
        } else if(ground==Surface::Beach) {
            const float drift=fmodf(i+t*6.f,5.f);
            stroke(x+5+drift,y+15.f,x+18+drift,y+15.f,.85f,mix(c,Ice,.28f));
            stroke(x+14-drift,y+19.f,x+29-drift,y+19.f,.85f,mix(c,Ice,.3f));
        } else {
            for(int j=0;j<3+seed%4;j++) {
                float sx=x+6+(j*13+seed)%24,sy=y+13+(seed+j*7)%10;
                float k=.54f+((j+seed)%5)*.14f;
                stroke(sx,sy,sx+5*k,sy-2*k,2.5f,edge);
                stroke(sx,sy-6*k,sx,sy,.96f,Deep);
                for(int n=0;n<3;n++) {
                    float h=sy-(2+n*3)*k,w=(5-n)*k;
                    triangle({sx-w,h},{sx+w,h},{sx,h-7*k},rgb(0x193a47));
                    triangle({sx-w,h},{sx,h-7*k},{sx+1,h-k},rgb(0x41706e));
                    triangle({sx-w*.92f,h-k},{sx,h-7*k},{sx+w*.34f,h-4*k},Snow);
                }
            }
        }
    }
    if(wiring.reached[i]) {
        const auto bus=mix(c,Mint,.48f);
        const float travel=fmodf(t*.85f,1.f);
        const int rightTile=i+1, below=i+Cols, leftTile=i-1, above=i-Cols;
        if(column(i)<Cols-1 && wiring.reached[rightTile]) {
            line(cx,cy,x+TileW-2,cy,bus);
            fillEllipse(cx+travel*(TileW-2-cx+x),cy+.5f,1.25f,.7f,Mint);
        }
        if(column(i)>0 && wiring.reached[leftTile]) line(x,cy,cx,cy,bus);
        if(row(i)<Rows-1 && wiring.reached[below]) {
            line(cx,cy,cx,y+TileH-2,bus);
            fillEllipse(cx+.5f,cy+travel*(TileH-2-cy+y),.7f,1.25f,Mint);
        }
        if(row(i)>0 && wiring.reached[above]) line(cx,y,cx,cy,bus);
    }
    if(unit!=Unit::Empty) {
        const auto status=estimate.issues[i];
        silhouette(unit,cx,cy,t,status==Issue::None);
        if(status!=Issue::None) dot(x+29,y+5,2,status==Issue::Shed?Dim:Clay);
    }
    if(i==colony.tile) {
        frame(x+1,y+1,TileW-4,TileH-4,Deep);
        frame(x,y,TileW-2,TileH-2,Snow);
        dot(x+4,y+4,2,Mint);
    }
}

void bottomButton(int x,int width,const char* caption,bool highlighted) {
    capsule(x,213,width,caption,highlighted?Mint:Raised,highlighted?Deep:Snow);
}

void drawMap(float time,bool touch,bool buttons=true) {
    const auto& s=colony.out;
    const auto weatherNow=weather(s);
    const auto wiring=route(s,weatherNow);
    auto preview=s;
    const auto estimate=settle(preview);
    landscape(3,time,int(weatherNow),s.site);
    header(s);

    char date[28];
    snprintf(date,sizeof(date),"DAY %02d / %02d",s.day,site(s).deadline);
    roundPanel(10,42,220,19,5,rgb(0x182e3b));
    text(17,46,date,Ice);
    for(int order=0;order<2;++order) {
        int x=111+order*12;
        frame(x,47,8,9,mix(Deep,Ice,.56f));
        if(order<s.orders) rect(x+2,49,4,5,Mint);
    }
    skyMark(weatherNow,158,51);
    text(169,46,skyName(weatherNow),skyTone(weatherNow));
    rect(0,201,Width,4,rgb(0x102934));
    for(int i=0;i<Cells;++i) paintTile(s,i,wiring,estimate,time);

    const int px=239,pw=151;
    // The landscape continues through the little window above today's report.
    rect(px,76,pw,124,rgb(0x132d39));
    text(px+12,51,site(s).name,Snow,textWidth(site(s).name,true)<pw-22);
    char state[40];
    snprintf(state,sizeof(state),"Signal %d/%d",s.signal,site(s).signals);
    text(px+12,80,state,Sand);
    bar(px+83,83,54,3,float(s.signal)/site(s).signals,Sand,Panel);
    snprintf(state,sizeof(state),"Safe %d/%d",s.evacuated,site(s).people-1);
    text(px+12,95,state,Mint);
    bar(px+83,98,54,3,float(s.evacuated)/(site(s).people-1),Mint,Panel);
    line(px+11,112,px+139,112,Raised);

    const int tile=colony.tile;
    const auto unit=unitAt(s,tile);
    if(unit==Unit::Empty) {
        text(px+12,121,terrainName(terrain(s,tile)),Snow);
        snprintf(state,sizeof(state),"%d work order%s",s.orders,s.orders==1?"":"s");
        text(px+12,139,state,Dim);
        if(estimate.sky==Sky::Surge && flood(s,tile,estimate.sky)) text(px+12,155,"Flooded lot",Clay);
        else if(terrain(s,tile)==Surface::Ridge) text(px+12,155,"Wind rotor site",Ice);
        else if(terrain(s,tile)==Surface::Wreck) text(px+12,155,"Salvage site",Sand);
        else if(terrain(s,tile)==Surface::Spring) text(px+12,155,"Fresh water",Mint);
        else if(terrain(s,tile)==Surface::Beach) text(px+12,155,"Pier or intake",Ice);
        else if(linked(s,tile,Unit::Hub,estimate)) text(px+12,155,"Heated lot",Sand);
    } else {
        text(px+12,121,blueprint(unit).name,Snow);
        text(px+12,139,estimate.issues[tile]==Issue::None?"Online":warning(estimate.issues[tile]),
             estimate.issues[tile]==Issue::None?Mint:Clay);
        if(canShed(unit)) {
            const int source=unit==Unit::Solar || unit==Unit::Turbine || unit==Unit::Cell;
            snprintf(state,sizeof(state),source?"Charge %d / %d":"Power %d / %d",source?s.charge:estimate.draw,
                     source?wiring.capacity:wiring.generation+s.charge);
            text(px+12,155,state,Dim);
        }
    }
    const bool notice=int32_t(colony.noticeUntil-colony.now)>0 && *colony.notice;
    if(notice) text(px+12,180,colony.notice,Mint);
    else if(s.stress) {
        snprintf(state,sizeof(state),"Crew strain %d / 3",s.stress);
        text(px+12,180,state,Clay);
    } else if(estimate.boarded>0) text(px+12,180,"Ferry ready",Mint);
    else if(s.signal==site(s).signals) text(px+12,180,"Signal locked",Sand);

    if(!notice&&!s.stress && !estimate.boarded && s.signal<site(s).signals) {
        snprintf(state,sizeof(state),"Food %+d  Water %+d",estimate.rations,estimate.water);
        text(px+9,180,state,estimate.rations<0||estimate.water<0?Sand:Mint);
    }
    if(buttons) {
        bottomButton(10,97,touch?"Forecast":"B  Forecast",false);
        bottomButton(116,111,unit==Unit::Hub?"Habitat":touch?"Workshop":"A  Workshop",false);
        bottomButton(239,151,touch?"End day":"Y  End day",true);
    }
}

void drawSites(float t,bool touch) {
    atlas(0,0,Width,Height,t,true);
    text(18,13,"Rimehaven",Snow,true);
    text(20,40,"EVACUATION CHART",Mint);
    for(int i=0;i<3;++i) {
        const auto& spec=Sites[i];
        const bool active=i==colony.selection;
        const bool unlocked=i<=maxSite();
        const int y=65+43*i;
        roundPanel(16,y,368,37,8,active?mix(spec.color,Deep,.70f):Deep);
        if(active) frame(16,y,368,37,spec.color);
        dot(28,y+19,3,unlocked?spec.color:Dim);
        text(38,y+6,spec.name,unlocked?Snow:Dim,true);
        text(214,y+6,spec.subtitle,Dim);
        if(!unlocked) text(214,y+20,"Locked",Dim);
        else if(colony.completed&(1<<i)) text(214,y+20,"Evacuated",Mint);
        else if(colony.haveSaved && colony.saved.site==i) text(214,y+20,"Run saved",Mint);
    }
    bottomButton(16,85,touch?"Back":"B  Back",false);
    const bool selectedSaved=colony.haveSaved && colony.saved.site==colony.selection;
    if(selectedSaved) bottomButton(109,135,touch?"Restart run":"Y  Restart run",false);
    else if(colony.haveSaved) bottomButton(109,135,touch?"Continue saved":"X  Continue saved",false);
    bottomButton(270,114,selectedSaved?"Continue":touch?"Deploy":"A  Deploy",true);
}

void modal(int x,int y,int w,int h,const char* title) {
    roundPanel(x+2,y+3,w,h,10,rgb(0x0b1e2a));
    roundPanel(x,y,w,h,10,rgb(0x173444));
    frame(x+5,y+5,w-10,h-10,rgb(0x50747c));
    text(x+14,y+12,title,Snow,true);
}

void drawWorkshop(float t,bool touch) {
    const auto unit=unitAt(colony.out,colony.tile);
    modal(11,42,378,164,unit==Unit::Empty?"Workshop":blueprint(unit).name);
    if(unit==Unit::Empty) {
        char available[40];
        snprintf(available,sizeof(available),"%d alloy    %d order%s",colony.out.alloy,colony.out.orders,colony.out.orders==1?"":"s");
        right(374,58,available,Sand);
        Unit options[10]{};
        const int count=buildOptions(options);
        for(int i=0;i<count;++i) {
            const int x=23+(i%2)*179,y=81+(i/2)*28;
            const auto selected=options[i];
            const bool afford=blueprint(selected).cost<=colony.out.alloy && colony.out.orders>0;
            roundPanel(x,y,173,23,5,i==colony.option?mix(Mint,Panel,.62f):Panel);
            silhouette(selected,x+14,y+12,t,afford);
            char cost[8];
            snprintf(cost,sizeof(cost),"%d",blueprint(selected).cost);
            text(x+27,y+6,blueprint(selected).name,afford?Snow:Dim);
            right(x+163,y+6,cost,afford?Sand:Clay);
        }
        text(27,170,blueprint(options[colony.option]).description,Ice);
        const bool alert=int32_t(colony.noticeUntil-colony.now)>0 && *colony.notice;
        if(alert) text(27,185,colony.notice,Clay);
        else {
            // Forecast the highlighted blueprint without spending a work order.
            auto test=colony.out;
            test.buildings[colony.tile]=int(options[colony.option]);
            const auto report=settle(test);
            const auto issue=report.issues[colony.tile];
            char label[60];
            snprintf(label,sizeof(label),"Food %+d    Water %+d    Charge %+d",report.rations,report.water,report.drained);
            text(27,185,issue==Issue::None?label:warning(issue),issue==Issue::None?Mint:Clay);
        }
    } else {
        const auto& plan=blueprint(unit);
        silhouette(unit,48,97,t,!colony.out.shed[colony.tile]);
        text(79,86,plan.description,Ice);
        if(canShed(unit)) {
            capsule(81,117,122,colony.out.shed[colony.tile]?"Power on":"Power off",Mint,Deep);
        }
        if(unit!=Unit::Hub) {
            char scrap[25];
            snprintf(scrap,sizeof(scrap),"Salvage +%d alloy",plan.cost/2);
            capsule(218,117,138,scrap,Raised,Snow);
        }
        if(int32_t(colony.noticeUntil-colony.now)>0 && *colony.notice) text(80,151,colony.notice,Clay);
    }
    bottomButton(12,104,touch?"Close":"B  Close",false);
}

void drawForecast(bool touch) {
    modal(18,45,364,151,"Coastal forecast");
    auto estimate=colony.out;
    for(int n=0;n<4;++n) {
        const int x=31+n*86;
        const auto sky=weather(colony.out,n);
        const int day=colony.out.day+n;
        roundPanel(x,82,78,80,6,n==0?rgb(0x29495a):Panel);
        if(day>site(estimate).deadline) {
            centered(x+39,115,"Closed",Dim);
            continue;
        }
        char value[22];
        snprintf(value,sizeof(value),"Day %d",day);
        centered(x+39,88,value,Snow);
        skyMark(sky,x+39,114);
        centered(x+39,132,skyName(sky),skyTone(sky));
        const auto w=route(estimate,sky);
        snprintf(value,sizeof(value),"%d power",w.generation);
        centered(x+39,145,value,Dim);
    }
    text(31,175,"Same network each day",Dim);
    bottomButton(12,104,touch?"Back":"B  Back",false);
}

void vessel(int x,int y,uint16_t tone) {
    triangle({float(x-23),float(y)},{float(x+24),float(y)},{float(x+13),float(y+9)},tone);
    rect(x-15,y-7,22,7,tone);
    rect(x-7,y-12,5,5,Mint);
    rect(x+1,y-3,4,2,Deep);
    line(x-21,y+11,x+12,y+11,Mint);
}

void drawDebrief(float t,bool touch) {
    const auto& report=colony.yesterday;
    const auto& run=colony.out;
    atlas(0,0,Width,Height,t,true);
    modal(24,34,352,170,report.boarded?"Ferry away":"Dawn report");
    const int y=73;
    const char* labels[]={"ALLOY","RATIONS","WATER","CHARGE"};
    const int amounts[]={run.alloy,run.ration,run.water,run.charge};
    const int changes[]={report.alloy,report.rations,report.water,report.drained};
    const uint16_t colors[]={Clay,Sand,Ice,Mint};
    for(int n=0;n<4;++n) stat(41+n*81,y,labels[n],amounts[n],colors[n],changes[n]);
    char body[64];
    if(report.boarded) {
        snprintf(body,sizeof(body),"%d aboard   |   %d safe",report.boarded,run.evacuated);
        text(44,128,body,Mint);
        vessel(267+pixel((1.3f-colony.dockPulse)*38),135,Snow);
    } else {
        snprintf(body,sizeof(body),"%d generated   |   %d drawn",report.production,report.draw);
        text(44,123,body,Ice);
    }
    if(report.lost) text(44,151,"Crew lost to exposure",Clay);
    else if(!report.fed || !report.drinking) text(44,151,"Rationing in effect",Clay);
    else if(!report.thawed) text(44,151,"Heating failed",Clay);
    else if(run.signal>0) {
        snprintf(body,sizeof(body),"Relay signal %d/%d",run.signal,site(run).signals);
        text(44,151,body,Sand);
    }
    bottomButton(234,142,touch?"Continue":"A  Continue",true);
}

void drawResult(float time,bool touch) {
    atlas(0,0,Width,Height,time,true);
    modal(23,44,354,149,colony.won?"Passage secured":"Winter closes in");
    text(42,82,site(colony.out).name,Dim);
    char figure[24];
    snprintf(figure,sizeof(figure),"%d rescued",colony.out.evacuated);
    text(42,104,figure,colony.won?Mint:Clay,true);
    const int need=site(colony.out).people-1;
    bar(44,140,135,6,colony.out.evacuated/float(need),Mint,Raised);
    if(colony.won) {
        vessel(282+pixel(sinf(time*.6f)*6),125,Snow);
        const char* next=colony.out.site<2?"Next site ready":"All sites secured";
        text(43,160,next,Ice);
    } else text(43,160,"Ferry season ended",Clay);
    bottomButton(15,108,touch?"Sites":"B  Sites",false);
    bottomButton(234,145,colony.won?(touch?"Next site":"A  Next site"):(touch?"Retry":"A  Retry"),true);
}

void showSites() {
    colony.screen=Screen::Sites;
    colony.selection=min(maxSite(),int(colony.out.site)+int(colony.won));
    colony.horizontal.clear();
    colony.vertical.clear();
}

void updateSites(const Input& input,uint32_t now) {
    const int movement=colony.vertical.step(input.ly,now);
    colony.selection=max(0,min(2,int(colony.selection)+movement));
    if(tap(input,16,65,368,123)) {
        const int local=input.ty-65;
        if(local%43<37) colony.selection=local/43;
    }
    const bool selectedSaved=colony.haveSaved && colony.saved.site==colony.selection;
    if(selectedSaved && (press(input,Y)||tap(input,109,208,135,32))) {
        colony.screen=Screen::Restart;
        return;
    }
    if((press(input,X)||(!selectedSaved && tap(input,109,208,135,32))) && colony.haveSaved) {
        resume();
        return;
    }
    if(!(press(input,A)||tap(input,270,208,114,32))) return;
    if(colony.selection>maxSite()) return;
    if(colony.haveSaved && colony.saved.site==colony.selection) resume();
    else beginSite(colony.selection);
}

void updateMap(const Input& input,uint32_t now) {
    moveCursor(colony.horizontal.step(input.lx,now),colony.vertical.step(input.ly,now));
    if(tap(input,MapX,MapY,TileW*Cols,TileH*Rows)) {
        const int other=coordinate((input.tx-MapX)/TileW,(input.ty-MapY)/TileH);
        if(other==colony.tile) {
            openWorkshop();
            return;
        }
        colony.tile=other;
        colony.notice="";
    }
    if(press(input,A)||tap(input,116,208,111,32)) openWorkshop();
    else if(press(input,B)||tap(input,10,208,97,32)) colony.screen=Screen::Forecast;
    else if(press(input,X)) toggle();
    else if(press(input,Y)||tap(input,239,208,151,32)) nextDay();
}

void updateWorkshop(const Input& input,uint32_t now) {
    if(press(input,B)||tap(input,12,208,104,32)) {
        colony.screen=Screen::Map;
        colony.notice="";
        return;
    }
    if(unitAt(colony.out,colony.tile)!=Unit::Empty) {
        if(press(input,X)||tap(input,81,114,122,29)) toggle();
        else if(press(input,Y)||tap(input,218,114,138,29)) salvage();
        return;
    }
    Unit options[10]{};
    const int count=buildOptions(options);
    const int dx=colony.horizontal.step(input.lx,now),dy=colony.vertical.step(input.ly,now);
    const int col=max(0,min(1,int(colony.option%2)+dx));
    const int row=max(0,min((count-1)/2,int(colony.option/2)+dy));
    colony.option=min(count-1,2*row+col);
    if(tap(input,23,81,352,3*28)) {
        const int pos=((input.ty-81)/28)*2+(input.tx-23)/179;
        if((input.ty-81)%28>=23||(input.tx-23)%179>=173) return;
        if(pos>=count) return;
        if(pos!=colony.option) {
            colony.option=pos;
            return;
        }
        build(options[pos]);
    } else if(press(input,A)) build(options[colony.option]);
}

} // namespace

void start() {
    colony={};
    const uint32_t progress=deckRead("g3Relays");
    colony.completed=progress<=7 && (progress==0||progress==1||progress==3||progress==7)?progress:0;
    if(deckReadBytes("g3Outpost",&colony.saved,sizeof(colony.saved)) && validSave(colony.saved) &&
       colony.saved.site<=maxSite()) {
        colony.haveSaved=true;
        colony.selection=colony.saved.site;
    } else colony.selection=maxSite();
}

// Start at the saved or first unlocked location when opened from the web.
void playNow() {
    if(colony.haveSaved) resume();
    else beginSite(colony.selection);
}

void update(const Input& input,float dt,uint32_t now) {
    colony.now=now;
    colony.dockPulse=max(0.f,colony.dockPulse-dt);
    switch(colony.screen) {
        case Screen::Sites: updateSites(input,now); return;
        case Screen::Map: updateMap(input,now); return;
        case Screen::Workshop: updateWorkshop(input,now); return;
        case Screen::Forecast:
            if(press(input,B)||press(input,A)||tap(input,12,208,104,32)) colony.screen=Screen::Map;
            return;
        case Screen::Debrief:
            if(press(input,A)||press(input,Y)||tap(input,234,208,142,32)) colony.screen=Screen::Map;
            return;
        case Screen::Result:
            if(press(input,B)||tap(input,15,208,108,32)) showSites();
            else if(press(input,A)||tap(input,234,208,145,32)) {
                if(colony.won) showSites();
                else beginSite(colony.out.site);
            }
            return;
        case Screen::Restart:
            if(press(input,B)||tap(input,54,147,122,38)) colony.screen=Screen::Sites;
            else if(press(input,A)||tap(input,211,147,144,38)) beginSite(colony.saved.site);
            return;
    }
}

void draw(float time,bool touch) {
    switch(colony.screen) {
        case Screen::Sites: drawSites(time,touch); return;
        case Screen::Map: drawMap(time,touch); return;
        case Screen::Workshop: drawMap(time,touch,false); drawWorkshop(time,touch); return;
        case Screen::Forecast: drawMap(time,touch,false); drawForecast(touch); return;
        case Screen::Debrief: drawDebrief(time,touch); return;
        case Screen::Result: drawResult(time,touch); return;
        case Screen::Restart:
            atlas(0,0,Width,Height,time,true);
            modal(30,67,340,119,"Restart this run?");
            text(48,112,"The current outpost will be reset.",Dim);
            capsule(54,149,122,touch?"Cancel":"B  Cancel",Mint,Deep);
            capsule(211,149,144,touch?"Restart":"A  Restart",Raised,Snow);
            return;
    }
}

void art(int x,int y,int w,int h,float time,bool wide) { atlas(x,y,w,h,time,wide); }

bool backRequested(const Input& input) {
    return colony.screen==Screen::Sites && (press(input,B)||tap(input,16,208,85,32));
}

uint32_t record() {
    const uint32_t progress=deckRead("g3Relays");
    return progress==7?3:progress==3?2:progress==1?1:0;
}

const char* recordLabel() { return "Sites evacuated"; }

const char* controls() { return "Arrows survey, Z workshop, X forecast, C power, V end day. Put a greenhouse beside a pump to save water or near the habitat to save heat during frost."; }

} // namespace game3
