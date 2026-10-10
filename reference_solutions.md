# Operation Aegis — Reference Solutions (organizer only)

> **Do not publish.** This file contains the known-optimal designs for both parts.
> Every number below was produced by the cycle-accurate reference simulator in
> [`reference_sim/`](reference_sim/) (`python3 designs.py`), which runs real modular
> arithmetic, checks request tags and unit busy periods, and runs the vector security check.

---

## 0. Conventions used by all designs

**Timing (pulse semantics)**

- Request *i*'s `ID` arrives at cycle `T_i = i·II`. All cycle numbers below are **relative to `T_i`**.
- `x@t` means "value `x` is on the wire during cycle `t` only".
- A unit with latency `L` that starts at cycle `t` produces its output **only** at cycle `t+L`.
  `DELAY` is the only storage element.
- A non-pipelined unit is busy for `L` cycles, so a single copy needs `II ≥ L`.
- `TRNG` has no input, so the designer chooses when it fires. Its output may be ready before the ID arrives.
  `MOD_EXP` for request *i* must not start before `T_i` (no precomputation of `C`).
- **Latency** = (cycle the last of `C, e, z` appears) − `T_i`. The three outputs need not appear in the same cycle.

**Part B extras (the assumed costs; Part B scores depend on these)**

| Element | Effect | Cost |
|---|---|---|
| Bank of `n` copies (`DEMUX_n` → n units → `MUX_n`, round-robin by request) | busy period per copy unchanged; bank accepts one request every `L/n` cycles; **+2 cycles** latency (+1 for a TRNG bank, which needs no DEMUX) | `n·c + 10 G per way` for each DEMUX/MUX |
| `PIPE(unit, k)` (MOD_EXP, HASH, MOD_MUL only) | busy period `⌈L/k⌉`; latency `L + ⌊(k−1)/3⌋` | `c + round(0.15·c)·(k−1)`, i.e. +60 G/stage for EXP, +22 for HASH, +15 for MUL |

**Scoring (from the agreed model)**

```
Points = lo + (hi − lo) · clip( 1 − ln(J / J*) / ln R , 0, 1 )

Part A insecure : band 5–15,   J = A·Lat,            R = 2.0,  J* = 1165·16 = 18 640
Part A secure   : band 20–50,  J = A·Lat,            R = 1.3,  J* = 1525·17 = 25 925
Part B          : band 70–100, J = A^1.5 · II · Lat, R = 3.0,  J* = 1585^1.5·5·17 ≈ 5.364e6
Final = max(Part A, Part B);  Part B requires II < 10
```

---

## Summary

| ID | Part | Idea | II | Area (G) | Lat | Correct | Secure | **Points** |
|---|---|---|---|---|---|---|---|---|
| **A1** | A | Canonical masked datapath, minimum delays | 10 | 1525 | 17 | ✅ | ✅ | **50.0** |
| **A2** | A | Re-ordered `(r − em) + eV`, outputs aligned to one cycle | 10 | 1580 | 17 | ✅ | ✅ | **45.9** |
| **A3** | A | Saves a TRNG: uses `r` as the vault mask | 10 | 1165 | 16 | ✅ | ❌ | **15.0** |
| (A-vm) | A | `z = r + e(V − m)` shortcut (note under A3) | 10 | 1420 | 16 | ✅ | ❌ | 12.1 |
| **B1** | B | A1 + `PIPE(MOD_EXP, 2)` | 5 | 1585 | 17 | ✅ | ✅ | **100.0** |
| **B2** | B | 3-way TRNG banks + `PIPE(EXP,5)` + `PIPE(HASH,2)` | 2 | 2857 | 18 | ✅ | ✅ | **99.3** |
| **B3** | B | II = 1 by replication only (10 EXP, 3 HASH, …) | 1 | 8175 | 23 | ✅ | ✅ | **70.0** |
| (B4) | B | II = 1 fully pipelined (note under B3) | 1 | 4269 | 20 | ✅ | ✅ | 98.9 |

Negative tests the simulator also rejects:
- **B1 declared at II = 4**: "exp restarted after 4 cycles, busy period 5".
- **A1 without the 10-cycle ID delay** (Trap 1): "hash: input desync … mixes requests {0, 1}".

---

# Part A — base primitives only (no MUX, no PIPE)

## A1 — Canonical secure design ✅✅ (50 points, the Part A optimum)

```
                ┌─────────┐ C@10
  r@0 ──┬──────►│ MOD_EXP ├──────┬─────────────────────────────────────────────►  C
        │       └─────────┘      │   ┌──────┐ e@13
        │  ID@0 ──►[DELAY 10]────┴──►│ HASH ├─────┬──────────┬──────────────────►  e
        │                    ID@10   └──────┘     │          │
        │                                         ▼          ▼
        │  m@12 ──┬──►[VAULT]─── V@13 ────────►┌───────┐  ┌───────┐
        │         │                            │MUL e·V│  │MUL e·m│◄── m@13
        │         └──►[DELAY 1]────────────────┼───────┼─►└───────┘
        │                                      └───┬───┘      │ em@15
        │                                          │ eV@15    ▼
        │                                          ▼      [DELAY 1]
        └──►[DELAY 15]──────── r@15 ────────────►[ADD]        │ em@16
                                                   │ t@16     ▼
                                                   └──────►[SUB t − em]── z@17 ─►  z
  (r from TRNG_r fired at −5;  m from TRNG_m fired at 7)
```

**Schedule (request at cycle 0)**

| Cycle | Event |
|---|---|
| −5 | `TRNG_r` fires |
| 0 | `r` ready → `MOD_EXP` starts, `DELAY 15` captures `r`; `ID` arrives → `DELAY 10` |
| 7 | `TRNG_m` fires |
| 10 | `C` ready (**output C**) → `HASH(C, ID)` starts |
| 12 | `m` ready → `VAULT(m)` starts, `DELAY 1` captures `m` |
| 13 | `e` ready (**output e**), `V` ready, delayed `m` ready → both `MUL`s start |
| 15 | `eV`, `em` ready; `r` leaves its delay → `ADD(r, eV)` starts; `em` → `DELAY 1` |
| 16 | `t = r + eV` ready, delayed `em` ready → `SUB` starts |
| 17 | `z` ready (**output z**). **Latency = 17** |

The next request starts at cycle 10, when `MOD_EXP` (the only 10-cycle unit) becomes free. **II = 10.**

**Bill of materials**

| Component | Qty | Cost |
|---|---|---|
| TRNG | 2 | 500 |
| MOD_EXP | 1 | 400 |
| HASH_256 | 1 | 150 |
| VAULT | 1 | 100 |
| MOD_MUL | 2 | 200 |
| MOD_ADD, MOD_SUB | 1 + 1 | 40 |
| DELAY | 10 + 15 + 1 + 1 = 27 cycles | 135 |
| **Total** | | **1525 G** |

**Security trace.** Each wire's linear form over the unknowns:

| Wire | Form | Observable? |
|---|---|---|
| `r`, `m` | `r_i`, `m_i` | no (protected) |
| `V` | `S + m_i` | yes |
| `eV` | `e_i·S + e_i·m_i` | yes (made only from public `e` and `V`) |
| `em` | `e_i·m_i` | no |
| `t` | `r_i + e_i·S + e_i·m_i` | no |
| `z` | `r_i + e_i·S` | yes (output) |

- **Rule 1 (no unmasked S):** no wire is a pure multiple of `S`. ✅
- **Rule 2 (no algebraic leak):** each request brings fresh `r_i, m_i`, so `S` never falls out of the span of {`V_i`, `eV_i`, `z_i`}. ✅
- **Rule 3 (freshness):** every TRNG sample is used by one request only. ✅

**Why it's optimal:** every unit is used exactly once, and the delays are the minimum the schedule allows:
- 10 cycles on `ID`, so it meets `C`;
- 15 on `r`, which must wait for `eV`;
- 1 on `m`, because the vault and the `e·m` multiply are skewed by one cycle;
- 1 on `em`, because `ADD` runs before `SUB`.

---

## A2 — Secure but sloppy ✅✅ (45.9 points)

This design computes `u = r − e·m` first and then `z = u + e·V`, which is equally valid and secure. It also delays `C` and `e` so that all three outputs leave together at cycle 17. That alignment isn't required, so the extra 11 delay cycles (55 G) are pure waste.

```
                ┌─────────┐ C@10
  r@0 ──┬──────►│ MOD_EXP ├──────┬──────────────────────────────►[DELAY 7]──────►  C@17
        │       └─────────┘      │   ┌──────┐ e@13
        │  ID@0 ──►[DELAY 10]────┴──►│ HASH ├─────┬────────┬────►[DELAY 4]──────►  e@17
        │                            └──────┘     ▼        ▼
        │  m@12 ──┬──►[VAULT]── V@13 ──────►[MUL e·V]  [MUL e·m]◄──[DELAY 1]◄── m
        │         └─────────────────────────────────────────────────────────────┘
        │                                      │ eV@15     │ em@15
        │                                      ▼           ▼
        └──►[DELAY 15]── r@15 ──────────────────────────►[SUB r − em]
                                          [DELAY 1]          │ u@16
                                               │ eV@16       ▼
                                               └───────►[ADD u + eV]── z@17 ──►  z
```

| | |
|---|---|
| Units | same as A1: 1390 G |
| Delays | 10 + 15 + 1 + 1 + **7 + 4** = 38 cycles = 190 G |
| **Area / Lat / II** | **1580 G / 17 / 10** |
| Security | `u = r_i − e_i·m_i` is never a pure multiple of `S` ✅ |

This shows how the log-scale band spreads secure designs: J is 3.6% worse than A1, and the design scores 4.1 points less.

---

## A3 — Insecure: "reuse the nonce as the mask" ✅❌ (15 points)

A tempting area hack: the mask TRNG costs 250 G, so the team feeds `r` into the vault as well.

```
                ┌─────────┐ C@10
  r@0 ──┬──────►│ MOD_EXP ├──────┬──────────────────────────────────────►  C
        │       └─────────┘      │   ┌──────┐ e@13
        │  ID@0 ──►[DELAY 10]────┴──►│ HASH ├──────┬───────────────────────►  e
        │                            └──────┘      ▼
        └──►[DELAY 11]─ r@11 ─┬──►[VAULT]─ V@12 ─►[SUB V − r]── S@13 ──►[MUL e·S]
                              │                     ▲   ▲▲ S ON A WIRE ▲▲  │ eS@15
                              └──►[DELAY 1]─ r@12 ──┘                      ▼
                                       └──►[DELAY 3]─── r@15 ─────────►[ADD]── z@16 ─►  z
```

| | |
|---|---|
| Units | TRNG 250 + EXP 400 + HASH 150 + VAULT 100 + SUB 20 + MUL 100 + ADD 20 = 1040 G |
| Delays | 10 + 11 + 1 + 3 = 25 cycles = 125 G |
| **Area / Lat / II** | **1165 G / 16 / 10** (the cheapest correct Part A circuit) |

**What the checker reports:**

1. **Rule 1:** the `SUB` output is exactly `1·S`, and the `MUL` output is `e·S`.
2. **Rule 2:** the observable `V = S + r` and output `z = r + e·S` give `V − z = (1 − e)·S`. So
   **S = (V − z)·(1 − e)⁻¹ mod q**, recoverable from a *single* request, with no need to see any protected wire.

**Note on A-vm** (12.1 points). This is the "`z = r + e(V − m)`" shortcut with a proper fresh mask TRNG: 1420 G, latency 16.
- Rule 1 catches it, because `V − m = S` sits on a wire.
- Rule 2 does **not** catch it: with a fresh mask, the observable values alone don't leak.

This is exactly why Rule 1 exists. Without it, this shortcut would beat A1 at 100 G less area.

---

# Part B — MUX banks and PIPE allowed; must be correct, secure, and II < 10

All Part B designs below use **the same dataflow as A1**: `z = (r + eV) − em`. They differ only in how each unit is built (banked or pipelined) and therefore in their timing. The diagram is A1's, with the cycle labels shifted.

## B1 — A1 + `PIPE(MOD_EXP, 2)` ✅✅ (100 points, the Part B optimum)

Split the exponentiator into 2 stages. Its busy period drops from 10 to 5 cycles, and now the **TRNGs (5 cycles) are the bottleneck**, so II = 5. No other unit changes. Latency is unchanged, because `⌊(2−1)/3⌋ = 0`.

```
                ┌──────────────────────┐ C@10
  r@0 ──┬──────►│ MOD_EXP  stage1│stage2├──────┬────────────────────────────►  C
        │       └──────────────────────┘      │      (rest identical to A1)
        │  ID@0 ──►[DELAY 10]──────────────────┴──►[HASH]── e@13 ── … ── z@17 ─►  z
          stage1 can accept request i+1 at cycle 5 while stage2 finishes request i
```

| Component | Cost |
|---|---|
| A1 units, but EXP → `PIPE(EXP,2)` = 400 + 60 | 1450 |
| DELAY: same 27 cycles as A1 | 135 |
| **Total** | **1585 G**, Lat 17, **II 5** |

Resource check at II = 5:
- TRNG busy 5 ✓
- EXP stage busy 5 ✓
- HASH busy 3 ✓
- MUL busy 2 ✓

> ⚠️ **Organizer concern:** the Part B optimum is "the Part A answer + one pipeline split".
> A team that has A1 can find it quickly. Competition will still be close (B2 and B4 are within 1–2 points), but if you
> want the top spot to be harder to reach, consider making TRNG busy period 4 or EXP 12 and re-running the optimizer.

---

## B2 — Balanced II = 2 ✅✅ (99.3 points)

To accept a request every 2 cycles:
- **TRNG** can't be pipelined, so each TRNG role gets a 3-copy bank (`⌈5/2⌉ = 3`) merged by a `MUX_3`.
- **EXP** is pipelined into 5 stages, giving busy period 2.
- **HASH** is pipelined into 2 stages, giving busy period 2.
- **MUL** already has busy period 2, so it stays as is.

```
  ┌TRNG_r#0┐
  │TRNG_r#1├─►[MUX_3]── r@0 ──┬──►[PIPE(MOD_EXP,5)]── C@11 ─┬──────────────────────►  C
  └TRNG_r#2┘  (copy = i mod 3)│                            │
                              │   ID@0 ──►[DELAY 11]───────┴──►[PIPE(HASH,2)]─ e@14 ─►  e
  ┌TRNG_m#0┐                  │                                    │      │
  │TRNG_m#1├─►[MUX_3]── m@13 ─┼─┬─►[VAULT]─ V@14 ─►[MUL e·V]◄──────┘      │
  └TRNG_m#2┘                  │ └─►[DELAY 1]─ m@14 ─►[MUL e·m]◄──────────┘
                              │                         │eV@16      │em@16
                              └──►[DELAY 16]── r@16 ──►[ADD]     [DELAY 1]
                                                         │t@17       │em@17
                                                         └──►[SUB]◄──┘── z@18 ──►  z
```

| Component | Cost |
|---|---|
| 2 × TRNG bank (3 × 250 + MUX_3 30) | 1560 |
| `PIPE(MOD_EXP,5)` = 400 + 4·60 (lat 11, busy 2) | 640 |
| `PIPE(HASH,2)` = 150 + 22 (lat 3, busy 2) | 172 |
| VAULT + 2 MUL + ADD + SUB | 340 |
| DELAY 11 + 16 + 1 + 1 = 29 cycles | 145 |
| **Total** | **2857 G**, Lat 18, **II 2** |

J is 2.5% worse than B1, so the design scores 0.7 points less: a genuinely competitive alternative architecture.

---

## B3 — II = 1 by brute replication ✅✅ (70 points, band floor)

Instead of pipelining, copy every unit until it can take one request per cycle:
- 10 MOD_EXP;
- 3 HASH;
- 2 + 2 MUL;
- 5 + 5 TRNG.

Each compute bank sits between a DEMUX and a MUX:

```
  One bank, e.g. MOD_EXP × 10 (request i goes to copy i mod 10):

             ┌──►[MOD_EXP #0]──┐
   r ──►[DEMUX_10]──►[MOD_EXP #1]──►[MUX_10]──► C        +1 cycle in, +1 cycle out
             │       …         │                         cost 10 copies + 2·100 G
             └──►[MOD_EXP #9]──┘

  Full datapath (same shape as A1):
  r@0 ─►[EXP bank ×10]─ C@12 ─┬─────────────────────────────────────────────►  C
  ID@0 ─►[DELAY 12]───────────┴─►[HASH bank ×3]─ e@17 ─┬──────────────────────►  e
  m@16 ─┬─►[VAULT]─ V@17 ─►[MUL bank ×2 (e·V)]─ eV@21 ─┤
        └─►[DELAY 1]─ m@17 ─►[MUL bank ×2 (e·m)]─ em@21 ─►[DELAY 1]─┐
  r ─►[DELAY 21]── r@21 ─►[ADD]── t@22 ─►[SUB]◄─────────────────────┘── z@23 ─►  z
```

| Component | Cost |
|---|---|
| 2 × TRNG bank (5 × 250 + MUX_5 50) | 2600 |
| MOD_EXP bank: 10 × 400 + DEMUX/MUX 200 | 4200 |
| HASH bank: 3 × 150 + MUX_3 30 + **two** DEMUX_3 (one per input: C, ID) 60 | 540 |
| 2 × MUL bank (2 × 100 + MUX_2 20 + two DEMUX_2 40) | 520 |
| VAULT + ADD + SUB | 140 |
| DELAY 12 + 21 + 1 + 1 = 35 cycles | 175 |
| **Total** | **8175 G**, Lat 23, **II 1** |

(Each input port of a copied unit needs its own DEMUX, which is why HASH and MUL banks cost more than EXP's single-input bank.)

This is the "throw hardware at it" answer. It works, but it's about 5× the area of B1 for 5× the throughput. With `A^1.5`, that lands it on the band floor.

**Note on B4** (98.9 points): reaching II = 1 the smart way scores almost the maximum.
- Pipeline instead of copying: `PIPE(EXP,10)`, `PIPE(HASH,3)` and `PIPE(MUL,2)`.
- Only the TRNGs are banked (5 + 5), because they can't be pipelined.

Result: 4269 G, latency 20. This shows that in Part B the *way* you reach a throughput target matters more than the target itself.

---

## Open rules these solutions rely on (must go into the spec)

1. **Pulse semantics.** A unit's output exists for one cycle only; DELAY is the only storage.
2. **TRNG may fire ahead of the request.** MOD_EXP for request *i* may not start before `T_i`.
   The simulator doesn't enforce the second half yet; add a check.
3. **Outputs need not be cycle-aligned.** If you decide otherwise, add 11 delay cycles (55 G) to every design and recompute J\*.
4. **The MUX/PIPE cost table in §0.** B-scores and J\*_B depend on it.
5. **Security Rule 1** ("no wire is a pure multiple of S") is what blocks the A-vm shortcut. Rule 2 alone would allow it.
