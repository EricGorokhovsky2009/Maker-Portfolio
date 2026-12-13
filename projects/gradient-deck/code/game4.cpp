#include "studio.h"

namespace game4 {
using namespace deck;

extern const GameInfo Info={"Ghostfreight","Skiff action","Carry the coast's last signal through a blockade.",rgb(0xf8b56d)};

void art(int x,int y,int w,int h,float time,bool wide);

namespace {
constexpr uint16_t Void=rgb(0x111326), Ink=rgb(0x171a36), Purple=rgb(0x7768ae);
constexpr uint16_t Brass=rgb(0xf3a85f), Glass=rgb(0x8ee8e1), Ruby=rgb(0xff688e);
constexpr float Left=12, Right=388, Top=36, Bottom=210;
constexpr Vec Start={30,125}, Berth={35,126};
constexpr int MissionCount=4, MaxDrones=13, MaxBolts=54, MaxSparks=48;

enum class Screen { Chart, Run, Clear, Lost, Ending };
enum class Objective { Recover, Tow, Relays, Carrier };
enum class DroneType { Chaser, Gunner, Turret, Warden, Ark };
enum class Motion { Reposition, Warning, Recover };

struct Wall { int x,y,w,h; };
struct Arrival { DroneType type; float x,y; };
struct Contract {
    const char* name;
    const char* goal;
    Objective objective;
    uint16_t floor, slab, trim;
    Wall walls[5];
    int wallCount;
    Arrival arrivals[4];
    int arrivalCount;
};
constexpr Contract Contracts[]={
    {"Night Market","Bring both cores back to the dock.",Objective::Recover,
     rgb(0x232342),rgb(0x393451),Purple,
     {{104,38,25,66},{104,157,25,42},{228,86,34,63},{296,159,29,48}},4,
     {{DroneType::Turret,312,67},{DroneType::Chaser,354,147},{DroneType::Gunner,195,68}},3},
    {"Undertow","Stay close to the tow and get it across.",Objective::Tow,
     rgb(0x202d40),rgb(0x31455b),rgb(0x6588a6),
     {{106,45,30,45},{187,154,43,52},{274,37,17,67},{311,173,41,29}},4,
     {{DroneType::Gunner,212,61},{DroneType::Chaser,337,184},{DroneType::Turret,339,65}},3},
    {"Hollow Locks","Pulse both relays from inside their rings.",Objective::Relays,
     rgb(0x272142),rgb(0x423359),rgb(0xa181c9),
     {{111,85,61,27},{224,35,25,50},{235,144,33,66},{292,104,32,22}},4,
     {{DroneType::Warden,162,155},{DroneType::Turret,310,70},{DroneType::Gunner,338,166}},3},
    {"Last Transmission","Ground the two pylons. Stop the carrier.",Objective::Carrier,
     rgb(0x322339),rgb(0x523544),rgb(0xad6e86),
     {{109,37,24,42},{109,169,24,41},{221,61,23,28},{221,159,23,29}},4,
     {{DroneType::Ark,319,123},{DroneType::Gunner,328,63},{DroneType::Gunner,327,182}},3},
};
constexpr Vec Cells[]={{344,63},{358,179}};
constexpr Vec TowRoute[]={{43,143},{145,145},{219,100},{308,132},{367,132}};
constexpr Vec RelayPoints[]={{188,59},{343,187}};
constexpr Vec Pylons[]={{185,54},{183,192}};
constexpr Vec ChargeStations[]={{190,122},{169,121},{199,112},{190,122}};
constexpr int HelmNodes=22;
constexpr float StageSeconds[]={120.f,115.f,115.f,125.f};

struct Drone {
    Vec p,v,aim={-1,0};
    float hp=0, clock=0, stun=0, flash=0;
    DroneType type=DroneType::Chaser;
    Motion motion=Motion::Reposition;
    uint8_t beat=0;
};
struct Bolt {
    Vec p,v;
    float ttl=0,power=0;
    bool friendly=false, heavy=false;
};
struct Spark { Vec p,v; float life=0, span=0; uint16_t tint=0; };
struct Run {
    Vec ship=Start, v, aim={1,0}, goal=Start, cargo=TowRoute[0];
    Vec path[HelmNodes];
    Vec wake[26]{};
    float coast=0, sample=0;
    int history=0;
    int pathCount=0, pathIndex=0;
    Drone drones[MaxDrones];
    Bolt bolts[MaxBolts];
    Spark sparks[MaxSparks];
    Rng rng;
    float hull=100,flux=100,heat=0,towHp=100;
    float fireWait=0,pulseWait=0,dash=0,heatLock=0,hit=0,towHit=0,age=0;
    float pulseVisual=0,flash=0, reinforcement=0,touchShield=0,towLock=0;
    float relayCharge[2]={}, pylonHp[2]={43,43};
    bool shield=false,goalSet=false, autoFire=false, bossShell=true, arkDown=false;
    int delivered=0,carrying=-1,activeRelays=0,armedRelays=0,towMark=1,cores=0,wave=0;
    int destroyed=0,reflects=0;
};
Run run;
Screen screen=Screen::Chart;
int chosen=0;
uint32_t clears=0, medals=0, nightClears=0;
bool night=false;
Repeat nav;

const Contract& contract() { return Contracts[chosen]; }
bool cleared(int i) { return (clears&(1u<<i))!=0; }
bool unlocked(int i) { return i==0 || cleared(i-1); }
float scalar(Vec a,Vec b) { return a.x*b.x+a.y*b.y; }
float distance2(Vec a,Vec b) { return length2(a-b); }
Vec perpendicular(Vec a) { return {-a.y,a.x}; }
Vec direction(Vec from,Vec to) { return unit(to-from); }
Vec rotate(Vec a,float angle) {
    const float c=cosf(angle),s=sinf(angle);
    return {c*a.x-s*a.y,s*a.x+c*a.y};
}
bool near(Vec a,Vec b,float r) { return distance2(a,b)<square(r); }
bool inside(Vec p,const Wall& w,float margin) {
    return p.x>w.x-margin&&p.x<w.x+w.w+margin&&p.y>w.y-margin&&p.y<w.y+w.h+margin;
}
bool blocked(Vec p,float pad) {
    for(int i=0;i<contract().wallCount;++i) if(inside(p,contract().walls[i],pad)) return true;
    return false;
}
bool clipAxis(float from,float delta,float low,float high,float& front,float& back) {
    if(fabsf(delta)<.0001f) return from>=low&&from<=high;
    float enter=(low-from)/delta, leave=(high-from)/delta;
    if(enter>leave) std::swap(enter,leave);
    front=max(front,enter);
    back=min(back,leave);
    return front<=back;
}
bool clearRay(Vec a,Vec b,float margin=1) {
    const auto d=b-a;
    for(int i=0;i<contract().wallCount;++i) {
        const Wall& w=contract().walls[i];
        float front=0,back=1;
        if(clipAxis(a.x,d.x,w.x-margin,w.x+w.w+margin,front,back)&&
           clipAxis(a.y,d.y,w.y-margin,w.y+w.h+margin,front,back)) return false;
    }
    return true;
}
void routeHelm(Vec goal) {
    goal={limit(goal.x,Left+8,Right-8),limit(goal.y,Top+8,Bottom-8)};
    const Vec retreat=direction(goal,run.ship);
    for(int n=0;n<50 && blocked(goal,8.4f);++n) goal+=retreat*2;
    run.goal=goal;
    run.pathIndex=0;
    run.pathCount=0;
    run.goalSet=false;
    if(blocked(goal,8.4f)||near(goal,run.ship,4.5f)) return;
    if(clearRay(run.ship,goal,8.4f)) {
        run.path[0]=goal;
        run.pathCount=1;
        run.goalSet=true;
        return;
    }

    // The only corners a shortest route needs to bend around are the corners of the walls.
    Vec nodes[HelmNodes]={run.ship,goal};
    int count=2;
    constexpr float CornerMargin=13.f;
    for(int i=0;i<contract().wallCount;++i) {
        const Wall& w=contract().walls[i];
        const float west=w.x-CornerMargin, east=w.x+w.w+CornerMargin;
        const float north=w.y-CornerMargin, south=w.y+w.h+CornerMargin;
        for(const Vec c:{Vec{west,north},Vec{east,north},Vec{west,south},Vec{east,south}}) {
            if(c.x>Left+7 && c.x<Right-7 && c.y>Top+7 && c.y<Bottom-7 && !blocked(c,8.4f))
                nodes[count++]=c;
        }
    }
    float cost[HelmNodes];
    int parent[HelmNodes];
    bool done[HelmNodes]={};
    std::fill_n(cost,HelmNodes,1.e7f);
    std::fill_n(parent,HelmNodes,-1);
    cost[0]=0;
    for(int i=0;i<count;++i) {
        int best=-1;
        for(int node=0;node<count;++node) {
            if(!done[node] && (best<0 || cost[node]<cost[best])) best=node;
        }
        if(best<0 || cost[best]>=1.e7f) break;
        if(best==1) break;
        done[best]=true;
        for(int next=1;next<count;++next) if(!done[next]) {
            const float leg=cost[best]+length(nodes[next]-nodes[best]);
            // After grazing a wall, allow the first segment to start at the true collision margin.
            const float margin=best==0?7.f:8.4f;
            if(leg<cost[next]&&clearRay(nodes[best],nodes[next],margin)) {
                cost[next]=leg;
                parent[next]=best;
            }
        }
    }
    if(parent[1]<0) return;
    for(int node=1;node>0;node=parent[node]) run.path[run.pathCount++]=nodes[node];
    std::reverse(run.path,run.path+run.pathCount);
    run.goalSet=true;
}
void move(Vec& pos,Vec& vel,float dt,float radius) {
    Vec xp={limit(pos.x+vel.x*dt,Left+radius,Right-radius),pos.y};
    if(!blocked(xp,radius)) pos.x=xp.x; else vel.x*=-.24f;
    Vec yp={pos.x,limit(pos.y+vel.y*dt,Top+radius,Bottom-radius)};
    if(!blocked(yp,radius)) pos.y=yp.y; else vel.y*=-.24f;
}
void travel(Vec& vel,Vec steering,float speed,float dt,float response) {
    const Vec target=steering*speed;
    vel+=(target-vel)*min(1.f,dt*response);
}
Drone* spawn(DroneType type,Vec p) {
    for(auto& drone:run.drones) if(drone.hp<=0 && !(chosen==3 && run.arkDown && &drone==run.drones)) {
        const float hp[]={24,32,38,52,440};
        drone={};
        drone.p=p;
        drone.type=type;
        drone.hp=hp[int(type)]*(night?1.17f:1.f);
        drone.clock=.55f+run.rng.range(0,.70f);
        return &drone;
    }
    return nullptr;
}
void particles(Vec pos,uint16_t color,int count,float speed) {
    for(auto& p:run.sparks) {
        if(count==0) break;
        if(p.life>0) continue;
        const float life=run.rng.range(.12f,.42f);
        p={pos,polar(run.rng.range(0,2*Pi))*run.rng.range(speed*.35f,speed),life,life,color};
        --count;
    }
}
void shot(Vec pos,Vec dir,float speed,float damage,bool player,bool heavy=false) {
    for(auto& bolt:run.bolts) if(bolt.ttl<=0) {
        bolt={pos,dir*speed,2.25f,damage,player,heavy};
        return;
    }
}
void hitDrone(Drone& d,float damage,Vec from) {
    if(d.type==DroneType::Ark) {
        if(run.bossShell) return;
        if(d.stun<=0 && d.motion!=Motion::Recover) damage*=.36f;
    }
    if(d.type==DroneType::Warden&&d.stun<=0 && d.motion!=Motion::Recover &&
       scalar(d.aim,direction(d.p,from))>.10f) {
        particles(d.p+direction(d.p,from)*9,Glass,3,37);
        return;
    }
    d.hp-=damage;
    d.flash=.10f;
    if(d.hp>0) return;
    ++run.destroyed;
    run.flux=min(100.f,run.flux+7);
    particles(d.p,Brass,10,87);
    if(d.type==DroneType::Ark) {
        run.arkDown=true;
        run.flash=.32f;
        particles(d.p,Glass,16,122);
    }
}
void hitShip(float damage,bool tow=false) {
    auto& guard=tow?run.towHit:run.hit;
    if(guard>0) return;
    auto& hp=tow?run.towHp:run.hull;
    hp=max(0.f,hp-damage);
    guard=.36f;
    particles(tow?run.cargo:run.ship,Ruby,9,80);
}
bool inDock(Vec p) { return near(p,Berth,26); }
bool inCharge(Vec p) {
    return inDock(p)||near(p,ChargeStations[chosen],21)||(chosen==3&&near(p,{277,185},20));
}
Vec aimAtHostile() {
    float closest=999999;
    Vec result=run.aim;
    for(const auto& d:run.drones) {
        if(d.hp<=0 || (d.type==DroneType::Ark&&run.bossShell)) continue;
        const auto dist=distance2(run.ship,d.p);
        if(dist>closest||!clearRay(run.ship,d.p)) continue;
        closest=dist;
        result=direction(run.ship,d.p);
    }
    if(chosen==3&&run.bossShell) {
        for(int i=0;i<2;++i) if(!(run.cores&(1<<i))) {
            const auto dist=distance2(run.ship,Pylons[i]);
            if(dist<closest&&clearRay(run.ship,Pylons[i])) {
                closest=dist;
                result=direction(run.ship,Pylons[i]);
            }
        }
    }
    return result;
}
bool hasThreat() {
    for(const auto& drone:run.drones) if(drone.hp>0) return true;
    return false;
}
void groundPylon(int i) {
    run.cores|=1<<i;
    run.bossShell=run.cores!=3;
    particles(Pylons[i],Brass,12,90);
    if(!run.bossShell) {
        run.drones[0].motion=Motion::Recover;
        run.drones[0].clock=1.65f;
        run.flash=.29f;
    }
}
void pulse() {
    run.pulseWait=.7f;
    cue("pulse");
    run.pulseVisual=.42f;
    run.flux-=31;
    run.heat=max(0.f,run.heat-.17f);
    for(auto& d:run.drones) if(d.hp>0&&near(run.ship,d.p,51)&&clearRay(run.ship,d.p)) {
        d.stun=d.type==DroneType::Ark?1.15f:1.85f;
        d.motion=Motion::Recover;
        d.clock=.45f;
        hitDrone(d,13.f,run.ship);
    }
    for(auto& b:run.bolts) if(b.ttl>0&&!b.friendly&&near(run.ship,b.p,58)) {
        particles(b.p,Glass,1,34);
        b.ttl=0;
    }
    if(contract().objective==Objective::Relays) {
        for(int i=0;i<2;++i) if(near(run.ship,RelayPoints[i],31) && !(run.armedRelays&(1<<i))) {
            run.armedRelays|=1<<i;
            particles(RelayPoints[i],Glass,11,90);
            spawn(i==0?DroneType::Chaser:DroneType::Warden,{366,104+32.f*i});
        }
    }
    if(contract().objective==Objective::Carrier) {
        for(int i=0;i<2;++i) if(near(run.ship,Pylons[i],32) && !(run.cores&(1<<i))) groundPylon(i);
    }
}
void fire(const Vec aim) {
    run.fireWait=.146f;
    run.heat+=.092f;
    const Vec muzzle=run.ship+aim*11;
    shot(muzzle,aim,267,9,true);
    particles(muzzle,Brass,2,42);
    if(run.heat>=1.f) {
        run.heat=1;
        run.heatLock=1.24f;
    }
}
void dispatch(Drone& d) {
    const Vec o=d.p+d.aim*9;
    if(d.type==DroneType::Turret) {
        shot(o,rotate(d.aim,-.15f),133,12,false);
        shot(o,d.aim,150,12,false);
        shot(o,rotate(d.aim,.15f),133,12,false);
    } else if(d.type==DroneType::Warden) {
        shot(o,d.aim,111,18,false,true);
    } else if(d.type==DroneType::Ark) {
        if(d.beat%3==0) {
            for(int i=-3;i<=3;++i)
                shot(o,rotate(d.aim,i*.2f),105+7*(3-abs(i)),12,false);
        } else if(d.beat%3==1) {
            for(int i=0;i<10;++i)
                shot(d.p,polar(i*2*Pi/10.f+run.age*.18f),85,10,false);
        } else {
            for(int i=-1;i<=1;++i) shot(o,rotate(d.aim,.105f*i),188,17,false,true);
            if(d.hp<238&&!run.bossShell) {
                spawn(night?DroneType::Warden:DroneType::Chaser,{364,50});
            }
        }
        d.beat++;
    } else shot(o,d.aim,d.type==DroneType::Chaser?121:156,d.type==DroneType::Chaser?10:12,false);
}
Vec droneSteering(Drone& d,Vec target,float range) {
    const Vec direct=direction(d.p,target);
    const float dist=length(target-d.p);
    const bool visible=clearRay(d.p,target);
    Vec steering=direct;
    if(visible&&dist<range*1.06f) {
        const float side=(int(d.p.x/45.f)+d.beat)%2==0?1.f:-1.f;
        steering=direct*(dist<range*.76f?-.65f:.08f)+perpendicular(direct)*side*.79f;
    }
    if(blocked(d.p+steering*17,8)) {
        const Vec left=rotate(direct,Pi*.54f), right=rotate(direct,-Pi*.54f);
        if(!blocked(d.p+left*21,8)) steering=left;
        else if(!blocked(d.p+right*21,8)) steering=right;
        else steering=direct*(-.70f);
    }
    return steering;
}
void tickDrone(Drone& d,float dt) {
    d.flash=max(0.f,d.flash-dt);
    if(d.stun>0) { d.stun-=dt; d.v=d.v*.85f; return; }
    const bool tow=contract().objective==Objective::Tow;
    const Vec target=tow && (d.type==DroneType::Chaser||d.type==DroneType::Turret||
                            (d.beat&1u)!=0) ? run.cargo : run.ship;
    const float range=d.type==DroneType::Chaser?45.f:83.f;
    const bool heldStill=d.type==DroneType::Ark||d.type==DroneType::Turret;
    d.clock-=dt;
    if(d.motion==Motion::Warning) {
        if(!heldStill && d.type==DroneType::Chaser) {
            travel(d.v,d.aim,23,dt,6);
            move(d.p,d.v,dt,7);
        }
        if(d.clock<=0) {
            dispatch(d);
            d.motion=Motion::Recover;
            d.clock=d.type==DroneType::Ark?(d.hp<240?1.10f:1.48f):
                          d.type==DroneType::Turret?1.3f:1.03f;
            if(d.type!=DroneType::Ark) ++d.beat;
        }
        return;
    }
    d.aim=direction(d.p,target);
    if(d.type==DroneType::Ark&&!run.bossShell) {
        const Vec berth={317.f+22.f*sinf(run.age*.83f),122.f+51.f*sinf(run.age*.57f)};
        travel(d.v,direction(d.p,berth),29.f,dt,4.f);
        move(d.p,d.v,dt,17.f);
    }
    if(!heldStill) {
        const float speed=d.type==DroneType::Chaser?48.f:d.type==DroneType::Warden?32.f:37.f;
        travel(d.v,droneSteering(d,target,range),speed,dt,5);
        move(d.p,d.v,dt,7);
    }
    const float maxRange=d.type==DroneType::Ark?319.f:heldStill?173.f:range+47.f;
    if(d.clock<=0&&near(d.p,target,maxRange)) {
        if(d.type==DroneType::Ark || clearRay(d.p,target)) {
            d.motion=Motion::Warning;
            d.clock=d.type==DroneType::Ark?.8f:d.type==DroneType::Warden?.62f:.40f;
        }
    }
    if(!heldStill && !run.shield && near(d.p,run.ship,12)) hitShip(8);
}

void tickBolts(float dt) {
    for(auto& b:run.bolts) if(b.ttl>0) {
        b.ttl-=dt;
        const Vec old=b.p;
        b.p+=b.v*dt;
        if(b.p.x<0||b.p.x>400||b.p.y<30||b.p.y>217||blocked(b.p,1)) {
            if(blocked(b.p,1)) particles(b.p,Purple,2,23);
            b.ttl=0;
            continue;
        }
        if(b.friendly) {
            if(chosen==3&&run.bossShell) {
                for(int i=0;i<2;++i) if(!(run.cores&(1<<i)) && near(b.p,Pylons[i],13)) {
                    run.pylonHp[i]-=b.power;
                    if(run.pylonHp[i]<=0) groundPylon(i);
                    else particles(Pylons[i],Brass,3,54);
                    b.ttl=0;
                    break;
                }
            }
            if(b.ttl<=0) continue;
            for(auto& d:run.drones) if(d.hp>0&&near(b.p,d.p,d.type==DroneType::Ark?22.f:10.f)) {
                hitDrone(d,b.power,old-b.v*.065f);
                b.ttl=0;
                break;
            }
            continue;
        }
        const bool tow=contract().objective==Objective::Tow;
        if(run.shield&&(near(b.p,run.ship,17)||(tow&&near(run.ship,run.cargo,30)&&near(b.p,run.cargo,15)))) {
            b.friendly=true;
            b.power=b.heavy?25:18;
            b.ttl=1.1f;
            b.v=b.v*(-1.22f);
            ++run.reflects;
            particles(b.p,Glass,6,76);
            continue;
        }
        if(near(b.p,run.ship,8)) {
            hitShip(b.power);
            b.ttl=0;
        } else if(tow&&near(b.p,run.cargo,9)) {
            hitShip(b.power*.92f,true);
            b.ttl=0;
        }
    }
}
// The channel changes direction every six seconds. Cross it freely or
// ride the current for extra speed, cooling and a cheaper burst.
float flow() { return sinf(run.age*Pi/6+.8f); }
float channel(float x) {
    return 124.f+23.f*sinf(.024f*x+chosen*1.7f)+7.f*sinf(run.age*.64f+.05f*x);
}
void shipInput(const Input& i,float dt) {
    const bool field=within(i,0,32,400,184);
    if(i.tap&&field) {
        routeHelm({float(i.tx),float(i.ty)});
        run.autoFire=true;
    }
    Vec steer={i.lx,i.ly};
    const bool moving=length2(steer)>.045f;
    if(moving) run.goalSet=false;
    else if(run.goalSet) {
        if(near(run.ship,run.path[run.pathIndex],6.f)) {
            ++run.pathIndex;
            run.goalSet=run.pathIndex<run.pathCount;
        }
        if(run.goalSet) {
            const Vec d=run.path[run.pathIndex]-run.ship;
            steer=unit(d)*min(1.f,length(d)/19.f);
        }
    }
    if(length2(steer)>1) steer=unit(steer);
    const Vec rightStick={i.rx,i.ry};
    const bool manualAim=length2(rightStick)>.09f;
    if(manualAim) run.aim=unit(rightStick);
    if(i.tx<0&&(moving||manualAim||i.buttons!=0)) run.autoFire=false;
    const bool wantsFire=held(i,A)||(run.autoFire&&hasThreat());
    if(!manualAim && wantsFire) run.aim=aimAtHostile();
    else if(!manualAim && moving) run.aim=unit(steer);

    const float surge=flow();
    const bool inWake=fabsf(run.ship.y-channel(run.ship.x))<13.f;
    const bool surfing=inWake&&surge*steer.x>.21f;
    if(surfing) {
        run.coast=min(1.f,run.coast+dt*2.5f);
        run.heat=max(0.f,run.heat-dt*.38f);
    } else run.coast=max(0.f,run.coast-dt*1.3f);
    const float fee=run.coast>.52f?10.f:24.f;
    if(tap(i,103,216,88,24)) run.touchShield=run.touchShield>0?0:1.35f;
    run.shield=(held(i,X)||run.touchShield>0)&&run.flux>1.5f;
    if((press(i,B)||tap(i,11,216,88,24))&&run.flux>=fee&&run.dash<=0) {
        run.flux-=fee;
        cue("rush",fee==10.f);
        run.dash=.21f;
        const Vec dir=length2(steer)>.05f?unit(steer):run.aim;
        run.v=dir*202;
        run.hit=max(run.hit,.21f);
        particles(run.ship,Brass,8,72);
    }
    if((press(i,Y)||tap(i,196,216,94,24))&&run.pulseWait<=0&&run.flux>=31) pulse();

    if(run.shield) run.flux=max(0.f,run.flux-dt*30.f);
    else if(run.dash<=0) run.flux=min(100.f,run.flux+dt*(inCharge(run.ship)?40.f:12.f));
    if(run.dash<=0) {
        const float speed=(run.carrying>=0?86.f:110.f)+run.coast*48;
        travel(run.v,steer,speed*(run.shield?.63f:1.f),dt,8.f);
    } else particles(run.ship,Brass,1,45);
    move(run.ship,run.v,dt,7);
    run.sample+=dt;
    if(run.sample>.017f) {
        run.sample=0;
        for(int j=25;j>0;--j)run.wake[j]=run.wake[j-1];
        run.wake[0]=run.ship;
        run.history=min(26,run.history+1);
    }

    if(wantsFire&&!run.shield&&run.heatLock<=0&&run.fireWait<=0) fire(run.aim);
    const bool engaged=wantsFire&&!run.shield;
    run.heat=max(0.f,run.heat-dt*(engaged&&run.heatLock<=0?.25f:.59f));
}
void reinforce() {
    if(run.reinforcement>run.age) return;
    const auto obj=contract().objective;
    if(obj==Objective::Carrier&&run.wave>=3) return;
    if(obj!=Objective::Carrier&&run.wave>=5) return;
    const int wave=run.wave++;
    run.reinforcement=run.age+(obj==Objective::Tow?8.5f:13.f)*(night?.73f:1.f);
    const Vec entry=wave%2==0?Vec{360,197}:Vec{374,49};
    spawn(wave%3==2?DroneType::Warden:wave%2==0?DroneType::Chaser:DroneType::Gunner,entry);
    if((obj==Objective::Tow && (wave&1)==1)||night)
        spawn(wave%2==0?DroneType::Gunner:DroneType::Chaser,{343,47});
}
bool objective(float dt) {
    switch(contract().objective) {
        case Objective::Recover:
            if(run.carrying<0) {
                for(int i=0;i<2;++i) if(!(run.delivered&(1<<i)) && near(run.ship,Cells[i],14)) {
                    run.carrying=i;
                    cue("core");
                    particles(Cells[i],Brass,9,64);
                }
            }
            if(run.carrying>=0 && inDock(run.ship)) {
                run.delivered|=1<<run.carrying;
                cue("dock");
                run.carrying=-1;
                run.hull=min(100.f,run.hull+24);
                particles(Berth,Glass,10,70);
                if(run.delivered!=3) spawn(DroneType::Warden,{209,171});
            }
            return run.delivered==3;
        case Objective::Tow:
            if(run.towMark>=int(sizeof(TowRoute)/sizeof(TowRoute[0]))) return true;
            if(near(run.ship,run.cargo,46)) {
                if(run.towLock>0) { run.towLock=max(0.f,run.towLock-dt); return false; }
                const auto delta=TowRoute[run.towMark]-run.cargo;
                const float dist=length(delta), step=31.f*dt;
                if(dist<step+1.1f) {
                    run.cargo=TowRoute[run.towMark++];
                    if(run.towMark==2||run.towMark==3) {
                        run.towLock=night?4.2f:3.4f;
                        const Vec gate=run.towMark==2?Vec{165,46}:Vec{365,168};
                        spawn(run.towMark==2?DroneType::Chaser:DroneType::Warden,gate);
                    }
                } else run.cargo+=delta*(step/max(1.f,dist));
            }
            return run.towMark>=int(sizeof(TowRoute)/sizeof(TowRoute[0]));
        case Objective::Relays:
            for(int i=0;i<2;++i) if((run.armedRelays&(1<<i)) && !(run.activeRelays&(1<<i))) {
                const bool inRange=near(run.ship,RelayPoints[i],36);
                if(inRange) run.relayCharge[i]+=dt;
                else run.relayCharge[i]=max(0.f,run.relayCharge[i]-dt*.22f);
                if(run.relayCharge[i]>=(night?4.5f:3.25f)) {
                    run.activeRelays|=1<<i;
                    particles(RelayPoints[i],Glass,12,88);
                }
            }
            return run.activeRelays==3;
        case Objective::Carrier:
            return run.arkDown;
    }
    return false;
}
void finish(bool won) {
    if(!won) { screen=Screen::Lost;return; }
    clears|=1u<<chosen;
    deckWrite("g4Routes",clears);
    if(night) {
        nightClears|=1u<<chosen;
        deckWrite("g4Night",nightClears);
    }
    if(run.hull>=62.f && run.age<StageSeconds[chosen]*.61f &&
       (chosen!=1||run.towHp>=62.f)) {
        medals|=1u<<chosen;
        deckWrite("g4Marks",medals);
    }
    screen=chosen==MissionCount-1?Screen::Ending:Screen::Clear;
}
void step(float dt,const Input& i) {
    run.age+=dt;
    run.hit=max(0.f,run.hit-dt);
    run.towHit=max(0.f,run.towHit-dt);
    run.fireWait=max(0.f,run.fireWait-dt);
    run.pulseWait=max(0.f,run.pulseWait-dt);
    run.heatLock=max(0.f,run.heatLock-dt);
    run.dash=max(0.f,run.dash-dt);
    run.pulseVisual=max(0.f,run.pulseVisual-dt);
    run.flash=max(0.f,run.flash-dt);
    run.touchShield=max(0.f,run.touchShield-dt);
    shipInput(i,dt);
    for(auto& d:run.drones) if(d.hp>0) tickDrone(d,dt);
    tickBolts(dt);
    for(auto& p:run.sparks) if(p.life>0) { p.life-=dt; p.p+=p.v*dt; }
    reinforce();
    const bool done=objective(dt);
    if(run.hull<=0 || run.towHp<=0 || run.age>=StageSeconds[chosen]) finish(false);
    else if(done) finish(true);
}
void deploy() {
    run=Run{};
    run.reinforcement=contract().objective==Objective::Tow?4.8f:9.f;
    if(night) { run.flux=72; run.hull=90; }
    run.rng.value+=uint32_t(chosen)*0x50fe43u;
    const auto& c=contract();
    for(int i=0;i<c.arrivalCount;++i) spawn(c.arrivals[i].type,{c.arrivals[i].x,c.arrivals[i].y});
    screen=Screen::Run;
}

void diamond(int x,int y,int r,uint16_t c) {
    quad({float(x),float(y-r)},{float(x+r),float(y)},{float(x),float(y+r)},{float(x-r),float(y)},c);
}
void skiff(Vec p,Vec heading,float size,uint16_t paint,bool lit) {
    const Vec side=perpendicular(heading);
    const Vec nose=p+heading*(12*size);
    const Vec tail=p-heading*(9*size);
    const Vec fin=p-heading*(4*size);
    const Vec spread=side*(7.8f*size);
    const Vec hullSide=side*(3.5f*size);
    const auto dark=mix(paint,Ink,.58f);
    quad(nose,fin+spread,tail,nose-hullSide,dark);
    triangle(nose,tail,fin-spread,dark);
    quad(nose,p+hullSide,tail,p-hullSide,paint);
    triangle(nose,p+hullSide,p+heading*(2.7f*size),mix(paint,Chalk,.45f));
    const Vec eye=p+heading*(3*size);
    fillEllipse(eye.x,eye.y,size*1.7f,size*1.7f,lit?Chalk:Ink);
    const Vec ridge=p+heading*(9*size)+side*.8f;
    stroke(eye.x,eye.y,ridge.x,ridge.y,size*.65f,mix(paint,Chalk,.65f));
    if(lit) {
        const auto tip=tail-heading*(3.3f*size);
        const Vec jet=tip-heading*(3.3f*size);
        stroke(tail.x,tail.y,jet.x,jet.y,size*2.8f,mix(paint,Glass,.45f));
        stroke(tail.x,tail.y,tip.x,tip.y,size,Glass);
    }
}
// The open side of the berth always faces the channel. Its lamps switch
// from teal to amber when there's cargo to unload.
void homePier(float t) {
    int x=pixel(Berth.x), y=pixel(Berth.y);
    const auto light=run.carrying>=0?Brass:Glass;
    const auto planks=rgb(0x685155), rim=rgb(0xb58462);
    rect(x-25,y-22,10,45,Ink);
    for(int i=-20;i<22;i+=3) {
        rect(x-24,y+i,8,2,planks);
        line(x-24,y+i,x-23,y+i,rim);
    }
    for(int sign:{-1,1}) {
        const int py=y+sign*17;
        rect(x-22,py-4,36,9,Ink);
        for(int j=-21;j<13;j+=3) {
            rect(x+j,py-3,2,7,planks);
            line(x+j,py-3,x+j,py-2,rim);
        }
        line(x-14,py-3*sign,x+11,py-3*sign,mix(light,Ink,.28f));
        for(int lamp:{-19,1,12}) {
            rect(x+lamp-2,py-3,4,6,Ink);
            dot(x+lamp,py,2,mix(light,Ink,.6f));
            dot(x+lamp,py,1,light);
        }
    }
    if(run.carrying<0) return;
    for(int j=0;j<3;j++) {
        float f=fmodf(t*1.62f+j*.33f,1.f);
        float dx=x+26-22*f;
        for(int d:{-1,1}) stroke(dx,y,dx+4,y+d*4,1.6f,mix(Brass,Ink,.68f*f));
    }
}
void chargeBuoy(Vec p,float t) {
    const int x=pixel(p.x),y=pixel(p.y);
    const float phase=t*1.68f;
    const bool charging=near(run.ship,p,21);
    const auto light=charging?Chalk:Glass;
    // Spars, markers and the broken reflection of a glass insulator.
    for(int j=0;j<8;j++) {
        const int start=x-3+pixel(sinf(phase*3+j)*2);
        line(start,y+7+j,start+6-j/2,y+7+j,mix(light,Ink,.52f+j*.049f));
        ring(x,y,20,mix(light,Ink,charging?.3f:.64f),j*Pi/4+phase*.2f,.35f);
    }
    int py=y+pixel(1.3f*sinf(phase));
    ellipse(x,py+4,10,4,Ink);
    ellipse(x,py+3,8,3,mix(Glass,Ink,.61f));
    ellipse(x,py+2,6,2,Ink);
    for(int d:{-1,1}) {
        stroke(x+d*6,py+2,x+d*3,py-7,1.8f,rgb(0x54737d));
        dot(x+d*6,py+2,1,light);
    }
    rect(x-2,py-6,5,9,Ink);
    for(int n=0;n<3;n++) rect(x-1,py-2*n,3,1,charging||n<=int(phase*3)%3?light:Purple);
    rect(x-3,py-9,7,3,Ink);
    dot(x,py-8,2,light);
    dot(x,py-9,1,Chalk);
}
void amberCore(Vec p,float t) {
    const int x=pixel(p.x),y=pixel(p.y);
    const auto gold=rgb(0xffcd68),shade=rgb(0x9a5136);
    const int cy=y+pixel(sinf(t*2.4f)*1.5f);
    for(int j=0;j<4;j++) {
        ring(x,y,14,mix(Brass,Ink,.26f),j*Pi*.5f+.09f,.64f);
        int start=x-4+pixel(sinf(t*6+j)*2);
        line(start,y+8+j,start+8-j,y+8+j,mix(Brass,Ink,.53f+j*.11f));
    }
    diamond(x,cy,10,Ink);
    diamond(x,cy,8,shade);
    diamond(x,cy-1,7,Brass);
    triangle({p.x-7,cy-1.f},{p.x,cy-8.f},{p.x,cy+3.f},gold);
    triangle({p.x+7,cy-1.f},{p.x,cy+6.f},{p.x,cy+1.f},shade);
    diamond(x,cy-1,3,Chalk);
    const int glint=1+pixel(1.6f*(1+sinf(t*3)));
    line(x+3,cy-5-glint,x+3,cy-5+glint,Chalk);
    line(x+3-glint,cy-5,x+3+glint,cy-5,Chalk);
}
void vessel(const Drone& d,float time) {
    const int x=pixel(d.p.x),y=pixel(d.p.y);
    auto paint=d.flash>0?Chalk:d.stun>0?Glass:Ruby;
    if(d.type==DroneType::Ark) {
        const float angle=time*1.25f;
        const uint16_t base=rgb(0x452343);
        ellipse(x+3,y+4,24,13,Ink);
        for(int i=0;i<3;++i) {
            const Vec a=polar(angle+i*(2*Pi/3));
            const Vec b=perpendicular(a);
            const Vec tip=d.p+a*29;
            const Vec neck=d.p+a*12;
            quad(tip,neck+b*10,d.p-a*8,neck-b*10,mix(base,paint,.35f));
            line(pixel(tip.x),pixel(tip.y),pixel(neck.x),pixel(neck.y),paint);
        }
        dot(x,y,15,base);
        ring(x,y,13,paint);
        diamond(x,y,7,paint);
        dot(x,y,3,Chalk);
        if(run.bossShell) ring(x,y,23,Glass,angle,Pi*1.67f);
        return;
    }
    ellipse(x+2,y+2,11,5,Ink);
    if(d.type==DroneType::Turret) {
        diamond(x,y,9,mix(paint,Ink,.38f));
        const Vec tip=d.p+d.aim*11;
        line(x,y,pixel(tip.x),pixel(tip.y),paint);
        dot(x,y,3,paint);
        return;
    }
    skiff(d.p,d.aim,d.type==DroneType::Warden?.92f:.74f,paint,d.stun<=0);
    if(d.type==DroneType::Warden&&d.stun<=0&&d.motion!=Motion::Recover) {
        const float angle=atan2f(d.aim.y,d.aim.x);
        ring(x,y,12,Glass,angle-.90f,1.80f);
    }
}
void beacon(Vec p,int mark,bool powered,float t) {
    const auto c=powered?Brass:Glass;
    diamond(pixel(p.x),pixel(p.y),4,c);
    const int x=pixel(p.x),y=pixel(p.y);
    ring(x,y,31,mix(contract().trim,c,.43f),t*.42f+mark,Pi*1.57f);
    ring(x,y,27,mix(contract().trim,c,.22f),-t*.29f,Pi*.76f);
    for(int n=-1;n<=1;n+=2) {
        line(x+n*8,y+9,x+n*8,y-6,mix(c,Ink,.35f));
        line(x+n*8,y-6,x+n*3,y-11,c);
    }
    diamond(x,y-3,powered?6:3,c);
    if(powered) dot(x,y-3,2,Chalk);
}
void wallArt(const Wall& w,int index,float t) {
    const auto& c=contract();
    rect(w.x+3,w.y+4,w.w,w.h,rgb(0x15192c));
    rect(w.x,w.y,w.w,w.h,c.slab);
    rect(w.x,w.y,w.w,2,mix(c.slab,c.trim,.49f));
    rect(w.x,w.y,2,w.h,mix(c.slab,c.trim,.32f));
    rect(w.x+w.w-3,w.y+2,3,w.h-2,mix(c.slab,Ink,.46f));
    for(int y=w.y+8;y<w.y+w.h-4;y+=9) {
        line(w.x+6,y,w.x+w.w-6,y,mix(c.slab,Ink,.29f));
    }
    // The same collision footprints carry market stalls, cranes and dry docks.
    const int x=w.x,y=w.y,r=x+w.w-1,b=y+w.h-1,m=x+w.w/2;
    const auto lit=rgb(0xffc178), dark=rgb(0x17172e);
    const int kind=(index+chosen)%3;
    if(kind==0) {
        for(int k=y+4;k<b-5;k+=11) {
            const auto fabric=(k%2)?rgb(0xae4c45):rgb(0x52658c);
            rect(x+3,k,w.w-6,7,dark);
            for(int j=x+4;j<r-4;j+=4) {
                rect(j,k+1,2,4,lit);
                rect(j,k-1,4,3,(j/4)%2?fabric:mix(fabric,lit,.5f));
                line(j,k+2,j+2,k+2,mix(fabric,Ink,.54f));
            }
            for(int side:{x+2,r-2}) {
                dot(side,k+4,2,rgb(0xd15339));
                dot(side,k+4,1,lit);
            }
        }
    } else if(kind==1) {
        const int cy=y+w.h/2;
        const int rad=min(9,min(w.w,w.h)/2-2);
        for(int j=y+3;j<b-2;j+=4) line(x+3,j,r-3,j,mix(Glass,c.slab,.85f));
        dot(m,cy,rad,dark);
        ring(m,cy,rad,Brass);
        ring(m,cy,rad-3,mix(Brass,dark,.4f));
        const float boom=.74f+sinf(t*.63f+index)*.42f;
        Vec tip={m+cosf(boom)*(rad+5),cy-sinf(boom)*(rad+5)};
        stroke(m,cy,tip.x,tip.y,4.3f,dark);
        stroke(m,cy,tip.x,tip.y,2.1f,Brass);
        dot(m,cy,3,Glass);dot(m,cy,2,Ink);
        line(pixel(tip.x),pixel(tip.y),pixel(tip.x),pixel(tip.y)+6,lit);
        dot(pixel(tip.x),pixel(tip.y)+6,1,Brass);
    } else {
        rect(x+3,y+3,w.w-6,w.h-6,dark);
        for(int k=y+5;k<b-5;k+=8) {
            const auto hue=(k/8)%2?rgb(0xaf4549):rgb(0x426d81);
            rect(x+5,k,w.w-10,6,hue);
            line(x+5,k,r-5,k,mix(hue,lit,.53f));
            for(int j=x+7;j<r-6;j+=4)line(j,k+1,j,k+5,mix(hue,dark,.45f));
        }
    }
    for(int xx:{x+1,r-1})for(int yy:{y+1,b-1}) {
        dot(xx,yy,2,dark);
        dot(xx,yy,1,fmodf(t+index*.61f,1.8f)<.26f?Chalk:Brass);
    }
}
void board(float t) {
    const auto& c=contract();
    landscape(4,t,run.age,chosen);
    const float surge=flow();
    const int direction=surge>0?1:-1;
    for(int i=-2;i<24;++i) {
        const float x=i*20-15-44.f*cosf(run.age*Pi/6+.8f);
        float y=channel(x);
        for(int side:{-1,1}) {
            auto ink=mix(c.floor,Glass,.21f+fabsf(surge)*.25f);
            stroke(x-3*direction,y+side*4,x+2*direction,y,.85f,ink);
            stroke(x-4,y+side*12,x+4,y+side*12,.65f,ink);
        }
    }
    for(int j=1;j<run.history;++j) {
        const auto a=run.wake[j-1],b=run.wake[j];
        if(length2(a-b)<.03f) continue;
        auto perpendicular=unit(Vec{b.y-a.y,a.x-b.x});
        for(int side:{-1,1}) {
            auto shift=perpendicular*((3.2f+.28f*j)*side);
            auto color=mix(run.coast>.5f?Brass:Glass,c.floor,j/26.f);
            stroke(a.x+shift.x,a.y+shift.y,b.x+shift.x,b.y+shift.y,1.4f-j*.036f,color);
        }
    }
    for(int i=0;i<c.wallCount;++i) wallArt(c.walls[i],i,t);
    homePier(t);
    chargeBuoy(ChargeStations[chosen],t);
    if(chosen==3) chargeBuoy({277,185},t+.84f);
    if(c.objective==Objective::Recover) {
        for(int i=0;i<2;++i) if(!(run.delivered&(1<<i))&&run.carrying!=i)
            amberCore(Cells[i],t+i);
    } else if(c.objective==Objective::Tow) {
        for(int i=1;i<int(sizeof(TowRoute)/sizeof(TowRoute[0]));++i) {
            const auto from=TowRoute[i-1],to=TowRoute[i];
            for(int mark=0;mark<7;++mark) {
                const Vec at=from+(to-from)*(mark/7.f);
                dot(pixel(at.x),pixel(at.y),1,mix(c.floor,Glass,.55f));
            }
        }
        const int x=pixel(run.cargo.x),y=pixel(run.cargo.y);
        ring(x,y,45,mix(c.floor,Glass,.38f),t*.47f,Pi*1.6f);
        ellipse(x+2,y+3,15,8,Ink);
        roundPanel(x-13,y-7,27,15,3,mix(Glass,Ink,.27f));
        rect(x-8,y-5,17,3,Glass);
        rect(x+1,y+2,8,2,Brass);
        if(run.towLock>0) ring(x,y,21,Brass,-Pi*.5f,Pi*2*(1-run.towLock/(night?4.2f:3.4f)));
        if(near(run.ship,run.cargo,46)) {
            const auto local=run.ship+(run.cargo-run.ship)*.37f;
            line(pixel(local.x),pixel(local.y),x,y,mix(c.floor,Glass,.68f));
        }
    } else {
        const auto* spots=c.objective==Objective::Relays?RelayPoints:Pylons;
        const int bits=c.objective==Objective::Relays?run.activeRelays:run.cores;
        for(int i=0;i<2;++i) {
            const bool active=(bits&(1<<i))==0;
            const int x=pixel(spots[i].x),y=pixel(spots[i].y);
            beacon(spots[i],i,active,t);
            if(c.objective==Objective::Relays && active && (run.armedRelays&(1<<i)))
                ring(x,y,23,Glass,-Pi*.5f,run.relayCharge[i]/(night?4.5f:3.25f)*Pi*2);
            if(c.objective==Objective::Carrier && active)
                bar(x-9,y+10,18,2,run.pylonHp[i]/43,Brass,Ink);
        }
    }

    for(const auto& d:run.drones) if(d.hp>0) {
        if(d.motion==Motion::Warning && d.stun<=0) {
            const auto tone=mix(c.floor,Brass,.53f+(!blocked(d.p,1)?.19f:0));
            const int radius=d.type==DroneType::Ark?29:12;
            ring(pixel(d.p.x),pixel(d.p.y),radius,tone,t*3.1f,Pi*1.31f);
            if(d.type==DroneType::Ark&&d.beat%3==1) {
                ring(pixel(d.p.x),pixel(d.p.y),38,tone);
            } else {
                for(int k=1;k<8;++k) {
                    const Vec target=d.p+d.aim*(k*(d.type==DroneType::Ark?14.f:11.f));
                    if(!blocked(target,1)) dot(pixel(target.x),pixel(target.y),k%2==0?1:0,tone);
                }
            }
        }
        vessel(d,t);
    }
    for(const auto& b:run.bolts) if(b.ttl>0) {
        const auto tone=b.friendly?Brass:b.heavy?Ruby:rgb(0xffabc1);
        const Vec from=b.p-b.v*.024f;
        line(pixel(from.x),pixel(from.y),pixel(b.p.x),pixel(b.p.y),tone);
        dot(pixel(b.p.x),pixel(b.p.y),b.heavy?2:1,tone);
    }
    for(const auto& p:run.sparks) if(p.life>0) {
        dot(pixel(p.p.x),pixel(p.p.y),1,mix(c.floor,p.tint,p.life/p.span));
    }
    if(run.goalSet) ring(pixel(run.goal.x),pixel(run.goal.y),5,mix(c.floor,Glass,.6f),t*2,Pi*1.4f);
    if(run.pulseVisual>0) {
        const float rise=1-run.pulseVisual/.42f;
        ring(pixel(run.ship.x),pixel(run.ship.y),max(4,pixel(56.f*rise)),mix(Glass,c.floor,rise*.76f),0,Pi*2);
    }
    const int x=pixel(run.ship.x),y=pixel(run.ship.y);
    if(run.carrying>=0) {
        const Vec trailing=run.ship-run.aim*13;
        diamond(pixel(trailing.x),pixel(trailing.y),5,Brass);
    }
    if(run.shield) {
        ring(x,y,17,Glass,t*2.9f,Pi*1.85f);
        ring(x,y,14,mix(Glass,c.floor,.42f),-t*1.5f,Pi*1.61f);
    }
    fillEllipse(run.ship.x+2,run.ship.y+2,12,6,Ink);
    const uint16_t craft=run.hit>0 && int(t*21)%2==0?Chalk:Brass;
    const Vec side={-run.aim.y,run.aim.x};
    for(int k:{-1,1}) {
        auto nacelle=run.ship+side*(k*5.f);
        auto tail=nacelle-run.aim*9.f, head=nacelle+run.aim*4.f;
        stroke(tail.x,tail.y,head.x,head.y,4.3f,Ink);
        stroke(tail.x,tail.y,head.x,head.y,2.3f,craft);
        auto jet=tail-run.aim*(3+length(run.v)*.067f+sinf(t*26));
        stroke(tail.x,tail.y,jet.x,jet.y,1.6f,Glass);
    }
    skiff(run.ship,run.aim,1.16f,craft,true);
    if(run.flash>.12f) frame(0,31,400,186,mix(Glass,Brass,.46f));
}
void meter(int x,int y,int width,const char* label,float value,uint16_t ink) {
    text(x,y,label,mix(Dim,ink,.29f));
    bar(x,y+12,width,3,value,ink,Panel);
}
int ones(int v) { return (v&1)+((v>>1)&1); }
void hud(bool touch) {
    rect(0,0,400,31,Void);
    rect(0,215,400,25,Void);
    text(10,5,contract().name,Chalk);
    const int clock=max(0,int(ceilf(StageSeconds[chosen]-run.age)));
    char timer[16];
    snprintf(timer,sizeof(timer),"%d:%02d",clock/60,clock%60);
    text(10,18,timer,clock<20?Ruby:Dim);
    if(run.coast>.52f) text(75,17,"Surfing",Glass);
    meter(152,6,53,"Hull",run.hull/100.f,Brass);
    meter(216,6,53,"Flux",run.flux/100.f,Glass);
    meter(280,6,49,"Heat",run.heat,run.heatLock>0?Ruby:Brass);
    if(contract().objective==Objective::Tow) {
        char label[29];
        snprintf(label,sizeof(label),"%d%%",int(run.towHp+.5f));
        centered(351,6,label,run.towHp<34?Ruby:Glass);
        bar(338,19,27,2,run.towHp/100.f,Glass,Panel);
    }
    if(touch) {
        const char* pulseText=run.flux<31?"Pulse  -":"Pulse";
        const bool ready=run.flux>=(run.coast>.52f?10:24);
        capsule(12,217,86,"Burst",ready?Panel:Ink,ready?Brass:Dim);
        capsule(104,217,86,"Reflect",run.shield?Glass:Panel,run.shield?Ink:Glass);
        capsule(196,217,94,pulseText,Panel,run.flux>=31?Chalk:Dim);
    }
    char objectiveText[43];
    const auto obj=contract().objective;
    if(obj==Objective::Recover) {
        snprintf(objectiveText,sizeof(objectiveText),"Dock %d/2",ones(run.delivered));
        if(!touch) {
            const char* detail=run.carrying>=0?"Return to the west dock":"Recover the two amber cores";
            text(10,224,detail,Dim);
        }
    } else if(obj==Objective::Tow) {
        snprintf(objectiveText,sizeof(objectiveText),"Leg %d/4",min(4,run.towMark));
        if(!touch) text(10,224,"Stay inside the tow ring",Dim);
    } else if(obj==Objective::Relays) {
        snprintf(objectiveText,sizeof(objectiveText),"Relays %d/2",ones(run.activeRelays));
        if(!touch) text(10,224,run.armedRelays!=run.activeRelays?"Hold inside the armed ring":"Pulse inside both relay rings",Dim);
    } else {
        if(run.bossShell) snprintf(objectiveText,sizeof(objectiveText),"Pylons %d/2",ones(run.cores));
        else snprintf(objectiveText,sizeof(objectiveText),"Carrier %d%%",max(0,int(run.drones[0].hp*100.f/(night?514.8f:440.f))));
        if(!touch) text(10,224,run.bossShell?"Ground the pylons to break its shield":"Stay mobile and make the shots count",Dim);
    }
    right(389,224,objectiveText,Chalk);
}
void chart(float time,bool touch) {
    gradient(0,0,400,240,Void,rgb(0x272045));
    text(14,9,"Ghostfreight",Chalk,true);
    text(15,38,night?"Night shift":"Coastal contracts",Brass);
    if(clears==15u) capsule(267,15,95,night?"Night shift":"Day shift",night?Brass:Raised,night?Ink:Chalk);
    for(int i=0;i<MissionCount;++i) {
        const int y=60+i*34;
        const bool active=chosen==i;
        const bool open=unlocked(i);
        roundPanel(12,y,212,28,7,active?mix(Brass,Ink,.55f):mix(Panel,Void,.23f));
        if(active) rect(17,y+7,2,14,Brass);
        diamond(25,y+14,3,open?Brass:Dim);
        text(34,y+7,Contracts[i].name,open?Chalk:Dim);
        if(cleared(i)) {
            if(night) right(214,y+7,nightClears&(1u<<i)?"Clear":"Ready",Brass);
            else right(214,y+7,medals&(1u<<i)?"Gold":"Clear",Brass);
        }
        else if(!open) right(214,y+7,"Locked",Dim);
    }
    cover(3,234,55,154,92,time);
    const char* lines[]={"Extract both cores","Escort the signal tow","Ground both relays","Challenge the carrier"};
    text(235,156,lines[chosen],Chalk);
    capsule(246,193,136,unlocked(chosen)?"Launch":"Locked",unlocked(chosen)?Brass:Raised,Ink);
    if(touch) {
        capsule(13,217,69,"Back",Panel,Chalk);
    } else {
        key(14,219,"B","Library");
    }
}
void result(float time,bool touch) {
    art(0,0,400,240,time,true);
    roundPanel(36,40,328,160,13,mix(Void,Ink,.32f));
    const char* title=screen==Screen::Ending?"The coast is listening":screen==Screen::Lost?"Signal lost":"Contract complete";
    centered(200,53,title,Chalk,true);
    const char* subtitle=screen==Screen::Ending?"The blockade is down. The signal goes out.":contract().name;
    centered(200,85,subtitle,screen==Screen::Lost?Ruby:Brass);
    char stats[67];
    snprintf(stats,sizeof(stats),"%d drones  /  %d deflections  /  %ds",
             run.destroyed,run.reflects,int(run.age+.5f));
    centered(200,111,stats,Dim);
    if(screen!=Screen::Lost && (medals&(1u<<chosen))) centered(200,129,"Gold contract",Brass);
    capsule(65,157,125,touch?"Chart":"B  Chart",Raised,Chalk);
    const char* label=screen==Screen::Lost?"Retry":screen==Screen::Ending?"Replay":"Continue";
    capsule(210,157,125,label,Brass,Ink);
}
} // namespace

void art(int x,int y,int w,int h,float time,bool wide) {
    const RasterClip artBounds(x,y,w,h);
    gradient(x,y,w,h,rgb(0x22254b),rgb(0x702c5a));
    const int right=x+w, bottom=y+h;
    const int sunX=x+w*(wide?81:67)/100;
    const int sunY=y+h*39/100;
    const int sunRadius=max(5,h*27/100);
    dot(sunX,sunY,sunRadius,rgb(0xe7877d));
    dot(sunX,sunY,max(2,sunRadius-3),rgb(0xffbf86));
    for(int i=0;i<4;++i) {
        const int yy=sunY+sunRadius/4+i*max(1,sunRadius/4);
        if(yy<sunY+sunRadius) rect(sunX-sunRadius,yy,2*sunRadius,max(1,h/65),rgb(0x824165));
    }
    const int horizon=y+h*66/100;
    for(int i=0;i<11;++i) {
        const int ww=max(1,w*(3+(i%3))/100);
        const int xx=x+i*w/10;
        const int ht=max(2,h*(10+(i*7)%28)/100);
        rect(xx,horizon-ht,ww,ht,rgb(0x2d274f));
        rect(xx+ww/2,horizon-ht-max(1,h/30),max(1,ww/7),max(1,h/27),rgb(0x2d274f));
        if(w>70 && i>4) rect(xx+ww/3,horizon-ht/2,max(1,ww/4),1,Brass);
    }
    gradient(x,horizon,w,bottom-horizon,rgb(0x30264d),rgb(0x15192e));
    for(int i=0;i<7;++i) {
        const int lineY=horizon+1+i*max(1,(bottom-horizon)/7);
        line(x,lineY,right-1,lineY,mix(Purple,Ink,.65f-.07f*(i%3)));
    }
    const Vec at={float(x)+w*(wide?.74f:.62f),float(y)+h*.63f+sinf(time*2.7f)*min(2.f,h*.015f)};
    const Vec aim=polar(-.46f);
    const float size=max(.30f,h*.024f);
    for(int i=0;i<10;++i) {
        const float wobble=sinf(time*4.1f+i)*h*.014f;
        const Vec p=at-aim*((14+i*4)*size)+Vec{0,wobble};
        const uint16_t tone=mix(Brass,Ink,i/10.f);
        rect(pixel(p.x),pixel(p.y),max(1,int(size*(3+i%2))),max(1,int(size*.67f)),tone);
    }
    skiff(at,aim,size,Brass,true);
    if(wide) {
        for(int i=0;i<11;++i) {
            const int shadeX=x+i*w*5/100;
            const int ww=max(1,w*5/100);
            const float blend=i/11.f;
            const auto shade=mix(rgb(0x101427),rgb(0x33304e),blend);
            if(i<5) rect(shadeX,y,ww,h,shade);
            else {
                for(int k=0;k<8;++k) {
                    const int yy=y+k*h/8;
                    const auto c=mix(shade,rgb(0x4b3356),k/13.f);
                    rect(shadeX,yy,ww,max(1,h/8-((i-5)>1?2:0)),c);
                }
            }
        }
    }
}

void start() {
    const uint32_t stored=deckRead("g4Routes");
    clears=0;
    while(clears<15u&&(stored&(clears+1u))!=0) clears=(clears<<1u)|1u;
    medals=deckRead("g4Marks")&clears;
    nightClears=deckRead("g4Night")&15u;
    night=false;
    chosen=0;
    while(chosen<MissionCount-1&&cleared(chosen)) ++chosen;
    screen=Screen::Chart;
    nav.clear();
}

// Start at the saved or first unlocked location when opened from the web.
void playNow() {
    deploy();
}

void update(const Input& input,float dt,uint32_t now) {
    if(screen==Screen::Chart) {
        if(clears==15u&&(press(input,X)||tap(input,267,15,95,22))) {
            night=!night;
            chosen=0;
            return;
        }
        const int move=nav.step(input.ly,now);
        chosen=max(0,min(MissionCount-1,chosen+move));
        if(tap(input,12,60,212,130)) {
            const int relative=input.ty-60;
            const int index=relative/34;
            if(index<MissionCount&&relative%34<28) {
                if(index==chosen && unlocked(chosen)) deploy();
                else chosen=index;
            }
        } else if((press(input,A)||tap(input,246,190,136,28))&&unlocked(chosen)) deploy();
        return;
    }
    if(screen!=Screen::Run) {
        if(press(input,B)||tap(input,65,154,126,27)) {
            screen=Screen::Chart;
            nav.clear();
        } else if(press(input,A)||tap(input,210,154,126,27)) {
            if(screen==Screen::Clear) ++chosen;
            else if(screen==Screen::Ending) chosen=0;
            deploy();
        }
        return;
    }
    const float total=limit(dt,0.f,.1f);
    if(total<=0) return;
    constexpr float Slice=.017f;
    float rem=total;
    Input immediate=input;
    do {
        const float slice=min(rem,Slice);
        step(slice,immediate);
        immediate.pressed=0;
        immediate.tap=false;
        rem-=slice;
    } while(rem>.0001f&&screen==Screen::Run);
}
void draw(float time,bool touch) {
    if(screen==Screen::Chart) chart(time,touch);
    else if(screen==Screen::Run) {
        board(time);
        hud(touch);
    } else result(time,touch);
}
bool backRequested(const Input& input) {
    return screen==Screen::Chart&&(press(input,B)||tap(input,12,213,72,26));
}
uint32_t record() {
    const uint32_t stored=deckRead("g4Routes");
    uint32_t result=0;
    while(result<MissionCount&&(stored&(1u<<result))!=0) ++result;
    return result;
}
const char* recordLabel() { return "Contracts cleared"; }
const char* controls() {
    return "WASD helm, IJKL aim, Z fire, X burst, hold C reflect, V pulse. Follow the arrows in the current to cool off. While surfing, a burst only costs 10 flux.";
}

} // namespace game4
