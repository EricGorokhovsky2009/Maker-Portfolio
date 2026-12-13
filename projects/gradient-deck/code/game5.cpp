#include "studio.h"

namespace game5 {

extern const deck::GameInfo Info={
    "Glass Meridian","Optical engineering",
    "Restore a lighthouse chain by engineering the color and timing of its light.",
    rgb(0xf5b281)
};

namespace {
using namespace deck;

constexpr int Columns=10, Rows=6, Cells=Columns*Rows;
constexpr int BoardX=13, BoardY=43, Pitch=30;
constexpr int MissionCount=12;
constexpr int PhaseCount=2;
constexpr int RayCapacity=Cells*4*3;
constexpr int UndoCapacity=128;

enum class Part : uint8_t { Air, Wall, Lamp, Mirror, Splitter, Converter, Filter, Combiner, Gate, Receiver };
enum class Screen : uint8_t { Chart, Bench, Aligned, Restored };
enum Dir : uint8_t { North, East, South, West };

constexpr int dx[]={0,1,0,-1};
constexpr int dy[]={-1,0,1,0};

struct Tile {
    Part part;
    uint8_t angle, bands;
};
struct Placement {
    uint8_t x,y;
    Tile tile;
};
struct Stage {
    const char* name;
    const char* brief;
    const Placement* placements;
    uint8_t placementCount;
    bool alternating;
};

constexpr Placement stage1[]={
    {0,1,{Part::Lamp,1,1}},{4,1,{Part::Mirror,0,0}},{4,4,{Part::Mirror,0,0}},{7,4,{Part::Mirror,1,0}},
    {7,1,{Part::Receiver,0,1}},{2,3,{Part::Mirror,1,0}},{5,3,{Part::Mirror,0,0}},{1,4,{Part::Wall,0,0}},
    {6,3,{Part::Wall,0,0}},{9,2,{Part::Wall,0,0}},
};
constexpr Placement stage2[]={
    {0,2,{Part::Lamp,1,1}},{6,0,{Part::Lamp,2,4}},{6,5,{Part::Lamp,0,2}},{4,2,{Part::Mirror,0,0}},
    {4,3,{Part::Mirror,0,0}},{6,3,{Part::Combiner,2,0}},{6,4,{Part::Filter,0,2}},{9,3,{Part::Receiver,0,5}},
    {2,4,{Part::Mirror,1,0}},{3,1,{Part::Wall,0,0}},{8,2,{Part::Wall,0,0}},{8,4,{Part::Wall,0,0}},
};
constexpr Placement stage3[]={
    {0,2,{Part::Lamp,1,1}},{4,2,{Part::Splitter,2,0}},{4,4,{Part::Mirror,0,0}},{6,4,{Part::Filter,1,1}},
    {9,2,{Part::Receiver,0,1}},{9,4,{Part::Receiver,0,1}},{6,1,{Part::Mirror,1,0}},{2,3,{Part::Wall,0,0}},
    {7,3,{Part::Wall,0,0}},{8,1,{Part::Wall,0,0}},{3,5,{Part::Wall,0,0}},
};
constexpr Placement stage4[]={
    {0,3,{Part::Lamp,1,1}},{3,3,{Part::Converter,3,0}},{5,3,{Part::Splitter,1,0}},{9,3,{Part::Receiver,0,2}},
    {5,4,{Part::Converter,0,0}},{5,5,{Part::Mirror,0,0}},{9,5,{Part::Receiver,0,4}},{2,1,{Part::Converter,2,0}},
    {4,1,{Part::Wall,0,0}},{6,2,{Part::Wall,0,0}},{7,4,{Part::Wall,0,0}},{2,5,{Part::Wall,0,0}},
};
constexpr Placement stage5[]={
    {0,1,{Part::Lamp,1,1}},{3,1,{Part::Mirror,1,0}},{3,3,{Part::Gate,3,0}},{6,2,{Part::Gate,3,0}},
    {7,2,{Part::Converter,0,0}},{8,2,{Part::Mirror,0,0}},{8,5,{Part::Receiver,0,2}},{2,4,{Part::Mirror,1,0}},
    {5,0,{Part::Wall,0,0}},{5,1,{Part::Wall,0,0}},{5,2,{Part::Wall,0,0}},{5,3,{Part::Wall,0,0}},
    {5,4,{Part::Wall,0,0}},{5,5,{Part::Wall,0,0}},
};
constexpr Placement stage6[]={
    {0,2,{Part::Lamp,1,1}},{3,0,{Part::Lamp,2,2}},{3,2,{Part::Combiner,3,0}},{5,2,{Part::Splitter,0,0}},
    {9,2,{Part::Receiver,0,3}},{5,3,{Part::Filter,0,2}},{5,4,{Part::Mirror,0,0}},{7,4,{Part::Converter,2,0}},
    {9,4,{Part::Receiver,0,4}},{2,4,{Part::Mirror,0,0}},{4,0,{Part::Wall,0,0}},{7,1,{Part::Wall,0,0}},
    {3,3,{Part::Wall,0,0}},{8,3,{Part::Wall,0,0}},
};
constexpr Placement stage7[]={
    {0,2,{Part::Lamp,1,1}},{4,0,{Part::Lamp,2,4}},{4,2,{Part::Combiner,0,0}},{6,2,{Part::Splitter,2,0}},
    {9,2,{Part::Receiver,0,5}},{6,3,{Part::Filter,1,1}},{6,4,{Part::Splitter,3,0}},{6,5,{Part::Receiver,0,1}},
    {4,4,{Part::Converter,2,0}},{2,4,{Part::Mirror,1,0}},{2,0,{Part::Receiver,0,2}},{7,4,{Part::Mirror,0,0}},
    {1,1,{Part::Wall,0,0}},{3,3,{Part::Wall,0,0}},{8,4,{Part::Wall,0,0}},{3,5,{Part::Wall,0,0}},
};
constexpr Placement stage8[]={
    {0,1,{Part::Lamp,1,1}},{2,1,{Part::Splitter,0,0}},{2,4,{Part::Gate,3,0}},{5,5,{Part::Gate,1,0}},
    {6,5,{Part::Converter,0,0}},{8,5,{Part::Mirror,1,0}},{8,3,{Part::Receiver,0,2}},{0,4,{Part::Lamp,1,4}},
    {1,4,{Part::Mirror,0,0}},{1,2,{Part::Gate,2,1}},{7,4,{Part::Gate,3,1}},{7,1,{Part::Combiner,2,0}},
    {9,1,{Part::Receiver,0,5}},{4,0,{Part::Lamp,2,2}},{4,1,{Part::Filter,0,1}},{5,2,{Part::Wall,0,0}},
    {5,3,{Part::Wall,0,0}},{5,4,{Part::Wall,0,0}},{5,0,{Part::Wall,0,0}},{9,5,{Part::Wall,0,0}},
};
constexpr Placement stage9[]={
    {0,1,{Part::Lamp,1,1}},{3,1,{Part::Splitter,2,0}},{3,2,{Part::Filter,0,1}},{3,4,{Part::Gate,1,0}},
    {6,5,{Part::Gate,2,0}},{7,5,{Part::Converter,3,0}},{8,5,{Part::Mirror,1,0}},{8,4,{Part::Filter,0,2}},
    {8,3,{Part::Receiver,0,2}},{0,4,{Part::Lamp,1,4}},{2,4,{Part::Splitter,2,0}},{2,5,{Part::Mirror,0,0}},
    {4,5,{Part::Converter,1,0}},{5,5,{Part::Receiver,0,1}},{0,3,{Part::Lamp,1,2}},{1,3,{Part::Converter,0,0}},
    {4,3,{Part::Mirror,1,0}},{4,2,{Part::Gate,0,1}},{7,4,{Part::Gate,3,1}},{7,1,{Part::Combiner,2,0}},
    {9,1,{Part::Receiver,0,5}},{5,2,{Part::Wall,0,0}},{5,3,{Part::Wall,0,0}},{5,4,{Part::Wall,0,0}},
    {9,4,{Part::Wall,0,0}},{3,0,{Part::Wall,0,0}},
};
constexpr Placement stage10[]={
    {0,1,{Part::Lamp,1,33}},{4,1,{Part::Splitter,1,0}},{9,1,{Part::Receiver,0,33}},{4,2,{Part::Gate,3,0}},
    {6,4,{Part::Gate,3,0}},{7,4,{Part::Converter,0,0}},{8,4,{Part::Mirror,1,0}},{8,5,{Part::Receiver,0,10}},
    {2,4,{Part::Mirror,1,0}},{5,2,{Part::Wall,0,0}},{5,3,{Part::Wall,0,0}},{5,4,{Part::Wall,0,0}},
    {5,5,{Part::Wall,0,0}},{6,2,{Part::Wall,0,0}},{7,2,{Part::Wall,0,0}},
};
constexpr Placement stage11[]={
    {0,2,{Part::Lamp,1,9}},{3,0,{Part::Lamp,2,34}},{3,2,{Part::Combiner,2,0}},{5,2,{Part::Splitter,3,0}},
    {9,2,{Part::Receiver,0,43}},{5,3,{Part::Filter,0,2}},{5,4,{Part::Mirror,0,0}},{7,4,{Part::Converter,0,0}},
    {9,4,{Part::Receiver,0,4}},{2,4,{Part::Mirror,0,0}},{8,1,{Part::Converter,2,0}},{4,0,{Part::Wall,0,0}},
    {7,1,{Part::Wall,0,0}},{3,3,{Part::Wall,0,0}},{8,3,{Part::Wall,0,0}},
};
constexpr Placement stage12[]={
    {0,1,{Part::Lamp,1,33}},{3,1,{Part::Splitter,2,0}},{3,2,{Part::Filter,1,5}},{3,4,{Part::Gate,1,0}},
    {6,5,{Part::Gate,1,0}},{7,5,{Part::Converter,3,0}},{8,5,{Part::Mirror,1,0}},{8,4,{Part::Filter,1,3}},
    {8,3,{Part::Receiver,0,10}},{0,4,{Part::Lamp,1,20}},{2,4,{Part::Splitter,2,0}},{2,5,{Part::Mirror,0,0}},
    {4,5,{Part::Converter,0,0}},{5,5,{Part::Receiver,0,33}},{0,3,{Part::Lamp,1,10}},{1,3,{Part::Converter,0,0}},
    {4,3,{Part::Mirror,1,0}},{4,2,{Part::Gate,2,1}},{7,4,{Part::Gate,3,1}},{7,1,{Part::Combiner,1,0}},
    {9,1,{Part::Receiver,0,53}},{5,2,{Part::Wall,0,0}},{5,3,{Part::Wall,0,0}},{5,4,{Part::Wall,0,0}},
    {9,4,{Part::Wall,0,0}},{3,0,{Part::Wall,0,0}},
};

constexpr Stage stages[MissionCount]={
    {"First Bearing","Mirrors turn the light.",stage1,uint8_t(sizeof(stage1)/sizeof(Placement)),false},
    {"Two into One","Merge red and blue. Keep green out.",stage2,uint8_t(sizeof(stage2)/sizeof(Placement)),false},
    {"The Fork","A splitter feeds two branches.",stage3,uint8_t(sizeof(stage3)/sizeof(Placement)),false},
    {"Chromaforge","Converters cycle red, green, blue.",stage4,uint8_t(sizeof(stage4)/sizeof(Placement)),false},
    {"Blind Passage","Matched gates bridge the bulkhead.",stage5,uint8_t(sizeof(stage5)/sizeof(Placement)),false},
    {"Selective Light","A filter removes the unwanted band.",stage6,uint8_t(sizeof(stage6)/sizeof(Placement)),false},
    {"Three Currents","Find a clean band for each receiver.",stage7,uint8_t(sizeof(stage7)/sizeof(Placement)),false},
    {"Crossfeed","Balance both gate pairs.",stage8,uint8_t(sizeof(stage8)/sizeof(Placement)),false},
    {"Solstice Array","Restore every branch of the array.",stage9,uint8_t(sizeof(stage9)/sizeof(Placement)),false},
    {"Daybreak Relays","Align the sun and dusk pulses.",stage10,uint8_t(sizeof(stage10)/sizeof(Placement)),true},
    {"Twin Aperture","An unlit receiver can be correct.",stage11,uint8_t(sizeof(stage11)/sizeof(Placement)),true},
    {"Meridian Heart","Synchronize all three receivers.",stage12,uint8_t(sizeof(stage12)/sizeof(Placement)),true},
};

constexpr uint32_t AllMissions=(1u<<MissionCount)-1;
constexpr uint16_t Rose=rgb(0xec838a), Mint=rgb(0x73e8bc), Blue=rgb(0x84a9ff);
constexpr uint16_t Brass=rgb(0xf5b281), Cream=rgb(0xffeee1);
constexpr uint16_t Plum=rgb(0x302235), Deep=rgb(0x170f22);
constexpr uint16_t Spectra[]={rgb(0x3b364d), Rose, Mint, rgb(0xffd17b), Blue,
                              rgb(0xe6a2ff), rgb(0x82e7f1), rgb(0xfff0c5)};

struct BeamField {
    uint8_t enter[Cells][4]={};
    uint8_t leave[Cells][4]={};
    uint8_t seen[Cells]={};
    uint8_t matched=0;
};

struct Ray {
    uint8_t cell, travel, color;
};
struct Undo {
    uint8_t cell, angle;
    int8_t other=-1;
    uint8_t otherAngle=0;
};
struct Draft {
    uint16_t signature, turns;
    uint8_t stage;
    uint8_t rotations[Cells];
};

struct Model {
    Tile tiles[Cells]={};
    BeamField fields[PhaseCount]={};
    Undo undo[UndoCapacity]={};
    uint8_t receivers[3]={};
    int8_t peers[Cells]={};
    Repeat horizontal, vertical;
    Screen screen=Screen::Chart;
    int level=0, highlighted=0, cursor=0, pulse=0;
    int receiverCount=0, undoCount=0, undoEnd=0;
    uint32_t restored=0;
    uint16_t best[MissionCount]={};
    int turns=0, pinned=-1;
    bool hasBench=false, choosingPair=false;
    float flash=0.f;
} game;

constexpr int indexOf(int x,int y) { return y*Columns+x; }
int adjacent(int index,int direction) {
    const int x=index%Columns+dx[direction], y=index/Columns+dy[direction];
    return x>=0 && x<Columns && y>=0 && y<Rows ? indexOf(x,y) : -1;
}

constexpr int orientations(Part part) {
    switch(part) {
        case Part::Mirror:
        case Part::Filter: return 2;
        case Part::Gate:
        case Part::Converter:
        case Part::Splitter:
        case Part::Combiner: return 4;
        default: return 1;
    }
}

uint32_t sanitizedProgress(uint32_t saved) {
    saved&=AllMissions;
    return saved&~(saved+1);
}

uint32_t completedCount(uint32_t bits) {
    uint32_t count=0;
    for(;bits;bits>>=1) count+=bits&1u;
    return count;
}

int available(uint32_t restored) {
    int result=0;
    while(result+1<MissionCount && (restored&(1u<<result))) ++result;
    return result;
}

int phaseTotal() { return stages[game.level].alternating?2:1; }
uint8_t bandsFor(const Tile& tile,int phase) {
    return (tile.bands>>(3*phase))&7;
}

void populate(int level) {
    game.level=level;
    game.receiverCount=0;
    for(auto& tile:game.tiles) tile={};
    for(auto& mate:game.peers) mate=-1;
    int firstGate[2]={-1,-1};
    const auto& stage=stages[level];
    for(int i=0;i<stage.placementCount;++i) {
        const auto& placed=stage.placements[i];
        const int cell=indexOf(placed.x,placed.y);
        game.tiles[cell]=placed.tile;
        if(placed.tile.part==Part::Receiver) game.receivers[game.receiverCount++]=cell;
        if(placed.tile.part!=Part::Gate) continue;
        const int group=placed.tile.bands;
        if(firstGate[group]<0) firstGate[group]=cell;
        else {
            game.peers[cell]=firstGate[group];
            game.peers[firstGate[group]]=cell;
        }
    }
}

// Each (cell, travel direction, color) can enter once. Loops, paths that merge,
// and splitters can never grow the worklist beyond the fixed optical state space.
// A preview follows the very same paths as a committed turn. Both
// angles are virtual here, so hovering never edits the puzzle or its undo list.
int angleAfter(int cell,int forward,int backward) {
    const auto& tile=game.tiles[cell];
    if(cell!=forward&&cell!=backward) return tile.angle;
    const int count=orientations(tile.part);
    return (tile.angle+count+(cell==forward?1:-1))%count;
}
void trace(int phase,BeamField& field,int forward=-1,int backward=-1) {
    field={};
    Ray rays[RayCapacity];
    int head=0, tail=0;
    auto send=[&](int cell,int direction,uint8_t color) {
        if(!color) return;
        field.leave[cell][direction]|=color;
        const int neighbor=adjacent(cell,direction);
        if(neighbor<0 || game.tiles[neighbor].part==Part::Wall) return;
        auto& entered=field.enter[neighbor][direction];
        if(entered&color) return;
        entered|=color;
        rays[tail++]={uint8_t(neighbor),uint8_t(direction),color};
    };

    for(int cell=0;cell<Cells;++cell) {
        const auto& tile=game.tiles[cell];
        if(tile.part!=Part::Lamp) continue;
        const auto bands=bandsFor(tile,phase);
        for(uint8_t color:{uint8_t(1),uint8_t(2),uint8_t(4)}) {
            if(color&bands) send(cell,tile.angle,color);
        }
    }

    while(head<tail) {
        const auto ray=rays[head++];
        const auto& tile=game.tiles[ray.cell];
        const auto travel=ray.travel;
        const int angle=angleAfter(ray.cell,forward,backward);
        switch(tile.part) {
            case Part::Air:
                send(ray.cell,travel,ray.color);
                break;
            case Part::Mirror:
                send(ray.cell,travel^(1+2*angle),ray.color);
                break;
            case Part::Splitter:
                if(travel==angle) {
                    send(ray.cell,travel,ray.color);
                    send(ray.cell,(travel+1)%4,ray.color);
                }
                break;
            case Part::Converter:
                if(travel==angle) {
                    send(ray.cell,travel,ray.color==4?1:ray.color<<1);
                }
                break;
            case Part::Filter:
                if(travel%2==angle && (ray.color&tile.bands)) send(ray.cell,travel,ray.color);
                break;
            case Part::Combiner:
                if(travel!=(angle+2)%4) send(ray.cell,angle,ray.color);
                break;
            case Part::Gate:
                if(travel==angle && game.peers[ray.cell]>=0) {
                    const int mate=game.peers[ray.cell];
                    send(mate,angleAfter(mate,forward,backward),ray.color);
                }
                break;
            case Part::Receiver:
                field.seen[ray.cell]|=ray.color;
                break;
            default: break;
        }
    }

    for(int i=0;i<game.receiverCount;++i) {
        const auto cell=game.receivers[i];
        if(field.seen[cell]==bandsFor(game.tiles[cell],phase)) ++field.matched;
    }
}

uint16_t readBest(int level) {
    char keyName[12];
    snprintf(keyName,sizeof(keyName),"g5best%02d",level+1);
    const auto value=deckRead(keyName);
    return value<=9999?uint16_t(value):0;
}

void recordBest() {
    auto& best=game.best[game.level];
    if(game.turns<=0 || (best && game.turns>=best)) return;
    best=game.turns;
    char keyName[12];
    snprintf(keyName,sizeof(keyName),"g5best%02d",game.level+1);
    deckWrite(keyName,best);
}

void refresh(bool complete) {
    for(int phase=0;phase<phaseTotal();++phase) trace(phase,game.fields[phase]);
    if(!complete) return;
    for(int phase=0;phase<phaseTotal();++phase) {
        if(game.fields[phase].matched!=game.receiverCount) return;
    }
    game.screen=Screen::Aligned;
    cue("aligned");
    game.flash=1.f;
    const uint32_t stageBit=1u<<game.level;
    if(!(game.restored&stageBit)) {
        game.restored|=stageBit;
        deckWrite("g5solved",game.restored);
    }
    recordBest();
    Draft empty={};
    deckWriteBytes("g5draft",&empty,sizeof(empty));
}

int firstTool() {
    for(int cell=0;cell<Cells;++cell) {
        if(orientations(game.tiles[cell].part)>1) return cell;
    }
    return 0;
}

void retainDraft() {
    Draft saved={};
    if(game.hasBench && game.screen==Screen::Bench && game.turns>0) {
        saved.signature=0x614d;
        saved.stage=game.level;
        saved.turns=game.turns;
        for(int i=0;i<Cells;++i) saved.rotations[i]=game.tiles[i].angle;
    }
    deckWriteBytes("g5draft",&saved,sizeof(saved));
}

void readDraft() {
    Draft draft={};
    if(!deckReadBytes("g5draft",&draft,sizeof(draft))) return;
    if(draft.signature!=0x614d || draft.turns==0 || draft.turns>9999 ||
       draft.stage>=MissionCount || draft.stage>available(game.restored)) return;
    populate(draft.stage);
    for(int i=0;i<Cells;++i) {
        const auto& tile=game.tiles[i];
        const int count=orientations(tile.part);
        if(count==1 ? draft.rotations[i]!=tile.angle : draft.rotations[i]>=count) return;
    }
    for(int i=0;i<Cells;++i) game.tiles[i].angle=draft.rotations[i];
    game.hasBench=true;
    game.highlighted=game.level;
    game.cursor=firstTool();
    game.turns=draft.turns;
    refresh(false);
}

void openBench(int level,bool resume) {
    game.choosingPair=false;
    game.pinned=-1;
    if(!resume) {
        populate(level);
        game.turns=game.undoCount=game.undoEnd=0;
        game.cursor=firstTool();
        game.pulse=0;
        game.hasBench=true;
        refresh(false);
    }
    game.screen=Screen::Bench;
    game.horizontal.clear();
    game.vertical.clear();
}

void chart() {
    if(game.screen==Screen::Bench) retainDraft();
    game.screen=Screen::Chart;
    game.highlighted=game.level;
    game.horizontal.clear();
    game.vertical.clear();
}

void turn(int cell) {
    auto& tile=game.tiles[cell];
    const int count=orientations(tile.part);
    if(count==1) return;
    // Pin one optic and turn another to gear the two together for one
    // move. Record both positions so a single undo restores both beams.
    Undo change={uint8_t(cell),tile.angle};
    if(game.pinned>=0&&game.pinned!=cell) {
        auto& gear=game.tiles[game.pinned];
        change.other=game.pinned;
        change.otherAngle=gear.angle;
        const int steps=orientations(gear.part);
        gear.angle=(gear.angle+steps-1)%steps;
    }
    game.choosingPair=false;
    game.pinned=-1;
    game.undo[game.undoEnd]=change;
    cue("turn",change.other>=0);
    game.undoEnd=(game.undoEnd+1)%UndoCapacity;
    game.undoCount=min(game.undoCount+1,UndoCapacity);
    tile.angle=(tile.angle+1)%count;
    game.turns=min(game.turns+1,9999);
    refresh(true);
}

void reverseTurn() {
    if(!game.undoCount) return;
    game.undoEnd=(game.undoEnd+UndoCapacity-1)%UndoCapacity;
    --game.undoCount;
    const auto last=game.undo[game.undoEnd];
    cue("undo");
    game.tiles[last.cell].angle=last.angle;
    if(last.other>=0) game.tiles[last.other].angle=last.otherAngle;
    game.choosingPair=false;
    game.pinned=-1;
    game.cursor=last.cell;
    game.turns=max(0,game.turns-1);
    refresh(false);
}

void scope() {
    if(phaseTotal()>1) {
        game.pulse=1-game.pulse;
        return;
    }
    for(int step=1;step<Cells;++step) {
        const int cell=(game.cursor+step)%Cells;
        if(orientations(game.tiles[cell].part)>1) {
            game.cursor=cell;
            return;
        }
    }
}

void nextStage() {
    game.hasBench=false;
    game.undoCount=game.undoEnd=0;
    game.turns=0;
    if(game.level+1<MissionCount) {
        openBench(game.level+1,false);
        game.highlighted=game.level;
        return;
    }
    game.screen=Screen::Restored;
}

struct Theme {
    uint16_t top, bottom, well, tile, bevel, line, accent;
};
constexpr Theme Themes[]={
    {rgb(0x1e1529),rgb(0x4d2d3a),rgb(0x211a2b),rgb(0x332638),rgb(0x5d3f51),rgb(0x443249),Brass},
    {rgb(0x191a36),rgb(0x404577),rgb(0x1e213b),rgb(0x2c3451),rgb(0x4f5c85),rgb(0x3a4568),rgb(0xb2b5ff)},
    {rgb(0x241a2c),rgb(0x593244),rgb(0x241b32),rgb(0x403148),rgb(0x6c4760),rgb(0x543956),rgb(0xfab4c4)}
};
const Theme& theme() {
    const int page=game.level<4?0:game.level<9?1:2;
    return Themes[page];
}

int cx(int cell) { return BoardX+(cell%Columns)*Pitch+Pitch/2; }
int cy(int cell) { return BoardY+(cell/Columns)*Pitch+Pitch/2; }

void diamond(int x,int y,int width,int height,uint16_t color) {
    quad({float(x-width),float(y)},{float(x),float(y-height)},
         {float(x+width),float(y)},{float(x),float(y+height)},color);
}

void arrow(int x,int y,int direction,int length,uint16_t color) {
    const int horizontal=dx[direction], vertical=dy[direction];
    const int tipX=x+horizontal*length, tipY=y+vertical*length;
    line(x,y,tipX,tipY,color);
    line(tipX,tipY,tipX-horizontal*4-vertical*2,tipY-vertical*4+horizontal*2,color);
    line(tipX,tipY,tipX-horizontal*4+vertical*2,tipY-vertical*4-horizontal*2,color);
}

void colorDots(int x,int y,int mask,bool emptyRing) {
    for(int n=0;n<3;++n) {
        const int offset=x+n*7;
        if(mask&(1<<n)) dot(offset,y,2,Spectra[1<<n]);
        else if(emptyRing) ring(offset,y,2,rgb(0x68556f));
    }
}

void drawPart(const Tile& tile,int cell,int x,int y,const Theme& palette,float time) {
    const auto& active=game.fields[game.pulse];
    const int angle=tile.angle;
    switch(tile.part) {
        case Part::Air: return;
        case Part::Wall:
            roundPanel(x-13,y-13,26,26,3,palette.tile);
            rect(x-11,y-11,22,3,palette.bevel);
            for(int n=-6;n<=6;n+=6) line(x-9,y+n,x+9,y+n,palette.line);
            dot(x-10,y+10,1,palette.bevel);
            dot(x+10,y+10,1,palette.bevel);
            return;
        case Part::Lamp: {
            const int color=bandsFor(tile,game.pulse);
            const auto hue=Spectra[color];
            diamond(x,y,9,9,mix(hue,palette.tile,.38f));
            dot(x,y,4,hue);
            arrow(x,y,angle,12,mix(hue,Cream,.35f));
            return;
        }
        case Part::Receiver: {
            const int need=bandsFor(tile,game.pulse), have=active.seen[cell];
            const bool match=need==have;
            const auto hue=need?Spectra[need]:palette.bevel;
            ring(x,y,10,match?mix(hue,Cream,.55f):palette.bevel);
            diamond(x,y,7,7,have?Spectra[have]:palette.tile);
            if(match) dot(x+9,y-8,2,Mint);
            else if(have) dot(x+9,y-8,2,Rose);
            return;
        }
        default: break;
    }

    const bool on=active.leave[cell][0]||active.leave[cell][1]||
                  active.leave[cell][2]||active.leave[cell][3];
    const auto tint=on?palette.accent:mix(palette.accent,Dim,.35f);
    if(tile.part==Part::Mirror) {
        const int sign=angle?1:-1;
        stroke(x-8,y-sign*8,x+8,y+sign*8,5.f,Deep);
        stroke(x-8,y-sign*8,x+8,y+sign*8,3.8f,rgb(0x64819c));
        stroke(x-8,y-sign*8+1,x+8,y+sign*8+1,1.3f,rgb(0xbce4ef));
        line(x-8,y-sign*8,x+8,y+sign*8,tint);
        stroke(x-6,y-sign*6-1,x,y-1,1.f,Cream);
        dot(x-8,y-sign*8,2,tint);
        dot(x+8,y+sign*8,2,tint);
    } else if(tile.part==Part::Splitter) {
        diamond(x,y,7,7,palette.bevel);
        arrow(x,y,angle,11,tint);
        arrow(x,y,(angle+1)%4,10,tint);
    } else if(tile.part==Part::Converter) {
        ring(x,y,7,palette.bevel,-Pi/2,2*Pi);
        colorDots(x-7,y,7,false);
        arrow(x,y,angle,11,tint);
    } else if(tile.part==Part::Filter) {
        const auto hue=Spectra[tile.bands];
        const int ax=angle?0:1, ay=angle?1:0;
        for(int lane=-4;lane<=4;lane+=4) {
            line(x+ax*lane-ay*6,y+ay*lane-ax*6,
                 x+ax*lane+ay*6,y+ay*lane+ax*6,hue);
        }
    } else if(tile.part==Part::Combiner) {
        diamond(x,y,7,7,palette.bevel);
        for(int n=1;n<=3;++n) {
            const int direction=(angle+n)%4;
            line(x+dx[direction]*7,y+dy[direction]*7,x,y,tint);
        }
        arrow(x,y,angle,11,tint);
    } else {
        const auto link=tile.bands?rgb(0xefa1cc):rgb(0x9ac5ff);
        ring(x,y,8,link,time*(on?1.7f:.4f)+tile.bands*Pi,Pi*1.65f);
        arrow(x,y,angle,10,link);
        char label[2]={char('A'+tile.bands),0};
        text(x-12,y-13,label,link);
    }
}

void pathSegment(int x,int y,int direction,int color,float time,const Theme& palette) {
    if(!color) return;
    const auto light=Spectra[color];
    const int horizontal=dx[direction], vertical=dy[direction];
    const int endX=x+horizontal*15, endY=y+vertical*15;
    stroke(x+.5f,y+.5f,endX+.5f,endY+.5f,5.2f,mix(palette.tile,light,.13f));
    stroke(x+.5f,y+.5f,endX+.5f,endY+.5f,2.9f,mix(palette.tile,light,.37f));
    stroke(x+.5f,y+.5f,endX+.5f,endY+.5f,1.2f,light);
    const float spark=fmodf(time*23.f+float(x+y),15.f);
    fillEllipse(x+.5f+horizontal*spark,y+.5f+vertical*spark,1.05f,1.05f,mix(light,Cream,.62f));
}

const char* deviceName(Part part) {
    switch(part) {
        case Part::Lamp: return "Emitter";
        case Part::Receiver: return "Receiver";
        case Part::Mirror: return "Mirror";
        case Part::Splitter: return "Splitter";
        case Part::Converter: return "Color wheel";
        case Part::Filter: return "Band filter";
        case Part::Combiner: return "Combiner";
        case Part::Gate: return "Relay gate";
        case Part::Wall: return "Bulkhead";
        default: return "";
    }
}

const char* deviceRule(Part part) {
    switch(part) {
        case Part::Lamp: return "A steady source";
        case Part::Receiver: return "Match every band. No extras";
        case Part::Mirror: return "Turns a beam 90 degrees";
        case Part::Splitter: return "Forward and one branch";
        case Part::Converter: return "Red to green to blue to red";
        case Part::Filter: return "Only the drawn bands pass";
        case Part::Combiner: return "Merge feeds into the arrow";
        case Part::Gate: return "Emit at the matching gate";
        case Part::Wall: return "Stops light";
        default: return "";
    }
}

void boardPanel(float time,bool touch) {
    const auto& palette=theme();
    landscape(5,time,game.pulse,game.level);
    const auto title=stages[game.level].name;
    const bool large=textWidth(title,true)<199;
    text(13,large?14:18,title,Cream,large);

    char label[28];
    snprintf(label,sizeof(label),"%02d  /  %02d",game.level+1,MissionCount);
    right(348,18,label,mix(Cream,palette.accent,.44f));
    capsule(217,11,70,game.choosingPair?"Cancel":game.pinned<0?"Link":"Unlink",game.pinned<0?palette.tile:Mint,game.pinned<0?Cream:Deep);

    frame(BoardX-3,BoardY-3,Columns*Pitch+6,Rows*Pitch+6,Brass);
    const auto& active=game.fields[game.pulse];
    const bool pairing=game.pinned>=0&&game.cursor!=game.pinned&&orientations(game.tiles[game.cursor].part)>1;
    BeamField preview;
    if(pairing) trace(game.pulse,preview,game.cursor,game.pinned);
    for(int cell=0;cell<Cells;++cell) {
        const int x=cx(cell), y=cy(cell);
        const auto& tile=game.tiles[cell];
        const bool populated=tile.part!=Part::Air;
        if(populated&&tile.part!=Part::Wall) {
            // Each glass disc sits inside an indexed brass collar.
            dot(x+1,y+2,13,Deep);
            dot(x,y,13,palette.tile);
            ring(x,y,13,game.pinned==cell?Mint:palette.bevel);
            ring(x,y,12,Brass,-2.8f,1.5f);
            ring(x,y,11,palette.line);
            for(int k=0;k<12;k++) {
                auto v=polar(k*Pi/6)*11.f;
                dot(x+pixel(v.x),y+pixel(v.y),1,k%3==0?Brass:palette.bevel);
            }
            if(game.pinned==cell) ring(x,y,14,Mint,time*1.8f,Pi*1.52f);
        }

        for(int direction=0;direction<4;++direction) {
            const int inverse=(direction+2)%4;
            const int old=active.leave[cell][direction]|active.enter[cell][inverse];
            pathSegment(x,y,direction,old,time,palette);
            if(pairing) {
                const int next=preview.leave[cell][direction]|preview.enter[cell][inverse];
                if(next&&next!=old) for(int k=2;k<15;k+=5) {
                    const float step=k+fmodf(time*8.f,4.f);
                    const float px=x+step*dx[direction],py=y+step*dy[direction];
                    fillEllipse(px,py,1.4f,1.4f,Deep);
                    fillEllipse(px,py,.88f,.88f,Spectra[next]);
                }
            }
        }
        drawPart(tile,cell,x,y,palette,time);
    }

    if(pairing) {
        ring(cx(game.cursor),cy(game.cursor),14,Mint,-time*1.8f,Pi*1.52f);
        for(int cell:{game.pinned,game.cursor}){
            const auto angle=angleAfter(cell,game.cursor,game.pinned);
            if(game.tiles[cell].part!=Part::Mirror) continue;
            for(int n=-6;n<=6;n+=3)
                dot(cx(cell)+n,cy(cell)+(angle?n:-n),1,Mint);
        }
    }
    const int focusX=cx(game.cursor), focusY=cy(game.cursor);
    const int edge=13;
    for(int h:{-1,1}) for(int v:{-1,1}) {
        line(focusX+h*edge,focusY+v*edge,focusX+h*(edge-5),focusY+v*edge,Cream);
        line(focusX+h*edge,focusY+v*edge,focusX+h*edge,focusY+v*(edge-5),Cream);
    }

    roundPanel(323,40,67,185,7,palette.well);
    centered(356,48,"Bands",palette.accent);
    for(int i=0;i<game.receiverCount;++i) {
        const int cell=game.receivers[i];
        const int needed=bandsFor(game.tiles[cell],game.pulse), have=active.seen[cell];
        const int y=68+i*20;
        colorDots(333,y,needed,true);
        colorDots(364,y,have,true);
        dot(353,y,2,needed==have?Mint:palette.bevel);
    }

    snprintf(label,sizeof(label),"%d %s",game.turns,game.turns==1?"turn":"turns");
    centered(356,114,label,Dim);
    if(phaseTotal()>1) {
        const bool sun=game.pulse==0;
        roundPanel(328,132,57,24,7,sun?mix(Brass,palette.tile,.24f):palette.bevel);
        centered(356,138,sun?"Sun":"Dusk",sun?Deep:Cream);
        dot(338,165,3,game.fields[0].matched==game.receiverCount?Mint:palette.bevel);
        dot(374,165,3,game.fields[1].matched==game.receiverCount?Mint:palette.bevel);
    } else if(game.best[game.level]) {
        snprintf(label,sizeof(label),"Best %u",unsigned(game.best[game.level]));
        centered(356,143,label,Dim);
    }
    if(touch) {
        if(game.pinned>=0||game.choosingPair) capsule(328,172,57,"Cancel",palette.tile,Cream);
        else if(game.undoCount) capsule(328,172,57,"Undo",palette.tile,Cream);
        capsule(328,198,57,"Chart",palette.tile,Cream);
    }

    const auto part=game.tiles[game.cursor].part;
    const auto* name=deviceName(part);
    if(game.choosingPair) {
        text(13,227,"Pick the first optic",Mint);
    } else if(pairing) {
        text(13,227,touch?"Tap again to turn both":"Dotted beam previews the turn",Mint);
    } else if(game.pinned>=0) {
        text(13,227,"Choose another optic",Mint);
    } else if(*name) {
        text(13,227,name,palette.accent);
        text(13+textWidth(name)+11,227,deviceRule(part),Cream);
    } else {
        text(13,227,stages[game.level].brief,mix(Cream,palette.accent,.48f));
    }
}

void pressedFocus(int x,int y,int w,int h,uint16_t hue,bool highlight) {
    roundPanel(x,y,w,h,6,highlight?hue:rgb(0x4b394e));
    roundPanel(x+1,y+1,w-2,h-2,5,highlight?mix(hue,Plum,.72f):Plum);
}

void drawChart() {
    gradient(0,0,400,240,Deep,rgb(0x503042));
    text(14,13,"Glass Meridian",Cream,true);
    char cleared[25];
    snprintf(cleared,sizeof(cleared),"%u restored",unsigned(completedCount(game.restored)));
    right(353,17,cleared,Brass);
    const int unlocked=available(game.restored);
    for(int i=0;i<MissionCount;++i) {
        const int x=13+(i%3)*125,y=42+(i/3)*42;
        const bool selected=i==game.highlighted;
        const bool discovered=i<=unlocked;
        const bool clear=game.restored&(1u<<i);
        pressedFocus(x,y,120,37,(i<4?Brass:i<9?Blue:Rose),selected);
        char numeral[5];
        snprintf(numeral,sizeof(numeral),"%02d",i+1);
        text(x+8,y+6,numeral,discovered?Brass:Dim);
        if(clear) dot(x+106,y+11,3,Mint);
        else if(!discovered) {
            rect(x+103,y+9,7,6,Dim);
            ring(x+106,y+9,3,Dim,Pi,Pi);
        }
        text(x+8,y+19,stages[i].name,discovered?Cream:mix(Dim,Plum,.33f));
    }
    capsule(13,212,65,"Back",Plum,Cream);
    const bool resumable=game.hasBench && game.level==game.highlighted;
    if(game.highlighted<=unlocked) {
        capsule(292,211,97,resumable?"Resume":"Open bench",Brass,Deep);
    }
}

void aligned(float time) {
    const auto& palette=theme();
    const int pulse=int(game.flash*5.f);
    if(pulse) {
        roundPanel(99-pulse,67-pulse,202+pulse*2,103+pulse*2,10,
                   mix(Mint,palette.tile,.52f));
    }
    roundPanel(96,64,208,108,11,palette.well);
    const int y=89;
    ring(122,y,10,Mint,time*.88f,Pi*1.85f);
    line(117,y,121,y+4,Mint);
    line(121,y+4,129,y-5,Mint);
    text(143,79,"Aligned",Cream,true);
    char note[26];
    snprintf(note,sizeof(note),"%d turns",game.turns);
    text(114,113,note,palette.accent);
    capsule(194,137,93,"Continue",palette.accent,Deep);
}

void ending(float time) {
    gradient(0,0,400,240,rgb(0x160f26),rgb(0x51334d));
    for(int i=0;i<MissionCount;++i) {
        const float phase=i*.47f+time*.12f;
        const int x=201+pixel(cosf(phase)*137),y=87+pixel(sinf(phase)*53);
        ring(x,y,5,Spectra[i%7+1]);
    }
    centered(200,73,"Meridian restored",Cream,true);
    centered(200,105,"Twelve stations shine again",Mint);
    capsule(151,154,98,"Return to chart",Brass,Deep);
}

} // namespace

void start() {
    game={};
    game.restored=sanitizedProgress(deckRead("g5solved"));
    game.highlighted=available(game.restored);
    for(int i=0;i<MissionCount;++i) game.best[i]=readBest(i);
    readDraft();
}

// Start at the saved or first unlocked location when opened from the web.
void playNow() {
    openBench(game.highlighted,game.hasBench);
}

void update(const Input& input,float dt,uint32_t now) {
    game.flash=max(0.f,game.flash-dt);
    if(game.screen==Screen::Restored) {
        if(press(input,A)||press(input,B)||tap(input,145,146,110,36)) chart();
        return;
    }
    if(game.screen==Screen::Aligned) {
        if(press(input,A)||tap(input,185,131,109,32)) nextStage();
        else if(press(input,B)||press(input,Y)) {
            game.hasBench=false;
            chart();
        }
        return;
    }

    const int horizontal=game.horizontal.step(input.lx,now);
    const int vertical=game.vertical.step(input.ly,now);
    if(game.screen==Screen::Chart) {
        const int column=max(0,min(2,game.highlighted%3+horizontal));
        const int row=max(0,min(3,game.highlighted/3+vertical));
        game.highlighted=row*3+column;
        bool activate=press(input,A)||tap(input,286,207,107,31);
        if(tap(input,13,42,370,163)) {
            const int cell=(input.ty-42)/42*3+(input.tx-13)/125;
            activate=cell==game.highlighted;
            game.highlighted=cell;
        }
        if(activate && game.highlighted<=available(game.restored)) {
            const bool resume=game.hasBench&&game.highlighted==game.level;
            if(game.hasBench && !resume) {
                Draft empty={};
                deckWriteBytes("g5draft",&empty,sizeof(empty));
            }
            openBench(game.highlighted,resume);
        }
        return;
    }

    const int column=max(0,min(Columns-1,game.cursor%Columns+horizontal));
    const int row=max(0,min(Rows-1,game.cursor/Columns+vertical));
    game.cursor=indexOf(column,row);

    if(tap(input,212,6,80,32)||press(input,16)) {
        if(game.pinned>=0||game.choosingPair) { game.pinned=-1; game.choosingPair=false; }
        else if(!input.nano&&!press(input,16)) game.choosingPair=true;
        else if(orientations(game.tiles[game.cursor].part)>1) game.pinned=game.cursor;
        else {
            for(int k=1;k<Cells;k++) {
                int cell=(game.cursor+k)%Cells;
                if(orientations(game.tiles[cell].part)>1) { game.pinned=game.cursor=cell; break; }
            }
        }
        return;
    }
    if(press(input,Y)||tap(input,320,196,76,29)) {
        chart();
        return;
    }
    if(press(input,B)||tap(input,320,171,76,25)) {
        if(game.pinned>=0||game.choosingPair) { game.pinned=-1; game.choosingPair=false; }
        else reverseTurn();
        return;
    }
    if(press(input,X)||(phaseTotal()>1 && tap(input,320,128,76,42))) { scope(); return; }
    if(tap(input,BoardX,BoardY,Columns*Pitch,Rows*Pitch)) {
        const int selected=indexOf((input.tx-BoardX)/Pitch,(input.ty-BoardY)/Pitch);
        if(game.choosingPair) {
            if(orientations(game.tiles[selected].part)>1) {
                game.pinned=game.cursor=selected;
                game.choosingPair=false;
            }
            return;
        }
        if(game.pinned>=0) {
            if(game.pinned==selected || orientations(game.tiles[selected].part)==1) return;
            if(game.cursor!=selected) { game.cursor=selected; return; }
        }
        game.cursor=selected;
        turn(game.cursor);
    } else if(press(input,A)) turn(game.cursor);
}

void draw(float time,bool touch) {
    switch(game.screen) {
        case Screen::Chart: drawChart(); return;
        case Screen::Restored: ending(time); return;
        default: break;
    }
    boardPanel(time,touch);
    if(game.screen==Screen::Aligned) aligned(time);
}

void art(int x,int y,int w,int h,float time,bool wide) {
    const auto ink=rgb(0x20152d);
    const auto wine=rgb(0x73434b);
    gradient(x,y,w,h,rgb(0x170f22),wine);
    const int ox=x+(wide?w*72/100:w/2),oy=y+h*48/100;
    const int radius=max(3,min(w,h)*34/100);
    for(int i=0;i<16;++i) {
        const uint32_t seed=uint32_t(i)*6431u+7321u;
        const int stx=x+seed%w,sty=y+(seed/271u)%max(1,h*3/4);
        if(!wide || stx>x+w/2) dot(stx,sty,1,mix(Brass,ink,.52f));
    }
    dot(ox,oy,radius,mix(wine,ink,.32f));
    ring(ox,oy,radius+2,mix(Brass,wine,.36f),time*.1f,Pi*1.88f);
    ring(ox,oy,radius*3/4,mix(Rose,wine,.24f),-time*.15f,Pi*1.67f);
    const int prism=max(3,radius*2/5);
    const auto warm=rgb(0xe5ad97);
    diamond(ox,oy,prism,prism*3/2,warm);
    triangle({float(ox),float(oy-prism*3/2)},{float(ox+prism),float(oy)},
             {float(ox),float(oy+prism*3/2)},rgb(0x995d91));
    line(ox-prism,oy,ox+prism,oy,Cream);
    for(int n=0;n<3;++n) {
        const auto beam=Spectra[1<<n];
        const int furthest=min(x+w-2,ox+radius*2);
        const int endY=oy+(n-1)*radius/2;
        line(ox+prism,oy+(n-1),furthest,endY,mix(beam,ink,.33f));
        if(wide) line(ox+prism,oy+n,furthest,endY+1,beam);
    }
    const int cliff=y+int(h*.78f);
    for(int n=0;n<5;++n) {
        const int startX=x+n*w/5;
        triangle({float(startX),float(y+h)},{float(startX+w/5),float(y+h)},
                 {float(startX+w/8),float(cliff+(n%3)*h/16)},mix(ink,wine,.20f));
    }
    if(wide) {
        line(ox-prism*2,oy+radius*2/3,ox-prism,oy,Cream);
        dot(ox-prism*2,oy+radius*2/3,2,Brass);
    }
}

bool backRequested(const Input& input) {
    return game.screen==Screen::Chart&&(press(input,B)||tap(input,9,207,75,31));
}

uint32_t record() {
    return completedCount(sanitizedProgress(deckRead("g5solved")));
}

const char* recordLabel() { return "Stations restored"; }
const char* controls() { return "Arrows move. Z turns. X undoes. C jumps or changes pulse. V opens chart. Q or the left bumper pins an optic. Move to a second one to preview both turns. On touch, tap Link, pick two optics and tap the second again."; }

} // namespace game5
