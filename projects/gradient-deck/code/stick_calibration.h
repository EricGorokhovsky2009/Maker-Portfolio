#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace stick_calibration {

// I store a pair of readings at the center and at each of the four edges.
enum Pose { Center, Left, Right, Up, Down, PoseCount };
struct Sample { uint16_t x, y; };
struct Profile { Sample poses[PoseCount]; };
struct Point { float x, y; };

struct Mapping {
    Point center, horizontal, vertical;
    float left, right, up, down;

    // Measure from the recorded center, then resolve that difference along
    // the two directions I found during calibration.
    Point project(Sample sample) const {
        const float x=sample.x-center.x, y=sample.y-center.y;
        return {x*horizontal.x+y*horizontal.y,x*vertical.x+y*vertical.y};
    }

    Point read(Sample sample) const {
        const auto point=project(sample);
        // The stick can travel farther to one side. Scale each half of the axis
        // separately and ignore the first 13 percent so a resting stick stays still.
        const auto scale=[](float value,float negative,float positive) {
            const float normalized=std::clamp(value/(value<0?negative:positive),-1.f,1.f);
            constexpr float deadZone=.13f;
            const float magnitude=std::max(0.f,(std::abs(normalized)-deadZone)/(1.f-deadZone));
            return std::copysign(magnitude,normalized);
        };
        return {scale(point.x,left,right),scale(point.y,up,down)};
    }
};

inline Point delta(Sample a,Sample b) { return {float(a.x)-b.x,float(a.y)-b.y}; }

inline bool fit(const Profile& profile,Mapping& output) {
    const auto& p=profile.poses;
    for(const auto& sample:p) if(sample.x>1023||sample.y>1023) return false;
    // Compare opposite edges to find which way the readings change when I
    // move horizontally and vertically.
    const auto x=delta(p[Right],p[Left]), y=delta(p[Down],p[Up]);
    const float xSpan=std::hypot(x.x,x.y), ySpan=std::hypot(y.x,y.y);
    const float determinant=x.x*y.y-x.y*y.x;
    // Reject too little travel and directions that are too close to parallel.
    // If both axes report the same movement I cannot tell up from right.
    if(xSpan<150.f || ySpan<150.f || std::abs(determinant)<xSpan*ySpan*.42f) return false;
    Mapping result{};
    result.center={float(p[Center].x),float(p[Center].y)};
    // Invert the two direction vectors to undo a rotation or a swapped axis.
    result.horizontal={y.y/determinant,-y.x/determinant};
    result.vertical={-x.y/determinant,x.x/determinant};
    result.left=-result.project(p[Left]).x;
    result.right=result.project(p[Right]).x;
    result.up=-result.project(p[Up]).y;
    result.down=result.project(p[Down]).y;
    // The center needs usable travel on all four sides before I save it.
    if(std::min({result.left,result.right,result.up,result.down})<.18f) return false;
    output=result;
    return true;
}

}
