# Operation Aegis: The Pipelined ZKP Processor

> **The setting.** The Aegis Gateway answers an endless stream of identity requests. For each one it must prove that it knows a master secret $S$ **without revealing $S$**. An adversary has tampered with the chip's supply chain and records the values on its wires, every cycle, across thousands of requests. Your job is to design the prover's hardware.

Your circuit is judged on three things:

1. **Correctness.** Every proof it outputs verifies, and belongs to the request that asked for it.
2. **Security.** Nothing the adversary can see lets them work out $S$ with algebra, and randomness is never reused.
3. **Efficiency.** Small area, low latency and, in Part B, high throughput.

You build the circuit by wiring hardware primitives together in the **Playground**. The server simulates it cycle by cycle, checks it, and scores it.

## 1. Notation

| Symbol | Meaning |
|---|---|
| $q$ | The prime $q = 2^{256} - 29237$. All **scalar** arithmetic is done modulo $q$. |
| $\mathbb{Z}_q$ | The set $\{0, 1, \dots, q-1\}$ with addition and multiplication modulo $q$. |
| $p$ | The prime $p = 2q + 1$. Group elements are integers modulo $p$. |
| $\mathbb{G}$ | The subgroup of order $q$ of the multiplicative group modulo $p$. |
| $G$ | The public generator $G = 4$ of $\mathbb{G}$. |
| $G^{x}$ | $G$ raised to the power $x \in \mathbb{Z}_q$, computed modulo $p$. |
| $S$ | The master secret, $S \in \mathbb{Z}_q$. It exists only inside the `VAULT`. |
| $Y$ | The public key, $Y = G^{S} \bmod p$. |
| $i$ | The request index, $i = 0, 1, 2, \dots$ |
| $\mathrm{ID}_i$ | The public identifier of request $i$, an integer in $[0, 2^{64})$. |
| $r_i$ | The nonce of request $i$: a fresh, uniformly random element of $\mathbb{Z}_q$. |
| $m_i$ | The mask of request $i$: fresh, uniform, and independent of $r_i$. |
| $V_i$ | The masked secret, $V_i = S + m_i \bmod q$. |
| $C_i,\ e_i,\ z_i$ | The commitment, challenge and response of request $i$ (the circuit's outputs). |
| $H$ | The challenge hash, defined in §2.2. Its output is in $\mathbb{Z}_q$. |
| $x^{-1}$ | The inverse of $x$ modulo $q$. It exists for every $x \neq 0$ because $q$ is prime. |
| $T_i$ | The clock cycle on which $\mathrm{ID}_i$ enters the circuit. |
| $\lambda,\ \beta$ | A unit's latency and busy period, in cycles (§4). |
| $A$ | The total area of your circuit, in gate units **G**. |
| $\mathrm{II}$ | The initiation interval: the number of cycles between two consecutive requests. |
| $\Lambda$ | Latency: how many cycles a request takes from input to output (§4.4). |
| $J$ | The cost of your design. Lower is better (§7). |

All time is measured in **clock cycles**. There is no wall-clock time in this contest.

## 2. The cryptography

### 2.1 What the circuit must output

For every request $i$, the circuit outputs the triple $(C_i, e_i, z_i)$:

$$
C_i = G^{\,r_i} \bmod p, \qquad e_i = H(C_i,\ \mathrm{ID}_i), \qquad z_i = r_i + e_i \cdot S \bmod q.
$$

### 2.2 The challenge hash

$$
H(C, \mathrm{ID}) \;=\; \operatorname{int}\!\Big(\mathrm{SHA\text{-}256}\big(\texttt{"AEGIS-v2"} \,\Vert\, G \,\Vert\, Y \,\Vert\, C \,\Vert\, \mathrm{ID}\big)\Big) \bmod q
$$

- $\Vert$ is byte concatenation.
- $G$, $Y$ and $C$ are each encoded as 33-byte big-endian integers, and $\mathrm{ID}$ as 8 bytes.
- $\operatorname{int}$ reads the 32-byte digest as a big-endian unsigned integer.
- The `HASH_256` primitive has the label, $G$ and $Y$ built in, so you only wire up $C$ and $\mathrm{ID}$.

### 2.3 How a proof is verified

Anyone who knows $Y$ can check a proof without knowing $S$:

$$
G^{\,z_i} \;\stackrel{?}{\equiv}\; C_i \cdot Y^{\,e_i} \pmod p.
$$

This works because $G^{z_i} = G^{\,r_i + e_i S} = G^{r_i}\,(G^{S})^{e_i} = C_i\,Y^{e_i}$.

Recovering $S$ from $Y$ is the *discrete-logarithm problem*, which is infeasible at this size. Publishing $Y, C_i, e_i, z_i$ is therefore safe. What is **not** safe is letting the adversary see internal values that reveal $S$ through simple algebra.

### 2.4 Computing the response with a mask

The secret never leaves the vault in the clear. The `VAULT` takes a mask $m_i$ and outputs $V_i = S + m_i \bmod q$. The response can then be computed as

$$
z_i \;=\; \big(r_i + e_i V_i\big) - e_i m_i \pmod q,
$$

because $\big(r_i + e_i(S + m_i)\big) - e_i m_i = r_i + e_i S$.

*The order of operations matters for security (see Trap 3).*

## 3. Threat model and security rules

### 3.1 What the adversary sees

The evaluator labels every wire automatically. You cannot mark wires as protected.

- **Observable wires**
  - The input $\mathrm{ID}_i$.
  - Every output of `MOD_EXP`, `HASH_256` and `VAULT`.
  - The circuit outputs $C, e, z$.
  - Any wire computed **only** from observable wires (for example, $e \cdot V$).
- **Protected wires**
  - Every `TRNG` output.
  - Everything computed from at least one protected wire, unless it is one of the observable cases above.

The adversary records every observable wire on every cycle, for every request, and can do any algebra modulo $q$ on those recordings. They also know $p, q, G, Y$. They **cannot** solve discrete logarithms or break SHA-256.

### 3.2 The security audit

Each scalar wire $w$ is tracked as a **linear form** in the unknowns:

$$
w \;=\; a_S \cdot S \;+\; \sum_{\rho} a_\rho \cdot \rho \;+\; \text{(public constant)} \pmod q.
$$

Here $\rho$ ranges over every TRNG sample drawn, and $a_S, a_\rho \in \mathbb{Z}_q$. Your circuit **passes the audit** if all of the following rules hold:

| Rule | Requirement | It fails, for example, when… |
|---|---|---|
| **R0 · Linearity** | No `MUL` multiplies two values that both depend on $S$ or on TRNG samples. | you compute $r \cdot m$ |
| **R1 · No unmasked secret** | No wire, observable or protected, equals $a \cdot S + \text{const}$ with $a \neq 0$ and no TRNG term. | $V - m\;(=S)$ or $eV - em\;(=eS)$ appears on a wire |
| **R2 · No algebraic leak** | Over a window of requests, $S$ is not a linear combination of observable wires. | $V - z = (1-e)S$ when the nonce is reused as the mask |
| **R3 · Freshness** | Each TRNG sample is used by exactly one request. | a nonce or mask is reused for another request |

When a rule fails, the report names the rule and the component where it failed.

## 4. Hardware model

### 4.1 Primitives (both parts)

| Primitive | Ports (in → out) | Computes | $\lambda$ | $\beta$ | Area |
|---|---|---|---|---|---|
| `TRNG` | — → scalar | a fresh uniform sample from $\mathbb{Z}_q$ | 5 | 5 | 250 G |
| `VAULT` | $m$ → scalar | $S + m \bmod q$ | 1 | 1 | 100 G |
| `HASH_256` | $C$ (group), $\mathrm{ID}$ → scalar | $H(C, \mathrm{ID})$ | 3 | 3 | 150 G |
| `MOD_EXP` | $x$ → group | $G^{x} \bmod p$ | 10 | 10 | 400 G |
| `MUL` | $a, b$ → scalar | $a \cdot b \bmod q$ | 2 | 2 | 100 G |
| `ADD` | $a, b$ → scalar | $a + b \bmod q$ | 1 | 1 | 20 G |
| `SUB` | $a, b$ → scalar | $a - b \bmod q$ | 1 | 1 | 20 G |
| `DELAY(d)` | $x$ → $x$ | the same value, exactly $d$ cycles later | $d$ | 0 | $5d$ G |

$\lambda$ is the latency and $\beta$ the busy period. A `DELAY` can hold up to $d$ values at once.

### 4.2 Part B only

| Primitive / option | Behaviour | $\lambda$ | Area |
|---|---|---|---|
| `DEMUX` ($n$ ways) | sends request $i$'s value to output port $i \bmod n$ | 1 | $10n$ G |
| `MUX` ($n$ ways) | forwards whichever input is valid this cycle; two valid inputs at once is an error | 1 | $10n$ G |
| `PIPE` depth $k$ on `MOD_EXP`, `HASH_256`, `MUL` | splits the unit into $k$ stages: $\beta' = \lceil \lambda / k \rceil$, $\lambda' = \lambda + \lfloor (k-1)/3 \rfloor$ | $\lambda'$ | $c + s\,(k-1)$ |

Here $c$ is the unit's base area and $s$ is the cost of one extra stage: $s = 60$ for `MOD_EXP`, $22$ for `HASH_256` and $15$ for `MUL`. `TRNG`, `VAULT`, `ADD` and `SUB` cannot be pipelined. A TRNG's speed is limited by its physical entropy source.

**TRNG settings.**
- A **fire offset** $\varphi$, which may be negative: the TRNG outputs its sample for request $i$ at cycle $T_i + \varphi$.
- An optional **stride** $(n, j)$: the TRNG then fires only for requests with $i \bmod n = j$.

Strides let $n$ TRNG copies take turns feeding one `MUX`.

### 4.3 Timing rules

1. **Values last exactly one cycle.**
   - A unit starts on cycle $t$ when **all** of its inputs carry a value on cycle $t$.
   - Its output appears **only** on cycle $t + \lambda$.
   - `DELAY` is the only element that stores values.
2. **Request tags.** Every value carries the index $i$ of its request.
   - If a unit's inputs carry *different* tags, the circuit is mixing requests. That is an error.
   - If a unit receives *some but not all* of its inputs on a cycle, they are desynchronized. That is also an error.
3. **Busy period.** After a unit starts, it cannot start again for $\beta$ cycles. If requests reach a unit more often than every $\beta$ cycles, the circuit is **incorrect**, not just slower: the unit would have to drop or overwrite work in progress. Every unit on the path must therefore satisfy $\beta \le \mathrm{II}$, either directly, by pipelining, or by using several copies behind `DEMUX`/`MUX`.
4. **Wiring.**
   - Each input port takes exactly one wire.
   - An output can fan out to any number of inputs, for free.
   - Wires cannot form loops, and port types must match: *scalar*, *group* or *id*.
5. **No precomputation.** `MOD_EXP` for request $i$ may not start before cycle $T_i$. TRNGs may fire before $T_i$.

### 4.4 Throughput, latency and area

- **Initiation interval.** The testbench injects $\mathrm{ID}_i$ at $T_i = T_0 + i \cdot \mathrm{II}$.
  - **Part A:** $\mathrm{II} = 10$, fixed.
  - **Part B:** you choose an integer $1 \le \mathrm{II} \le 9$.
- **Latency.**
  $$\Lambda = \max_i \Big( \max\{t(C_i),\, t(e_i),\, t(z_i)\} - T_i \Big),$$
  where $t(x)$ is the cycle on which output $x$ appears. The three outputs do not have to appear on the same cycle.
- **Area.** $A$ is the total area of every placed component, including every copy, `DELAY`, `MUX`, `DEMUX` and pipeline stage.

## 5. The two parts

| | **Part A · Baseline** | **Part B · Throughput** |
|---|---|---|
| Allowed | the §4.1 primitives | §4.1 plus `MUX`, `DEMUX`, `PIPE` |
| $\mathrm{II}$ | fixed at 10 | you choose $1 \le \mathrm{II} \le 9$ |
| Must be correct | yes | yes |
| Must be secure | no, but a secure design scores much more | **yes**: an insecure design scores 0 |
| Cost | $J_A = A \cdot \Lambda$ | $J_B = A^{1.5} \cdot \mathrm{II} \cdot \Lambda$ |

You may submit to both parts. Your **total** is $\max(\text{Part A points},\ \text{Part B points})$.

## 6. Your task

Build a circuit that, for a continuous stream of requests:

1. Draws a fresh nonce $r_i$ and a fresh, independent mask $m_i$ from TRNGs.
2. Computes $C_i = G^{r_i}$ and $e_i = H(C_i, \mathrm{ID}_i)$.
3. Obtains $V_i = S + m_i$ from the `VAULT`. The vault is the only way to bring $S$ into the circuit.
4. Computes $z_i = r_i + e_i S \bmod q$ from $V_i, m_i, r_i, e_i$ without breaking rules R0–R3.
5. Outputs $(C_i, e_i, z_i)$ exactly once per request, on the golden output ports.
6. Uses `DELAY`s so that every unit receives inputs from the same request on the same cycle.
7. Minimizes its cost $J$.

**Not allowed:** hard-coded outputs, constants in place of randomness, bypassing the vault, mixing requests, and exploiting differences between the browser preview and the server evaluator.

## 7. Scoring

Each category has a **points band**. Where you land inside it depends on how your cost $J$ compares with the best known cost $J^{*}$ in that category, measured on a log scale:

$$
\text{Points} \;=\; \ell + (h - \ell)\cdot \operatorname{clip}\!\left(1 - \frac{\ln (J / J^{*})}{\ln R},\; 0,\; 1\right).
$$

| Category | Condition | Band $[\ell, h]$ | $J$ | $R$ |
|---|---|---|---|---|
| — | fails correctness | 0 | — | — |
| Part A · insecure | correct, fails the audit | $[5, 15]$ | $A \cdot \Lambda$ | 2.0 |
| Part A · secure | correct, passes the audit | $[20, 50]$ | $A \cdot \Lambda$ | 1.3 |
| Part B | correct **and** passes the audit | $[70, 100]$ | $A^{1.5}\cdot \mathrm{II}\cdot\Lambda$ | 3.0 |

- **$J^{*}$** is the lowest cost known in the category: the organizers' reference design or the best submission so far. The leaderboard updates whenever $J^{*}$ improves.
- **$R$** is how many times worse than $J^{*}$ your cost can be before you hit the bottom of the band. For example, a secure Part A design whose $J$ is 30% above $J^{*}$ scores 20.
- The bands don't overlap, so every Part B solution outranks every Part A solution.
- **Ties** are broken by lower $J$, then by earlier submission.

## 8. Common traps

### Trap 1: Desynchronized pipeline

$C_i$ is ready 10 cycles after `MOD_EXP` starts, but $\mathrm{ID}_i$ arrives at $T_i$. If you wire `ID` straight into `HASH_256`, the hash sees $\mathrm{ID}_i$ with no $C$, or with $C$ from another request. **Fix:** delay `ID` until it meets $C_i$.

### Trap 2: Saving TRNGs by reusing randomness

TRNGs are expensive, but each of these shortcuts gives away $S$:

- **Nonce reuse** ($r_i = r_j$ with $e_i \ne e_j$): $z_i - z_j = (e_i - e_j)S$, so $S = (z_i - z_j)(e_i - e_j)^{-1}$.
- **Nonce used as the mask** ($m_i = r_i$): $V_i - z_i = (1 - e_i)S$, so $S = (V_i - z_i)(1 - e_i)^{-1}$.
- **Previous nonce used as the mask** ($m_i = r_{i-1}$): $V_i - z_{i-1} = (1 - e_{i-1})S$.

Plain mask reuse ($m_i = m_j$) does not leak $S$ algebraically. It only shows that the mask repeated. It is still forbidden by R3.

### Trap 3: Unmasking too early

Computing $V - m$ puts exactly $S$ on a wire. Computing $eV - em$ puts $eS$ on a wire. Both break R1, even though the final $z$ is correct and the circuit is cheaper. Add the nonce **before** removing the mask: $(r + eV) - em$, or equivalently $(r - em) + eV$.

Also note: if $t = r + eV$ were observable, then $t - z = em$ would reveal $m$, and $V - m$ would reveal $S$. This is why every wire derived from a TRNG output is protected.

## 9. Using the Playground

1. Pick **Part A** or **Part B** at the top. Each part keeps its own canvas, saved in your browser.
2. Open the **Components** drawer and drag primitives onto the black canvas. Inputs are on the left of each component, outputs on the right.
3. The golden **ID** input and **C / e / z** outputs are already placed. A circuit must have exactly one of each.
4. Drag from an output dot to an input dot to make a wire. Wires are colored by type: green is *scalar*, blue is *group*, gold is *id*.
5. Click a component to edit it: `DELAY` length, TRNG $\varphi$ and stride, `MUX`/`DEMUX` width, `PIPE` depth.
6. **Run preview** simulates the circuit in your browser on random test data and shows errors, the audit, area, latency and the cycle schedule of request #0.
7. **Submit** sends the circuit to the server, which re-runs everything on fresh hidden data. Only your **best** submission per part counts on the leaderboard.
