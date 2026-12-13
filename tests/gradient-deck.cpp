#include <cassert>
#include <iostream>
#include <map>
#include <vector>

// Exercise the actual game state without exporting test hooks in the player.
#include "game1.cpp"
#include "game2.cpp"
#include "game3.cpp"
#include "game4.cpp"
#include "game5.cpp"

// Use in-memory saves and omit cover art in this native test.
std::map<std::string,uint32_t> settings;
std::map<std::string,std::vector<uint8_t>> savedData;
uint32_t deckRead(const char* key){return settings[key];}
void deckWrite(const char* key,uint32_t value){settings[key]=value;}
bool deckReadBytes(const char* key,void* data,size_t n){
    if(savedData[key].size()!=n) return false;
    memcpy(data,savedData[key].data(),n);
    return true;
}
void deckWriteBytes(const char* key,const void* data,size_t n){
    auto bytes=static_cast<const uint8_t*>(data);
    savedData[key]={bytes,bytes+n};
}
namespace deck {
void cover(int,int,int,int,int,float){}
void featuredCover(int,int,int,int,int,float){}
}
// Search the puzzle space independently of the player interface. Every
// receiver must match on both phases with one common arrangement.
bool solve(int cell) {
    using namespace game5;
    while(cell<Cells && orientations(game.tiles[cell].part)==1) ++cell;
    if(cell==Cells) {
        for(int phase=0;phase<phaseTotal();++phase){
            BeamField field;
            trace(phase,field);
            if(field.matched!=game.receiverCount) return false;
        }
        return true;
    }
    auto& tile=game.tiles[cell];
    for(int angle=0;angle<orientations(tile.part);++angle) {
        tile.angle=angle;
        if(solve(cell+1)) return true;
    }
    return false;
}

int main(){
 static uint16_t buffer[1200*720];
 setRasterBuffer(buffer,1200,720,3);
 {
    using namespace game1;
    start();startMission();
    assert(game.hero==0);
    auto& ward=game.units[0];ward.hp-=3;
    game.cursor=lamps[0][0];
    assert(legal(Action::Walk,game.cursor));
    perform(Action::Walk);
    assert(ward.ap==2 && ward.hp==6 && lanternAt(game.cursor)<0);
    game.units[1].tile={5,3};
    assert(strikePower(0,{4,3})==5);
    game.units[1].tile={5,4};
    assert(strikePower(0,{4,3})==3);
    tickEffects(1.f);
    Input back;back.pressed=16;
    update(back,.016f,200);
    assert(ward.hp==4&&ward.tile==stage().crew[0]&&game.lanterns==0);
    for(int i=0;i<5;i++) {
        game.mission=i;
        startMission();
        for(auto lamp:lamps[i]) { assert(tile(lamp)!='#'&&tile(lamp)!='8'); assert(occupant(lamp)==-1); }
        draw(2,false);
    }
    std::cout<<"Crew, healing, spending lamps, flank bonus, five boards OK"<<std::endl;
 }
 {
    using namespace game2;
    start();
    for(int i=0;i<6;i++){
        selectStation(i);
        run.grounded=false;
        for(int k=0;k<2;k++){
            run.position=gate(current().anchors[k])+Vec{0,BodyHeight*.47f};
            run.burstReady=false;
            collectibles();
            assert(run.chain==k+1&&run.sail>0&&run.burstReady);
            run.burstReady=false;
            collectibles();
            assert(!run.burstReady);
        }
        recover();assert(run.chain==0&&run.sail==0);
        draw(0,true);
    }
    selectStation(0);
    Input in;in.nano=true;in.lx=1;
    bool swung=false;
    for(int i=0;i<132;i++){
        in.pressed=i==41?deck::X:i==60?deck::A:0;
        advanceFlight(in,1.f/60);
        swung|=run.anchor>=0;
        assert(std::isfinite(run.position.x)&&std::isfinite(run.position.y));
    }
    assert(swung);
    finishStation();
    auto fastest=best(0);
    selectStation(0);
    assert(pace.count>20&&pace.millis==fastest);
    run.time=.9f;draw(1,false);
    run.time=4.f;finishStation();
    selectStation(0);assert(best(0)==fastest&&pace.count>20);
    std::cout<<"Six stations, ring chain, no repeated bonus, release, swing and best route OK"<<std::endl;
 }
 {
    using namespace game3;
    start();beginSite(0);
    auto& out=colony.out;
    colony.tile=15;
    build(Unit::Garden);
    assert(out.orders==1&&out.alloy==9);
    colony.tile=9;
    build(Unit::Pump);
    assert(out.orders==0&&out.alloy==6);
    out.buildings[8]=int(Unit::Walkway); auto a=out,b=out;
    b.buildings[15]=0;b.buildings[13]=int(Unit::Garden);
    auto A=settle(a),B=settle(b);
    assert(A.water==B.water+1&&A.rations==B.rations);
    for(int site=0;site<3;site++) {
       beginSite(site);
       for(int i=0;i<Cells;i++) {
         colony.tile=i;
         Unit options[10];int count=buildOptions(options);
         assert(count<=6);
         if(count) {openWorkshop();drawWorkshop(.1f,true);}
       }
       drawMap(2,true);
    }
    std::cout<<"Colony purchases, adjacent pump, three sites and workshop bounds OK"<<std::endl;
 }
 {
    using namespace game4;
    start();
    for(int i=0;i<4;i++){chosen=i;deploy();draw(2,true);}
    chosen=0;deploy();run.ship.y=channel(run.ship.x);run.heat=.9f;
    Input input;input.lx=1;
    auto direction=flow();
    for(int j=0;j<19;++j) {
      run.ship.y=channel(run.ship.x);
      shipInput(input,1.f/60);
    }
    assert(run.coast>.5f);
    float before=run.flux;
    input.pressed=deck::B;shipInput(input,.01f);
    assert(abs(run.flux-(before-10))<.01);
    run.age+=6;assert(flow()*direction<0);
    std::cout<<"Four routes, current, reversal and 10 flux burst OK"<<std::endl;
 }
 {
    using namespace game5;
    start();
    for(int n=0;n<12;n++){
        openBench(n,false);
        draw(.75f,true);
        const auto a=game.cursor;
        Input tap;tap.pressed=16;
        update(tap,.016f,1);assert(game.pinned==a);
        int b=-1;
        for(int i=0;i<Cells;i++) if(i!=a&&orientations(game.tiles[i].part)>1){b=i;break;}
        assert(b>=0);
        auto first=game.tiles[a].angle,second=game.tiles[b].angle;
        game.cursor=b;
        BeamField expected;
        trace(game.pulse,expected,b,a);
        draw(1.2f,false);
        assert(game.turns==0&&game.tiles[a].angle==first&&game.tiles[b].angle==second);
        turn(b);
        assert(memcmp(&expected,&game.fields[game.pulse],sizeof(expected))==0);
        assert(game.pinned==-1&&game.turns==1&&game.tiles[a].angle!=first&&game.tiles[b].angle!=second);
        reverseTurn();
        assert(game.turns==0&&game.tiles[a].angle==first&&game.tiles[b].angle==second);
        assert(solve(0));
    }
    openBench(0,false);
    Input t;t.tap=true;t.tx=240;t.ty=20;
    update(t,.016f,20);assert(game.choosingPair);
    t.tx=cx(14);t.ty=cy(14);update(t,.016f,40);assert(game.pinned==14);
    t.tx=cx(44);t.ty=cy(44);update(t,.016f,60);assert(game.turns==0);
    update(t,.016f,80);assert(game.turns==1);
    std::cout<<"Twelve solvable optical benches, linked turns and paired undo OK"<<std::endl;
 }
}
