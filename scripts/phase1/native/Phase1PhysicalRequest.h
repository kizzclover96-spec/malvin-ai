#pragma once
#include <stdint.h>
enum class Phase1PhysicalKind:uint8_t {None=0,Enrollment=1,Revocation=2};
struct Phase1PhysicalRequest {uint64_t id=0,verifiedAt=0,expiresAt=0;Phase1PhysicalKind kind=Phase1PhysicalKind::None;};
struct Phase1PhysicalEvent {uint64_t requestId=0,pressedAt=0,confirmedAt=0;Phase1PhysicalKind kind=Phase1PhysicalKind::None;};
struct Phase1PhysicalStatus {Phase1PhysicalRequest request;uint64_t resultId=0;uint8_t result=0;}; // 1 committed, 2 denied, 3 activation blocked
inline uint64_t phase1PhysicalHoldMs(Phase1PhysicalKind kind){return kind==Phase1PhysicalKind::Enrollment?3000:kind==Phase1PhysicalKind::Revocation?5000:0;}
