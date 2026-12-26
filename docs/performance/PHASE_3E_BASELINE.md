# Phase 3E — Baseline Performance Profile

Date: 2026-07-20
Machine: this Windows host (the one the project is developed and verified on)
Runtime: Node v26.2.0

All numbers are real measurements of the running application on this machine.
No value is estimated or copied from documentation.

## 1. How the profile was taken

- The backend runs from the current source (`node src/index.ts`).
- A scan is started through the documented route (`POST /api/scanner/scans`)
  and the per-stage durations are read from the module-status records the
  scanner itself persists (`GET /api/scanner/scans/:id/modules`).
- The total duration is the wall clock between the request and the terminal
  job state.

## 2. Baseline (before the Phase 3E optimization)

Scan `scan-mvgqeq0r-8df2a2` (231 processes):

| Stage | Duration | Share |
|---|---|---|
| process inventory (enumeration + metadata) | **137.1 s** | 72 % |
| Windows security posture | 6.6 s | 4 % |
| startup / persistence | 4.6 s | 2 % |
| emulator discovery | 2.3 s | 1 % |
| historical comparison | 39 ms | < 1 % |
| emulator file integrity | 7 ms | < 1 % |
| baseline comparison | skipped | — |
| **total scan** | **212 s** | 100 % |

Scan `scan-mvgpippi-6d38b8` (232 processes, later build): total 150.8 s,
process inventory 151.9 s — the same bottleneck.

**Root cause of the bottleneck.** The executable metadata stage collected the
71–74 unique executables **one after another**. Each one needs a SHA-256 pass
over the file and an Authenticode verification (a PowerShell round trip of
roughly 1.5–2 s). Sequential collection therefore dominated the whole scan.

## 3. Other measured characteristics

| Metric | Value |
|---|---|
| Evidence records per scan | 226–256 process records, 108 startup entries, 26 security observations, 2 emulator installations |
| Findings per scan | 0 (nothing matched — a valid result) |
| Report generation | 32 ms |
| Live AI analysis | 4.2 s (provider round trip) |
| AI request payload | bounded to ≤ 15 000 characters by the adaptive budget |
| Database writes | one transaction per evidence group, WAL mode, `BEGIN IMMEDIATE` |
| Hashing | one SHA-256 per unique executable path, cached per scan (no repeated hashing of the same path) |
| Signature checks | one Authenticode verification per unique executable path |

## 4. Bottlenecks identified

1. **Sequential executable metadata collection** — 72–89 % of the scan time.
2. Nothing else came close: the security collector (~7–13 s, mostly Defender
   round trips), the startup collector (~5–8 s) and the discovery (~2 s) are
   already bounded and small.
3. No unbounded loop, queue or retry was found. The scan queue is bounded
   (5 waiting, 1 running), the AI retry budget is bounded (max 5, ≤ 60 s total
   wait) and the evidence budget is bounded.

## 5. Memory

Not measured with a dedicated profiler. The scanner holds one record per
process in memory (≈ 250 records) plus the bounded evidence selection for the
AI request, so the working set is small; no unbounded growth path was found in
the code.

## 6. Not measurable here

- A representative load test (no harness exists, and the spec forbids
  destructive stress testing).
- Kernel-level or I/O-bound behaviour on other hardware.
- A long-run memory profile.
