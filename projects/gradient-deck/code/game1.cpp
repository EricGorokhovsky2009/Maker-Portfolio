#include "studio.h"

namespace game1 {
using namespace deck;

extern const GameInfo Info={"Lantern Tide","Tactics","Keep the last lights of the drowned coast burning.",rgb(0x70e3c9)};

namespace {
constexpr int Cols=10, Rows=7, Cells=Cols*Rows, Crew=3, Slots=16, Missions=5;
constexpr int BoardX=9, BoardY=42, CellW=29, CellH=24;
constexpr uint16_t Sea=rgb(0x102b38), Teal=rgb(0x1c4c54), Glow=rgb(0x70e3c9);
constexpr uint16_t Kelp=rgb(0x426d61), Salt=rgb(0xe0c98c), Ember=rgb(0xfc865e);
enum class Objective : uint8_t { Sweep, Hold, Light, Recover, Break };
enum class Scene : uint8_t { Chart, Player, Enemy, Results };
enum class Role : uint8_t { Ward, Spark, Mender, Hound, Sentry, Mortar, Rook };
enum class Action : uint8_t { Walk, Strike, Skill, Brace };
enum class Intent : uint8_t { None, Step, Hit };
constexpr const char* Names[]={"Ward","Spark","Mender","Hound","Sentry","Mortar","Rook"};
constexpr const char* Skills[]={"Ram","Jolt","Mend"};
constexpr const char* Orders[]={"Move","Strike","Skill","Brace"};
constexpr int MaxAp=2;
constexpr int Injuries=2;

struct Pos {
    int x=0,y=0;
    Pos operator+(Pos b) const { return {x+b.x,y+b.y}; }
    Pos operator-(Pos b) const { return {x-b.x,y-b.y}; }
    bool operator==(Pos b) const { return x==b.x&&y==b.y; }
};
constexpr Pos directions[]={{0,-1},{-1,0},{1,0},{0,1}};
struct Spawn { Role role; Pos tile; };
struct Plan { Intent kind=Intent::None; Pos aim; };
struct Stage {
    const char* name;
    const char* task;
    const char* map[Rows];
    Objective objective;
    Pos crew[Crew], sites[2], gate;
    const Spawn* enemies;
    int count, limit, par;
};
constexpr Spawn quay[]={{Role::Hound,{5,1}},{Role::Sentry,{7,4}},{Role::Hound,{8,5}}};
constexpr Spawn lighthouse[]={{Role::Hound,{6,1}},{Role::Sentry,{7,3}},{Role::Mortar,{8,5}},{Role::Hound,{5,6}}};
constexpr Spawn garden[]={{Role::Sentry,{4,1}},{Role::Hound,{4,3}},{Role::Mortar,{8,1}},{Role::Hound,{8,6}}};
constexpr Spawn wreck[]={{Role::Hound,{5,0}},{Role::Mortar,{6,3}},{Role::Sentry,{5,6}},{Role::Hound,{8,4}},{Role::Hound,{2,0}}};
constexpr Spawn dam[]={{Role::Sentry,{5,1}},{Role::Sentry,{5,5}},{Role::Mortar,{7,1}},{Role::Hound,{7,5}},{Role::Rook,{8,3}}};
constexpr Stage stages[]={
    {"Salt Quay","Clear the quay",
     {"..+..#....",".....+....",".+.#...+..","....88....","...+..#...","..#.....+.",".....+...."},
     Objective::Sweep,{{1,2},{1,3},{1,4}},{{-1,-1},{-1,-1}},{-1,-1},quay,3,8,5},
    {"Widow Light","Keep the light alive",
     {"...+..+...","..#...+...",".+..8...#.","....+..+..","...#8#....","..+....+..",".....8...."},
     Objective::Hold,{{2,2},{2,3},{2,4}},{{4,3},{-1,-1}},{-1,-1},lighthouse,4,5,5},
    {"Sunken Garden","Light both beacons",
     {"..+....+..","...#...+..",".+....#.8.","..8..#....",".....#.+..","..+.......","....8...+."},
     Objective::Light,{{1,2},{1,3},{1,4}},{{5,0},{8,5}},{-1,-1},garden,4,12,7},
    {"Iron Hush","Carry both cores home",
     {"..+.......",".+..#...+.","...8..#...",".......8..","...8#....+","..+.....#.",".....+...."},
     Objective::Recover,{{1,2},{1,3},{1,4}},{{6,1},{7,5}},{0,3},wreck,5,14,9},
    {"Last Floodgate","Bring down the Rook",
     {"....+.....","...#...+..","..+..8....",".....8....","..+..8....","...#...+..","....+....."},
     Objective::Break,{{1,2},{1,3},{1,4}},{{4,1},{4,5}},{-1,-1},dam,5,14,9},
};
static_assert(sizeof(stages)/sizeof(stages[0])==Missions);

struct Unit {
    Role role=Role::Ward;
    Pos tile;
    int hp=0, maxHp=0, ap=0, shield=0, cargo=-1;
    bool jammed=false;
    Plan plan;
};
struct Core { Pos tile; bool delivered=false; };
struct Trace { Vec at, velocity; float life=0, total=1; uint16_t shade=0; };
struct Arc { Pos from,to; float life=0; uint16_t shade=0; };
struct Motion {
    Pos path[Cells];
    int actor=-1,count=0;
    float age=0;
};
struct Reach {
    int length[Cells];
    int parent[Cells];
};
struct Game {
    Scene scene=Scene::Chart;
    int mission=0,round=1,hero=-1,enemyCursor=0,relay=0,medal=0;
    bool hard=false,win=false,confirmEnd=false;
    unsigned lanterns=0;
    unsigned save[2]={0,0}, lights=0;
    Pos cursor;
    Unit units[Slots];
    Core cores[2];
    Reach reachable;
    Action mode=Action::Walk;
    float age=0, resolveClock=0, chartFlash=0;
    Repeat horizontal,vertical;
    Motion motion;
    Trace flecks[48];
    Arc arc;
    Rng rng;
} game;

// Players can back up through their own orders until handing over to
// the raiders. A snapshot also covers moving cargo and spent lights.
constexpr int MaxOrders=Crew*MaxAp+2;
Game turns[MaxOrders];
int history=0;
void undo() {
    if(!history||game.scene!=Scene::Player) return;
    game=turns[--history];
    cue("undo");
    game.confirmEnd=false;
    game.horizontal.clear();
    game.vertical.clear();
}

constexpr int health[]={7,5,6,3,5,4,13};
constexpr int speed[]={3,4,3,2,2,1,2};
constexpr int range[]={1,4,3,1,1,4,3};
constexpr int damage[]={3,2,2,2,3,2,3};
constexpr uint16_t hues[]={Salt,Glow,rgb(0xc3b7f8),Ember,rgb(0xe15767),rgb(0xf080ae),rgb(0xff6638)};

const Stage& stage() { return stages[game.mission]; }
bool inside(Pos p) { return p.x>=0&&p.x<Cols&&p.y>=0&&p.y<Rows; }
int flat(Pos p) { return p.y*Cols+p.x; }
Pos unflat(int n) { return {n%Cols,n/Cols}; }
char tile(Pos p) { return inside(p)?stage().map[p.y][p.x]:'#'; }
int distance(Pos a,Pos b) { return abs(a.x-b.x)+abs(a.y-b.y); }
Vec center(Pos p) { return {float(BoardX+p.x*CellW+CellW/2),float(BoardY+p.y*CellH+CellH/2)}; }
bool living(int n) { return n>=0&&n<Slots&&game.units[n].hp>0; }
int occupant(Pos p) {
    for(int n=0;n<Slots;++n) if(living(n)&&game.units[n].tile==p) return n;
    return -1;
}
int surviving() {
    int count=0; for(int n=0;n<Crew;++n) count+=living(n);
    return count;
}
bool enemiesLeft() {
    for(int n=Crew;n<Slots;++n) if(living(n)) return true;
    return false;
}
unsigned seal(unsigned save,int n) { return (save>>(2*n))&3u; }
int highestUnlocked() {
    for(int n=0;n<Missions-1;++n) if(!seal(game.save[game.hard],n)) return n;
    return Missions-1;
}
bool hardUnlocked() { return seal(game.save[0],Missions-1)!=0; }
bool currentSeals() { return (game.lights&3u)==3u; }
bool highTide() { return game.round%(game.hard?2:3)==0; }
bool pulseBlocked(Pos from,Pos to) {
    int x=from.x,y=from.y;
    const int dx=abs(to.x-x),dy=-abs(to.y-y),sx=x<to.x?1:-1,sy=y<to.y?1:-1;
    int error=dx+dy;
    while(x!=to.x||y!=to.y) {
        const int e2=2*error;
        const int previousX=x,previousY=y;
        if(e2>=dy) { error+=dy; x+=sx; }
        if(e2<=dx) { error+=dx; y+=sy; }
        if(x!=previousX&&y!=previousY&&tile({x,previousY})=='#'&&tile({previousX,y})=='#') return true;
        if(tile({x,y})=='#') return true;
    }
    return false;
}
bool canHit(Pos from,Pos to,int reach) {
    const int gap=distance(from,to);
    return inside(to)&&gap>0&&gap<=reach&&!pulseBlocked(from,to);
}
bool relayAt(Pos p) { return stage().objective==Objective::Hold&&p==stage().sites[0]; }
bool canStep(Pos p) { return inside(p)&&tile(p)!='#'&&!relayAt(p)&&occupant(p)<0; }

Reach findReach(Pos from,int maxCost) {
    Reach result;
    std::fill_n(result.length,Cells,127);
    std::fill_n(result.parent,Cells,-1);
    if(!inside(from)) return result;
    bool visited[Cells]={};
    result.length[flat(from)]=0;
    for(int n=0;n<Cells;++n) {
        int here=-1,best=127;
        for(int t=0;t<Cells;++t) if(!visited[t]&&result.length[t]<best) {
            here=t; best=result.length[t];
        }
        if(here<0||best>maxCost) break;
        visited[here]=true;
        const Pos current=unflat(here);
        for(Pos dir:directions) {
            const Pos next=current+dir;
            if(!canStep(next)) continue;
            const int cost=best+(tile(next)=='8'?2:1);
            if(cost<=maxCost&&cost<result.length[flat(next)]) {
                result.length[flat(next)]=cost;
                result.parent[flat(next)]=here;
            }
        }
    }
    return result;
}
void refreshReach() {
    if(!living(game.hero)) return;
    const auto& ally=game.units[game.hero];
    game.reachable=findReach(ally.tile,speed[int(ally.role)]-(ally.cargo>=0));
}
int skillRange(Role role) { return role==Role::Ward?1:role==Role::Spark?4:3; }
bool legal(Action order,Pos destination) {
    if(!living(game.hero)||!inside(destination)) return false;
    const auto& ally=game.units[game.hero];
    if(ally.ap<1) return false;
    const int at=occupant(destination);
    if(order==Action::Walk) return game.reachable.parent[flat(destination)]>=0;
    if(order==Action::Brace) return ally.tile==destination&&ally.shield<2;
    if(order==Action::Skill&&ally.role==Role::Mender)
        return at>=0&&at<Crew&&distance(ally.tile,destination)<=skillRange(ally.role)&&
               !pulseBlocked(ally.tile,destination)&&(game.units[at].hp<game.units[at].maxHp||game.units[at].shield<1);
    if(at<Crew) return false;
    const int reach=order==Action::Strike?range[int(ally.role)]:skillRange(ally.role);
    return canHit(ally.tile,destination,reach);
}
bool affects(Role role,Pos aim,Pos p) {
    return role==Role::Mortar?distance(aim,p)<=1:aim==p;
}
void emit(Pos p,uint16_t shade,int count=11) {
    for(int n=0;n<count;++n) for(auto& particle:game.flecks) if(particle.life<=0) {
        const float ttl=game.rng.range(.28f,.57f);
        particle={center(p),polar(game.rng.range(0,2*Pi))*game.rng.range(17,58),ttl,ttl,shade};
        break;
    }
}
void beam(Pos from,Pos to,uint16_t shade) { game.arc={from,to,.28f,shade}; }

int projectedDamage(int target,Pos from,int amount,bool protect) {
    const auto& defender=game.units[target];
    if(protect&&defender.role==Role::Rook&&!currentSeals()) amount=min(1,amount);
    if(distance(from,defender.tile)>1&&tile(defender.tile)=='+') amount=max(1,amount-1);
    return max(0,amount-defender.shield);
}
void hurt(int target,int amount,Pos from,bool weapon=true) {
    if(!living(target)) return;
    auto& defender=game.units[target];
    const int damageDone=weapon?projectedDamage(target,from,amount,true):max(0,amount-defender.shield);
    defender.shield=0;
    defender.hp=max(0,defender.hp-damageDone);
    cue("hit",damageDone);
    emit(defender.tile,damageDone?hues[int(defender.role)]:Salt,defender.hp?9:17);
    if(defender.hp) return;
    if(defender.cargo>=0) {
        game.cores[defender.cargo].tile=defender.tile;
        defender.cargo=-1;
    }
    defender.plan={};
    if(target==game.hero) game.hero=-1;
}
void trigger(int n) {
    if(!living(n)||n>=Crew) return;
    auto& mover=game.units[n];
    const auto objective=stage().objective;
    if(objective==Objective::Light||objective==Objective::Break) {
        for(int index=0;index<2;++index) if(mover.tile==stage().sites[index]&&!(game.lights&(1u<<index))) {
            game.lights|=1u<<index;
            emit(mover.tile,Glow,16);
        }
    } else if(objective==Objective::Recover) {
        if(mover.cargo<0) for(int index=0;index<2;++index)
            if(!game.cores[index].delivered&&mover.tile==game.cores[index].tile) {
                mover.cargo=index;
                game.cores[index].tile={-1,-1};
                emit(mover.tile,Salt,12);
                break;
            }
        if(mover.cargo>=0&&mover.tile==stage().gate) {
            game.cores[mover.cargo].delivered=true;
            mover.cargo=-1;
            emit(mover.tile,Glow,18);
        }
    }
}
// There are two working lamps on each quay. Using one spends it for
// everyone, so I can rush the far lamp or save it for my injured crew.
constexpr Pos lamps[Missions][2]={
    {{3,3},{6,1}}, {{3,2},{6,4}}, {{3,2},{6,5}}, {{3,3},{7,2}}, {{3,3},{6,2}}
};
int lanternAt(Pos p) {
    for(int k=0;k<2;++k) if(p==lamps[game.mission][k]&&!(game.lanterns&(1u<<k))) return k;
    return -1;
}
void moveUnit(int n,Pos to,const Reach* path) {
    auto& mover=game.units[n];
    auto& tween=game.motion;
    tween.actor=n; tween.age=0; tween.count=0;
    if(path) {
        int index=flat(to);
        while(index>=0&&tween.count<Cells) {
            tween.path[tween.count++]=unflat(index);
            index=path->parent[index];
        }
        std::reverse(tween.path,tween.path+tween.count);
    } else {
        tween.path[0]=mover.tile; tween.path[1]=to;
        tween.count=2;
    }
    mover.tile=to;
    cue("footsteps",tween.count-1);
    if(tile(to)=='8') hurt(n,Injuries,to,false);
    trigger(n);
}

void spawnAt(int n,Role role,Pos p,bool hard) {
    auto& slot=game.units[n];
    slot={};
    slot.role=role; slot.tile=p;
    slot.hp=slot.maxHp=health[int(role)]+(hard&&n>=Crew?1:0);
    slot.ap=n<Crew?MaxAp:0;
}
bool spawnExtra(Role role,Pos pos) {
    if(!canStep(pos)) return false;
    for(int i=Crew;i<Slots;++i) if(!living(i)) {
        spawnAt(i,role,pos,game.hard); return true;
    }
    return false;
}
int pursuit(Pos at) {
    int score=127;
    for(int n=0;n<Crew;++n) if(living(n)) score=min(score,distance(at,game.units[n].tile)*3);
    if(stage().objective==Objective::Hold) score=min(score,distance(at,stage().sites[0])*3+1);
    return score;
}
Plan forecast(int n) {
    const auto& foe=game.units[n];
    const int slot=int(foe.role), reach=range[slot];
    int bestScore=0; Pos aim;
    for(int t=0;t<Cells;++t) {
        const Pos target=unflat(t);
        if(!canHit(foe.tile,target,reach)||(foe.role!=Role::Mortar&&occupant(target)<0&&!relayAt(target))) continue;
        int score=0;
        for(int a=0;a<Slots;++a) if(a!=n&&living(a)&&affects(foe.role,target,game.units[a].tile)) {
            const auto& other=game.units[a];
            const int hit=projectedDamage(a,foe.tile,damage[slot],false);
            score+=a<Crew?4+hit*4+(hit>=other.hp?9:0):-5-hit;
        }
        if(stage().objective==Objective::Hold&&affects(foe.role,target,stage().sites[0])) score+=13;
        if(relayAt(target)&&foe.role==Role::Sentry) score+=4;
        if(score>bestScore) { bestScore=score; aim=target; }
    }
    if(bestScore>0) return {Intent::Hit,aim};
    const auto reachable=findReach(foe.tile,Cells);
    int best=pursuit(foe.tile), dest=-1;
    for(int t=0;t<Cells;++t) if(reachable.parent[t]>=0) {
        const Pos target=unflat(t);
        if(tile(target)=='8'&&foe.hp<=Injuries) continue;
        const int value=pursuit(target)*3+reachable.length[t]+(tile(target)=='8'?7:0);
        if(dest<0||value<best) { best=value; dest=t; }
    }
    if(dest<0) return {};
    const int walking=speed[slot]+(game.hard&&foe.role==Role::Hound?1:0);
    while(dest>=0&&reachable.length[dest]>walking) dest=reachable.parent[dest];
    if(dest<0||unflat(dest)==foe.tile) return {};
    return {Intent::Step,unflat(dest)};
}
void resetPlans() {
    for(int n=Crew;n<Slots;++n) if(living(n)) {
        auto& foe=game.units[n];
        foe.jammed=false;
        foe.plan=forecast(n);
    }
}
void startMission() {
    history=0;
    game.scene=Scene::Player;
    game.lanterns=0; game.age=0; game.round=1; game.enemyCursor=0;
    game.relay=game.hard?9:11; game.lights=0; game.confirmEnd=false;
    game.hero=-1; game.mode=Action::Walk; game.cursor=stage().crew[0];
    game.motion={}; game.arc={};
    std::fill_n(game.units,Slots,Unit{});
    std::fill_n(game.flecks,48,Trace{});
    for(int n=0;n<Crew;++n) spawnAt(n,Role(n),stage().crew[n],false);
    for(int n=0;n<stage().count;++n)
        spawnAt(Crew+n,stage().enemies[n].role,stage().enemies[n].tile,game.hard);
    if(game.hard) spawnExtra(Role::Hound,{9,0});
    for(int n=0;n<2;++n) game.cores[n]={stage().sites[n],false};
    game.horizontal.clear(); game.vertical.clear();
    resetPlans();
    game.hero=0;
    refreshReach();
    deckWrite("g1Mission",unsigned(game.mission));
}
bool rookAlive() {
    for(int n=Crew;n<Slots;++n) if(living(n)&&game.units[n].role==Role::Rook) return true;
    return false;
}
void finish(bool won) {
    game.scene=Scene::Results;
    game.win=won; game.age=0; game.medal=0; game.confirmEnd=false;
    if(!won) return;
    const bool healthy=surviving()==Crew;
    const bool par=stage().objective==Objective::Hold?game.relay>=6:game.round<=stage().par;
    game.medal=1+int(healthy)+int(healthy&&par);
    unsigned& save=game.save[game.hard];
    const unsigned old=seal(save,game.mission);
    if(unsigned(game.medal)>old) {
        const unsigned shift=2*game.mission;
        save=(save&~(3u<<shift))|(unsigned(game.medal)<<shift);
        deckWrite(game.hard?"g1Storm":"g1Tide",save);
    }
}
bool outcome() {
    if(surviving()==0||(stage().objective==Objective::Hold&&game.relay<=0)) {
        finish(false); return true;
    }
    const auto goal=stage().objective;
    const bool won=(goal==Objective::Sweep&&!enemiesLeft())||
                   (goal==Objective::Light&&currentSeals())||
                   (goal==Objective::Recover&&game.cores[0].delivered&&game.cores[1].delivered)||
                   (goal==Objective::Break&&!rookAlive()&&currentSeals());
    if(won) finish(true);
    return won;
}
void execute(int n) {
    auto& foe=game.units[n];
    const Plan plan=foe.plan;
    foe.plan={};
    if(foe.jammed||plan.kind==Intent::None) return;
    if(plan.kind==Intent::Step) {
        if(!canStep(plan.aim)) return;
        const auto path=findReach(foe.tile,speed[int(foe.role)]+(game.hard&&foe.role==Role::Hound?1:0));
        if(path.parent[flat(plan.aim)]>=0) moveUnit(n,plan.aim,&path);
        return;
    }
    const int slot=int(foe.role);
    if(!canHit(foe.tile,plan.aim,range[slot])) return;
    beam(foe.tile,plan.aim,Ember);
    emit(plan.aim,Ember,14);
    for(int t=0;t<Slots;++t) if(n!=t&&living(t)&&affects(foe.role,plan.aim,game.units[t].tile))
        hurt(t,damage[slot],foe.tile);
    if(stage().objective==Objective::Hold&&affects(foe.role,plan.aim,stage().sites[0])) {
        game.relay=max(0,game.relay-damage[slot]);
        emit(stage().sites[0],Ember,14);
    }
}
void select(int n) {
    game.hero=n;
    game.cursor=game.units[n].tile;
    game.mode=Action::Walk;
    refreshReach();
}
bool canStillAct() {
    for(int n=0;n<Crew;++n) if(living(n)&&game.units[n].ap>0) return true;
    return false;
}
void endTurn() {
    if(canStillAct()&&!game.confirmEnd) { game.confirmEnd=true; return; }
    history=0;
    game.scene=Scene::Enemy; game.hero=-1; game.confirmEnd=false;
    game.enemyCursor=Crew; game.resolveClock=.19f;
}
void finishRound() {
    if(highTide()) for(int n=0;n<Slots;++n)
        if(living(n)&&tile(game.units[n].tile)=='8') hurt(n,Injuries,game.units[n].tile,false);
    if(outcome()) return;
    if(game.round>=stage().limit) {
        finish(stage().objective==Objective::Hold);
        return;
    }
    ++game.round;
    if(stage().objective==Objective::Hold&&(game.round%2==0||game.hard)) {
        if(!spawnExtra(Role::Hound,{9,game.round%Rows})) spawnExtra(Role::Hound,{9,0});
    }
    if(stage().objective==Objective::Break&&game.hard&&game.round==5) spawnExtra(Role::Mortar,{9,6});
    for(int a=0;a<Crew;++a) if(living(a)) game.units[a].ap=MaxAp;
    game.scene=Scene::Player;
    game.horizontal.clear(); game.vertical.clear();
    resetPlans();
}
bool acting() { return game.motion.actor>=0; }
Action orderAt(Pos p) {
    return game.mode==Action::Walk&&legal(Action::Strike,p)?Action::Strike:game.mode;
}
// Flank a raider from opposite sides to gain a damage bonus. Use the
// same function in the order preview and in the actual turn.
int strikePower(int n,Pos target) {
    const auto& ally=game.units[n];
    const auto delta=target-ally.tile;
    const Pos opposite=target+Pos{(delta.x>0)-(delta.x<0),(delta.y>0)-(delta.y<0)};
    const int partner=occupant(opposite);
    return damage[int(ally.role)]+(partner>=0&&partner<Crew&&partner!=n?2:0);
}
void perform(Action order) {
    if(!legal(order,game.cursor)) return;
    if(history<MaxOrders) turns[history++]=game;
    const int n=game.hero;
    auto& ally=game.units[n];
    --ally.ap;
    const Pos from=ally.tile, to=game.cursor;
    const int target=occupant(to);
    switch(order) {
        case Action::Walk:
            moveUnit(n,to,&game.reachable);
            if(const int lamp=lanternAt(to);lamp>=0&&living(n)) {
                game.lanterns|=1u<<lamp;
                cue("lamp");
                ++ally.ap;
                ally.hp=min(ally.maxHp,ally.hp+2);
                emit(to,Gold,18);
            }
            break;
        case Action::Strike:
            beam(from,to,hues[int(ally.role)]);
            hurt(target,strikePower(n,to),from);
            break;
        case Action::Skill:
            beam(from,to,hues[int(ally.role)]);
            if(ally.role==Role::Mender) {
                auto& other=game.units[target];
                other.hp=min(other.maxHp,other.hp+3);
                other.shield=max(other.shield,1);
                emit(other.tile,hues[int(ally.role)]);
            } else if(ally.role==Role::Spark) {
                hurt(target,1,from);
                if(living(target)) game.units[target].jammed=true;
                emit(to,Glow);
            } else {
                if(game.units[target].role==Role::Rook&&!currentSeals()) {
                    hurt(target,1,from);
                } else {
                    const Pos landing=to+(to-from);
                    if(canStep(landing)) {
                        hurt(target,2,from);
                        if(living(target)) moveUnit(target,landing,nullptr);
                    } else {
                        int struck=occupant(landing);
                        hurt(target,4,from);
                        if(struck>=0&&struck!=n) hurt(struck,1,to,false);
                    }
                }
            }
            break;
        case Action::Brace:
            ally.shield=2;
            emit(from,Salt);
            break;
    }
    if(!living(n)||ally.ap==0) game.hero=-1;
    else if(game.mode==Action::Walk) refreshReach();
    if(!acting()) outcome();
}

int livingEnemyAtCursor() {
    const int n=occupant(game.cursor);
    return n>=Crew?n:-1;
}
void tickEffects(float dt) {
    game.age+=dt;
    game.arc.life=max(0.f,game.arc.life-dt);
    for(auto& pulse:game.flecks) if(pulse.life>0) {
        pulse.life=max(0.f,pulse.life-dt);
        pulse.at+=pulse.velocity*dt;
        pulse.velocity=pulse.velocity*max(0.f,1.f-dt*2.8f);
    }
    if(!acting()) return;
    auto& move=game.motion;
    move.age+=dt;
    if(move.age<float(move.count-1)*.115f) return;
    move.actor=-1;
    if(game.scene==Scene::Player) {
        refreshReach();
        outcome();
    }
}
void levelInput(const Input& i,uint32_t now) {
    if(game.hard&&!hardUnlocked()) game.hard=false;
    const int count=highestUnlocked()+1;
    const int moved=game.vertical.step(i.ly,now);
    if(moved) game.mission=(game.mission+moved+count)%count;
    if(press(i,X)||tap(i,264,207,125,30)) {
        if(hardUnlocked()) {
            game.hard=!game.hard;
            game.mission=min(game.mission,highestUnlocked());
        }
    }
    if(tap(i,13,58,220,145)) {
        const int pick=(i.ty-58)/29;
        if(pick<count&&game.mission==pick) startMission();
        else if(pick<count) game.mission=pick;
        return;
    }
    if(press(i,A)||tap(i,249,156,139,38)) startMission();
}
void playerInput(const Input& i,uint32_t now) {
    if(history&&(press(i,16)||tap(i,206,3,62,26))) { undo(); return; }
    const int dx=game.horizontal.step(i.lx,now),dy=game.vertical.step(i.ly,now);
    if(dx||dy) {
        game.cursor={max(0,min(Cols-1,game.cursor.x+dx)),max(0,min(Rows-1,game.cursor.y+dy))};
        game.confirmEnd=false;
    }
    const bool hitBoard=tap(i,BoardX,BoardY,CellW*Cols,CellH*Rows);
    if(hitBoard) {
        game.cursor={(i.tx-BoardX)/CellW,(i.ty-BoardY)/CellH};
        game.confirmEnd=false;
    }
    if(press(i,Y)||tap(i,309,191,84,42)) { endTurn(); return; }
    if(press(i,B)) {
        game.hero=-1; game.confirmEnd=false; return;
    }
    if(tap(i,305,45,90,39)) {
        const int n=min(Crew-1,(i.tx-305)/30);
        if(living(n)&&game.units[n].ap>0) select(n);
        return;
    }
    if(living(game.hero)&&(press(i,X)||tap(i,303,101,95,86))) {
        const auto& unit=game.units[game.hero];
        if(tap(i,303,101,95,86)) game.mode=Action(min(3,(i.ty-102)/21));
        else game.mode=Action((int(game.mode)+1)%4);
        if(game.mode==Action::Brace) game.cursor=unit.tile;
        game.confirmEnd=false;
        return;
    }
    if(!press(i,A)&&!hitBoard) return;
    const int picked=occupant(game.cursor);
    const auto order=orderAt(game.cursor);
    if(legal(order,game.cursor)) perform(order);
    else if(picked>=0&&picked<Crew&&game.units[picked].ap>0) select(picked);
}
Vec unitCenter(int n) {
    const auto& move=game.motion;
    if(move.actor!=n||move.count<2) return center(game.units[n].tile);
    const float along=limit(move.age/.115f,0,float(move.count-1));
    const int segment=min(move.count-2,int(along));
    const Vec from=center(move.path[segment]),to=center(move.path[segment+1]);
    const float p=limit(along-segment,0.f,1.f);
    return from+(to-from)*(p*p*(3.f-2.f*p))+Vec{0,-2.f*sinf(p*Pi)};
}
void diamond(int x,int y,int size,uint16_t shade) {
    quad({float(x),float(y-size)},{float(x+size),float(y)},{float(x),float(y+size)},{float(x-size),float(y)},shade);
}
void chevron(int x,int y,int size,uint16_t shade) {
    line(x-size,y-2,x,y+2,shade); line(x,y+2,x+size,y-2,shade);
}
void symbol(int x,int y,Role role,uint16_t shade) {
    switch(role) {
        case Role::Ward:
        case Role::Sentry:
            quad({float(x-4),float(y-4)},{float(x+4),float(y-4)},{float(x+3),float(y+3)},{float(x),float(y+5)},shade);
            triangle({float(x-4),float(y-4)},{float(x-3),float(y+3)},{float(x),float(y+5)},shade);
            break;
        case Role::Spark:
            line(x+2,y-6,x-3,y,shade); line(x-3,y,x+2,y,shade); line(x+2,y,x-1,y+5,shade);
            break;
        case Role::Mender:
            rect(x-1,y-4,3,9,shade); rect(x-4,y-1,9,3,shade);
            break;
        case Role::Hound:
            triangle({float(x-5),float(y+4)},{float(x),float(y-5)},{float(x+5),float(y+4)},shade);
            break;
        case Role::Mortar:
            ring(x,y,4,shade); dot(x,y,1,shade);
            break;
        case Role::Rook:
            rect(x-5,y-4,11,3,shade); rect(x-3,y-1,7,5,shade); rect(x-5,y+4,11,2,shade);
            break;
    }
}
void sprite(int n,float time) {
    const auto& unit=game.units[n];
    const auto at=unitCenter(n);
    const bool boss=unit.role==Role::Rook;
    const int x=pixel(at.x),y=pixel(at.y),r=boss?9:7;
    const auto tint=hues[int(unit.role)];
    const uint16_t shadow=mix(Sea,Black,.55f);
    const auto trim=mix(tint,Chalk,.27f);
    ellipse(x,y+4,r+3,4,shadow);
    if(game.hero==n) ellipse(x,y+4,r+4,3,mix(Teal,Glow,.56f));
    if(n<Crew) {
        quad({float(x-r),float(y+3)},{float(x-r+3),float(y-6)},{float(x+r-3),float(y-6)},{float(x+r),float(y+3)},tint);
        quad({float(x-r+2),float(y+2)},{float(x-r+4),float(y-4)},{float(x-1),float(y-6)},{float(x-1),float(y+3)},trim);
        dot(x,y-7,4,shadow);
        rect(x-3,y-8,6,2,trim);
        if(unit.role==Role::Ward) {
            rect(x+4,y-5,4,8,shadow);
            rect(x+4,y-4,3,6,Salt);
        } else if(unit.role==Role::Spark) {
            line(x+4,y-1,x+9,y-4,Glow);
            dot(x+9,y-5,2,trim);
        } else symbol(x+5,y-1,Role::Mender,shadow);
    } else {
        const auto armor=mix(rgb(0x392b44),tint,boss?.54f:.33f);
        if(unit.role==Role::Hound) {
            quad({float(x-8),float(y+1)},{float(x-4),float(y-6)},{float(x+6),float(y-5)},{float(x+8),float(y+2)},armor);
            triangle({float(x-6),float(y-2)},{float(x-7),float(y-8)},{float(x-1),float(y-5)},tint);
            line(x-5,y+1,x-8,y+4,tint);
            line(x+5,y+1,x+8,y+4,tint);
        } else if(unit.role==Role::Mortar) {
            quad({float(x-9),float(y+2)},{float(x-4),float(y-5)},{float(x+4),float(y-5)},{float(x+9),float(y+2)},armor);
            quad({float(x-2),float(y-3)},{float(x-4),float(y-10)},{float(x+3),float(y-10)},{float(x+4),float(y-4)},tint);
            rect(x-4,y-10,7,2,trim);
        } else {
            quad({float(x-r),float(y+3)},{float(x-r+1),float(y-8)},{float(x+r-1),float(y-8)},{float(x+r),float(y+3)},armor);
            rect(x-r,y-7,r*2,3,tint);
            rect(x-r,y,r*2,2,mix(armor,Black,.44f));
            if(boss) {
                rect(x-8,y-12,3,5,tint);
                rect(x-1,y-14,3,6,tint);
                rect(x+6,y-12,3,5,tint);
            }
        }
        rect(x-3,y-3,2,2,tint); rect(x+2,y-3,2,2,tint);
    }
    if(n<Crew) {
        // Hoods, scarves and a lamp make each crew member readable at 1x.
        const float wind=sinf(time*5+n);
        triangle({float(x-3),float(y-6)},{float(x-11),y-5.f+wind*2},{float(x-3),float(y-3)},tint);
        ring(x,y-7,4,trim,Pi*.88f,Pi*1.23f);
        rect(x-3,y-8,6,3,Black);
        rect(x,y-8,1,1,Chalk);rect(x+2,y-8,1,1,Chalk);
        rect(x-6,y,3,4,Gold);rect(x-5,y,1,3,Chalk);
    }
    if(unit.shield>0) ring(x,y-2,r+2,Salt,2*Pi*.51f,Pi*1.07f);
    if(boss&&!currentSeals()) ring(x,y-2,12,Ember,time*1.2f,Pi*1.45f);
    if(unit.cargo>=0) {
        const int lift=pixel(sinf(time*4+x)*2);
        diamond(x-7,y-8+lift,4,Salt);
        dot(x-7,y-9+lift,1,Chalk);
    }
    if(unit.jammed) {
        const float phase=time*6;
        for(int n=0;n<2;++n) {
            const Vec point=polar(phase+n*Pi)*8.f;
            dot(x+pixel(point.x),y-6+pixel(point.y*.42f),1,Glow);
        }
    }
    bar(x-r,y+7,2*r,2,float(unit.hp)/unit.maxHp,n<Crew?tint:Ember,Night);
}
void sceneryTile(int x,int y,Pos p,float time) {
    const char surface=tile(p);
    // The spaces between the planks are open to the moving sea below.
    const int seed=(p.x*37+p.y*13)%17;
    const uint16_t ground=mix(rgb(0x27393e),rgb(0x564739),seed/22.f);
    if(surface!='8') {
        rect(x+1,y+2,CellW-1,CellH-1,rgb(0x101b25));
        for(int plank=0;plank<4;plank++) {
            int py=y+6*plank;
            const auto wood=mix(ground,rgb(0x927453),.055f*((seed+plank*3)%6));
            rect(x+1,py,CellW-2,5,wood);
            rect(x+1,py,CellW-2,1,mix(wood,Salt,.16f));
            rect(x+2+(seed*plank)%12,py+2,7+seed%6,1,mix(wood,Black,.18f));
            for(int side:{3,25}) rect(x+side,py+1,1,1,Black);
        }
        if(p.y==0||p.y==Rows-1||p.x==0||p.x==Cols-1){
            dot(x+2,y+1,3,Black);dot(x+2,y,2,Kelp);dot(x+2,y,1,Salt);
        }
    }
    if(lanternAt(p)>=0) {
        float f=.5f+.4f*sinf(time*6+p.y);
        for(int k=11;k>3;k--) dot(x+14,y+10,k,mix(ground,Sun,(12-k)*(.042f+f*.019f)));
        rect(x+10,y+5,9,13,Black);rect(x+11,y+6,7,10,Sun);
        rect(x+13,y+7,3,8,Chalk);rect(x+9,y+4,11,2,Gold);
        ring(x+14,y+3,3,Gold,Pi,Pi);
        return;
    }
    if(surface=='#') {
        quad({float(x+2),float(y+19)},{float(x+7),float(y+6)},{float(x+21),float(y+5)},{float(x+26),float(y+17)},rgb(0x1a3443));
        quad({float(x+5),float(y+17)},{float(x+8),float(y+5)},{float(x+20),float(y+4)},{float(x+22),float(y+13)},rgb(0x466074));
        line(x+8,y+5,x+20,y+4,rgb(0x6c8793));
    } else if(surface=='+') {
        rect(x+3,y+18,22,3,Sea);
        for(int reed=0;reed<5;++reed) {
            const int xx=x+5+5*reed,dy=(p.x+reed*3+p.y)%5;
            line(xx,y+21,xx+(reed%3)-1,y+13-dy,Kelp);
            dot(xx+(reed%3)-1,y+13-dy,1,mix(Kelp,Salt,.28f));
        }
    } else if(surface=='8') {
        const auto high=mix(Sea,Glow,highTide()?.48f:.29f);
        for(int wave=0;wave<3;++wave) {
            const float xx=x+3.f+fmodf(time*7+wave*9+p.x,15.f);
            const float yy=y+5.f+wave*6;
            stroke(xx,yy,xx+7,yy,.75f,high);
            stroke(xx+6,yy+1,xx+9,yy+1,.6f,mix(Sea,high,.44f));
        }
    } else {
        const int crack=3+(p.x*7+p.y*5)%19;
        rect(x+crack,y+3+(p.y*9+p.x)%15,4,1,mix(ground,Sea,.55f));
    }
}
void sites(float time) {
    const auto& field=stage();
    if(field.objective==Objective::Hold) {
        const Vec target=center(field.sites[0]);
        const int x=pixel(target.x),y=pixel(target.y);
        ellipse(x,y+4,11,5,Black);
        rect(x-3,y-6,7,12,Dim);
        triangle({float(x-5),float(y-5)},{float(x),float(y-12)},{float(x+5),float(y-5)},Salt);
        const auto tint=mix(Teal,Glow,.65f+.31f*sinf(time*4));
        dot(x,y-5,4,tint); dot(x,y-5,2,Chalk);
        bar(x-8,y+8,17,2,float(game.relay)/(game.hard?9:11),Glow,Night);
    }
    if(field.objective==Objective::Light||field.objective==Objective::Break) {
        for(int n=0;n<2;++n) {
            const Vec at=center(field.sites[n]);
            const int x=pixel(at.x),y=pixel(at.y);
            const bool lit=(game.lights&(1u<<n))!=0;
            const auto glow=lit?Glow:Salt;
            ellipse(x,y+4,10,6,Black);
            ring(x,y+2,9,mix(Teal,glow,.62f),time*.9f,Pi*1.44f);
            diamond(x,y-4,5,glow);
            dot(x,y-4,2,lit?Chalk:Sea);
        }
    }
    if(field.objective==Objective::Recover) {
        const Vec gate=center(field.gate);
        ring(pixel(gate.x),pixel(gate.y),9,Glow,time*2,Pi*1.54f);
        chevron(pixel(gate.x),pixel(gate.y),4,Glow);
        for(const auto& cargo:game.cores) if(!cargo.delivered&&inside(cargo.tile)) {
            const auto at=center(cargo.tile);
            diamond(pixel(at.x),pixel(at.y),6,Salt);
            diamond(pixel(at.x),pixel(at.y),3,Sea);
        }
    }
}
void threats() {
    for(int n=Crew;n<Slots;++n) if(living(n)) {
        const auto& foe=game.units[n];
        if(foe.plan.kind==Intent::None||foe.jammed) continue;
        const Vec start=center(foe.tile),end=center(foe.plan.aim);
        if(foe.plan.kind==Intent::Step) {
            chevron(pixel(end.x),pixel(end.y-5),4,mix(Night,Salt,.63f));
        } else {
            for(int t=0;t<Cells;++t) {
                const auto pos=unflat(t);
                if(!affects(foe.role,foe.plan.aim,pos)) continue;
                const auto at=center(pos);
                const int x=pixel(at.x),y=pixel(at.y);
                frame(x-11,y-9,23,19,mix(Sea,Ember,.72f));
                rect(x-1,y-10,3,2,Ember); rect(x-1,y+9,3,2,Ember);
            }
        }
        if(game.cursor==foe.tile||game.cursor==foe.plan.aim) {
            const Vec direction=end-start;
            for(int step=1;step<8;++step) {
                const Vec dotAt=start+direction*(step/8.f);
                dot(pixel(dotAt.x),pixel(dotAt.y),1,foe.plan.kind==Intent::Hit?Ember:Salt);
            }
        }
    }
}
void corners(int x,int y,uint16_t shade) {
    for(int side:{-1,1}) {
        for(int row:{-1,1}) {
            line(x+side*12,y+row*10,x+side*8,y+row*10,shade);
            line(x+side*12,y+row*10,x+side*12,y+row*6,shade);
        }
    }
}
void field(float time) {
    for(int row=0;row<Rows;++row) for(int col=0;col<Cols;++col) {
        const Pos p={col,row};
        const int x=BoardX+col*CellW,y=BoardY+row*CellH;
        sceneryTile(x,y,p,time);
        const auto order=orderAt(p);
        if(game.scene==Scene::Player&&legal(order,p)) {
            const uint16_t color=order==Action::Walk?Glow:order==Action::Strike?Ember:Salt;
            line(x+6,y+20,x+22,y+20,mix(Sea,color,.55f));
            diamond(x+14,y+20,2,color);
        }
    }
    if(game.scene==Scene::Player&&orderAt(game.cursor)==Action::Walk&&legal(Action::Walk,game.cursor)) {
        for(int k=flat(game.cursor);game.reachable.parent[k]>=0;) {
            const int prior=game.reachable.parent[k];
            const Vec a=center(unflat(k))+Vec{0,5},b=center(unflat(prior))+Vec{0,5};
            for(int dotIndex=1;dotIndex<=3;++dotIndex) {
                const Vec point=a+(b-a)*(dotIndex*.25f);
                dot(pixel(point.x),pixel(point.y),1,Glow);
            }
            k=prior;
        }
    }
    sites(time);
    threats();
    int sorted[Slots],count=0;
    for(int n=0;n<Slots;++n) if(living(n)) sorted[count++]=n;
    std::sort(sorted,sorted+count,[](int a,int b){return unitCenter(a).y<unitCenter(b).y;});
    for(int n=0;n<count;++n) sprite(sorted[n],time);
    const Vec cursor=center(game.cursor);
    if(game.scene==Scene::Player)
        corners(pixel(cursor.x),pixel(cursor.y),legal(orderAt(game.cursor),game.cursor)?Glow:Chalk);
    if(game.arc.life>0) {
        const Vec a=center(game.arc.from)+Vec{0,-5},b=center(game.arc.to)+Vec{0,-4};
        const auto shade=mix(Teal,game.arc.shade,limit(game.arc.life*8,0.f,1.f));
        stroke(a.x,a.y,b.x,b.y,4.f,mix(Teal,shade,.38f));
        stroke(a.x,a.y,b.x,b.y,1.4f,shade);
        if(game.arc.life>.13f) stroke(a.x,a.y,b.x,b.y,.65f,Chalk);
    }
    for(const auto& particle:game.flecks) if(particle.life>0)
        dot(pixel(particle.at.x),pixel(particle.at.y),particle.life>.22f?2:1,
            mix(Teal,particle.shade,limit(particle.life/particle.total,0.f,1.f)));
}
void objectiveText(char* buffer,size_t size) {
    switch(stage().objective) {
        case Objective::Sweep: {
            int left=0;
            for(int n=Crew;n<Slots;++n) left+=living(n);
            snprintf(buffer,size,"%d raiders left",left);
            break;
        }
        case Objective::Hold:
            snprintf(buffer,size,"Light %d HP",game.relay);
            break;
        case Objective::Light:
        case Objective::Break:
            snprintf(buffer,size,"%d / 2 %s",int(game.lights&1u)+int((game.lights>>1)&1u),
                     stage().objective==Objective::Light?"lit":"shunts");
            break;
        case Objective::Recover:
            snprintf(buffer,size,"%d / 2 recovered",game.cores[0].delivered+game.cores[1].delivered);
            break;
    }
}
void orders() {
    char value[33];
    objectiveText(value,sizeof(value));
    text(9,30,stage().task,Glow);
    right(297,30,value,Chalk);
    snprintf(value,sizeof(value),"Turn %d / %d",game.round,stage().limit);
    right(363,13,value,Dim);
    if(game.scene==Scene::Player&&history) capsule(208,6,58,"Undo",Panel,Glow);
    roundPanel(304,43,89,148,8,Panel);
    for(int n=0;n<Crew;++n) {
        const auto& unit=game.units[n];
        const int x=318+n*30;
        const uint16_t color=living(n)?hues[n]:Dim;
        if(game.hero==n) roundPanel(x-12,47,24,31,5,Raised);
        symbol(x,56,Role(n),color);
        bar(x-9,66,18,2,float(unit.hp)/unit.maxHp,color,Night);
        for(int ap=0;ap<MaxAp;++ap) dot(x-3+ap*6,74,1,ap<unit.ap&&living(n)?color:Night);
    }
    if(living(game.hero)) {
        const auto& unit=game.units[game.hero];
        text(312,87,Names[int(unit.role)],hues[int(unit.role)]);
        for(int n=0;n<4;++n) {
            const bool active=n==int(game.mode);
            if(active) roundPanel(309,103+n*21,78,18,6,Glow);
            text(316,106+n*21,n==2?Skills[int(unit.role)]:Orders[n],active?Sea:Chalk);
        }
    } else if(game.scene==Scene::Enemy) {
        centered(348,117,"Raiders move",Ember);
    } else {
        const int foe=livingEnemyAtCursor();
        if(foe>=0) {
            const auto& unit=game.units[foe];
            centered(348,99,Names[int(unit.role)],hues[int(unit.role)]);
            snprintf(value,sizeof(value),"%d HP",unit.hp);
            centered(348,116,value,Chalk);
            const char* intent=unit.jammed?"Jammed":unit.plan.kind==Intent::Hit?"Attack":unit.plan.kind==Intent::Step?"Move":"Waiting";
            centered(348,134,intent,Dim);
        } else centered(348,111,canStillAct()?"Select crew":"Crew spent",Dim);
    }
    if(game.scene==Scene::Player) {
        const auto color=game.confirmEnd?Ember:canStillAct()?Raised:Glow;
        roundPanel(306,198,85,30,9,color);
        centered(349,208,game.confirmEnd?"Skip actions?":"End turn",color==Raised?Chalk:Sea);
    }
}
void battle(float time) {
    landscape(1,time,highTide()?1.f:0.f,game.mission);
    text(9,7,stage().name,Chalk,!history||textWidth(stage().name,true)<193);
    {
        const RasterClip viewport(BoardX,BoardY,Cols*CellW,Rows*CellH);
        field(time);
    }
    orders();
    const char surface=tile(game.cursor);
    const int actor=occupant(game.cursor);
    const auto order=orderAt(game.cursor);
    const bool aimed=living(game.hero)&&legal(order,game.cursor);
    char hint[45];
    if(aimed&&order==Action::Strike&&living(actor)) {
        const auto& ally=game.units[game.hero];
        const int strength=strikePower(game.hero,game.cursor);
        const int hit=projectedDamage(actor,ally.tile,strength,true);
        const bool flanked=strength>damage[int(ally.role)];
        snprintf(hint,sizeof(hint),"%s  /  %d damage%s",Names[int(game.units[actor].role)],
                 hit,flanked?"  /  Flank":"");
    } else if(aimed&&order==Action::Skill&&game.units[game.hero].role==Role::Spark) {
        snprintf(hint,sizeof(hint),"Jolt  /  Cancels enemy intent");
    } else if(aimed&&order==Action::Skill&&game.units[game.hero].role==Role::Ward) {
        const auto& ally=game.units[game.hero];
        const Pos beyond=game.cursor+(game.cursor-ally.tile);
        snprintf(hint,sizeof(hint),"Ram  /  %s",canStep(beyond)?"Push":"Wall impact");
    } else if(aimed&&order==Action::Skill) {
        snprintf(hint,sizeof(hint),"Mend  /  Heal + ward");
    } else if(lanternAt(game.cursor)>=0) snprintf(hint,sizeof(hint),"Lantern  /  +2 HP and a free move");
    else if(surface=='8') snprintf(hint,sizeof(hint),"Floodwater  /  %s",highTide()?"Surge imminent":"Costs 2 HP");
    else if(actor==game.hero&&living(actor)&&game.round==1&&game.lanterns==0)
        snprintf(hint,sizeof(hint),"Land on a lamp for a free move");
    else if(surface=='+') snprintf(hint,sizeof(hint),"Cover  /  Protects against ranged fire");
    else if(living(actor)) snprintf(hint,sizeof(hint),"%s  /  %d HP",Names[int(game.units[actor].role)],game.units[actor].hp);
    else if(game.lanterns!=3) snprintf(hint,sizeof(hint),"Land on a lamp for a free move");
    else if(game.scene==Scene::Player) snprintf(hint,sizeof(hint),"Flank a raider for +2 damage");
    else hint[0]='\0';
    text(10,218,hint,Dim);
}
void lighthouseArt(int x,int y,int w,int h,float time,bool wide) {
    const RasterClip clip(x,y,w,h);
    const float cx=x+(wide?.77f:.64f)*w, horizon=y+h*.58f;
    const float scale=min(w*.42f,h*.63f);
    const int sunX=pixel(cx-scale*.27f),sunY=pixel(y+h*.31f),rad=max(2,pixel(scale*.33f));
    gradient(x,y,w,h,rgb(0x142a40),rgb(0x376e70));
    dot(sunX,sunY,rad,mix(Teal,Glow,.44f));
    dot(sunX,sunY,max(1,rad-2),mix(Teal,Salt,.77f));
    for(int n=0;n<13;++n) {
        const int sx=x+(17+n*53)%max(1,w), sy=y+2+(n*19)%max(2,int(h*.49f));
        if(!wide||sx>x+w/3)
            dot(sx,sy,1,mix(Sea,Chalk,.36f+.14f*sinf(time*2+n)));
    }
    for(int layer=0;layer<2;++layer) {
        const auto color=layer==0?rgb(0x38616d):rgb(0x284e5a);
        for(int n=0;n<5;++n) {
            const float xx=x+w*(.02f+n*.22f);
            const float peak=horizon-h*(.04f+float((n*5+layer*3)%7)*.027f);
            triangle({xx-w*.17f,horizon+4+layer*6},{xx,peak},{xx+w*.18f,horizon+4+layer*6},color);
        }
    }
    rect(x,pixel(horizon+6),w,h-pixel(horizon-y+6),rgb(0x1b424e));
    for(int i=0;i<8;++i) {
        const int yy=pixel(horizon+8+i*h*.044f);
        const int start=x+int(fmodf(i*27+time*9,max(1,w)));
        line(start,yy,min(x+w-1,start+w/(5+i%3)),yy,mix(Sea,Glow,.16f+float(i%4)*.035f));
    }
    const float base=y+h*.81f, top=base-scale*.84f, beamAt=top+scale*.02f;
    const auto rock=rgb(0x203744), tower=rgb(0x253847);
    quad({cx-scale*.83f,base+scale*.16f},{cx-scale*.44f,base-scale*.13f},
         {cx+scale*.31f,base-scale*.11f},{cx+scale*.72f,base+scale*.17f},rock);
    quad({cx-scale*.15f,base},{cx-scale*.09f,top},{cx+scale*.10f,top},{cx+scale*.17f,base},tower);
    line(pixel(cx-scale*.10f),pixel(top+3),pixel(cx-scale*.15f),pixel(base),rgb(0x688d96));
    const auto glow=mix(Salt,Chalk,.34f+.22f*sinf(time*3.1f));
    triangle({cx,beamAt},{cx+scale*.48f,beamAt-scale*.18f},{cx+scale*.55f,beamAt+scale*.12f},mix(Teal,Salt,.52f));
    rect(pixel(cx-scale*.12f),pixel(top-scale*.085f),max(2,pixel(scale*.25f)),max(2,pixel(scale*.14f)),tower);
    rect(pixel(cx-scale*.07f),pixel(top-scale*.065f),max(2,pixel(scale*.15f)),max(1,pixel(scale*.08f)),glow);
    triangle({cx-scale*.16f,top-scale*.09f},{cx,top-scale*.25f},{cx+scale*.16f,top-scale*.09f},rock);
    if(wide) {
        for(int step=0;step<7;++step) {
            const int xx=x+step*w/34;
            rect(xx,y,max(1,w/34),h,mix(Black,Sea,float(step)*.075f));
        }
    }
}
void chart(float time,bool touch) {
    gradient(0,0,400,240,Black,Sea);
    text(13,10,Info.name,Chalk,true);
    for(int n=0;n<Missions;++n) {
        const int y=58+n*29;
        const bool locked=n>highestUnlocked(), selected=n==game.mission;
        roundPanel(13,y,220,25,7,selected?Glow:Panel);
        const auto ink=selected?Sea:locked?Dim:Chalk;
        text(24,y+7,stages[n].name,ink);
        if(locked) {
            rect(209,y+10,7,6,ink); ring(212,y+10,3,ink,Pi,Pi);
        } else {
            for(unsigned s=0;s<seal(game.save[game.hard],n);++s) diamond(185+int(s)*11,y+13,3,selected?Sea:Salt);
        }
    }
    cover(0,249,47,139,92,time);
    text(249,145,stage().task,Chalk);
    capsule(249,165,139,"Deploy",Glow,Sea);
    if(hardUnlocked()) capsule(264,214,125,game.hard?"Storm oath":"Coast oath",game.hard?Salt:Panel,game.hard?Sea:Chalk);
    if(touch) capsule(12,214,80,"Library",Panel,Chalk);
}
void results(float time) {
    battle(time);
    roundPanel(68,63,264,120,12,mix(Night,game.win?Glow:Ember,.57f));
    roundPanel(70,65,260,116,11,Night);
    centered(200,79,game.win?"The coast holds":"Crew withdrawn",Chalk,true);
    if(game.win) {
        for(int n=0;n<3;++n) diamond(180+n*20,113,6,n<game.medal?Salt:Raised);
    } else centered(200,109,stage().task,Dim);
    capsule(94,142,93,"Chart",Panel,Chalk);
    const bool complete=game.win&&game.mission==Missions-1;
    capsule(206,142,100,game.win?(complete?"Finish":"Continue"):"Retry",game.win?Glow:Salt,Sea);
}
} // namespace

void start() {
    game=Game{};
    constexpr unsigned bits=(1u<<(Missions*2))-1u;
    game.save[0]=deckRead("g1Tide")&bits;
    game.save[1]=deckRead("g1Storm")&bits;
    game.mission=int(min(unsigned(highestUnlocked()),deckRead("g1Mission")));
}

// Start at the saved or first unlocked location when opened from the web.
void playNow() {
    startMission();
}
void update(const Input& i,float dt,uint32_t now) {
    tickEffects(limit(dt,0.f,.12f));
    if(acting()) return;
    if(game.scene==Scene::Chart) { levelInput(i,now); return; }
    if(game.scene==Scene::Results) {
        if(game.age<.20f) return;
        if(press(i,B)||tap(i,87,136,105,37)) game.scene=Scene::Chart;
        else if(press(i,A)||tap(i,201,136,112,37)) {
            if(game.win) {
                game.mission=min(game.mission+1,highestUnlocked());
                game.scene=Scene::Chart;
            } else startMission();
        }
        return;
    }
    if(game.scene==Scene::Player) {
        playerInput(i,now);
        if(game.scene==Scene::Player&&!canStillAct()&&!acting()) endTurn();
        return;
    }
    game.resolveClock-=dt;
    if(game.resolveClock>0) return;
    while(game.enemyCursor<Slots&&!living(game.enemyCursor)) ++game.enemyCursor;
    if(game.enemyCursor>=Slots) { finishRound(); return; }
    execute(game.enemyCursor++);
    game.resolveClock=.23f;
    if(!acting()) outcome();
}
void draw(float time,bool touch) {
    if(game.scene==Scene::Chart) chart(time,touch);
    else if(game.scene==Scene::Results) results(time);
    else battle(time);
}
void art(int x,int y,int w,int h,float time,bool wide) {
    lighthouseArt(x,y,w,h,time,wide);
}
bool backRequested(const Input& i) {
    return game.scene==Scene::Chart&&(press(i,B)||tap(i,8,210,92,30));
}
uint32_t record() {
    unsigned value=deckRead("g1Tide");
    uint32_t total=0;
    for(int n=0;n<Missions;++n) total+=seal(value,n)!=0;
    return total;
}
const char* recordLabel() { return "Coastal missions cleared"; }
const char* controls() { return "Arrows move the cursor. Z selects. X cancels. C cycles orders. V ends turn. Q or the left bumper undoes an order before your turn ends. Lamps restore two HP and refund a move. Flank from opposite sides for +2 damage."; }
}
