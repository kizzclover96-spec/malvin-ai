#pragma once
#include "Phase1Application.h"
// Native-only registration before BLE worker startup. Main-loop callbacks must use
// phase1MainLoopOperationCurrent immediately before each effect and bounded chunk.
bool phase1BindProtectedHandler(Phase1Purpose,Phase1ApplicationHandler);
void phase1BeginProtectedApplications();
void phase1ServiceProtectedApplications();
bool phase1MainLoopOperationCurrent(Phase1Purpose);
void phase1CancelProtectedApplications();
bool phase1MainLoopInstallationTarget(uint8_t hash[32],uint32_t& bytes);
void phase1MainLoopInstallationCommitted();
bool phase1TakeInstallationCommit();
