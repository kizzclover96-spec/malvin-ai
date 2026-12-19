#include "Phase1NativeStore.h"
#include <stddef.h>
#define LAYOUT(name,value) extern "C" { __attribute__((used)) unsigned char alx_layout_##name[(value)+1]{}; }
LAYOUT(recordBytes,sizeof(Phase1NativeRecord))
LAYOUT(version,offsetof(Phase1NativeRecord,version))
LAYOUT(ownerRoot,offsetof(Phase1NativeRecord,ownerRoot))
LAYOUT(timeRoot,offsetof(Phase1NativeRecord,timeRoot))
LAYOUT(certificateSize,offsetof(Phase1NativeRecord,certificateSize))
LAYOUT(keySize,offsetof(Phase1NativeRecord,keySize))
LAYOUT(certificate,offsetof(Phase1NativeRecord,certificate))
LAYOUT(key,offsetof(Phase1NativeRecord,key))
LAYOUT(device,offsetof(Phase1NativeRecord,owner)+offsetof(Phase1BootstrapOwner,device))
LAYOUT(deviceIdentity,offsetof(Phase1NativeRecord,owner)+offsetof(Phase1BootstrapOwner,deviceIdentity))
