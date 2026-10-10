# Operation Aegis: The Pipelined ZKP Processor

## The Scenario

You are designing the cryptographic core for the Aegis Gateway, a high-throughput authentication server. The gateway processes thousands of incoming identity challenges per second using a **Zero-Knowledge Proof (ZKP)** protocol.

The server holds the ultimate Master Secret ($S$).

**The Threat:**
The adversary has compromised the supply chain and turned your chip into a "Glass-Box." They are recording the data on **every single internal wire** on every clock cycle. Furthermore, they are recording the mathematical relationships between the wires over time.

**Your Mission:**
You must design a continuous hardware pipeline that ingests a stream of incoming User IDs, calculates the ZKP, and outputs the result. You must balance three competing pillars to win the competition:

1. **Zero-Leakage Security:** The secret $S$ must never be derivable from any combination of tapped wires.

2. **Throughput (Speed):** The pipeline must process as many authentications per second as possible.

3. **Area (Cost):** You have a limited budget of silicon.

## Part 1: The Mathematics of the ZKP

For every incoming $ID$ request, your circuit must output three values: $C$ (Commitment), $e$ (Challenge), and $z$ (Response). All arithmetic is modulo $Q$.

1. **Commitment:** $C = G^r$ *(where* $G$ *is a public base, and* $r$ *is a fresh random nonce)*

2. **Challenge:** $e = \text{Hash}(C \ \vert{}\vert{} \ ID)$ *(where* $\vert{}\vert{}$ *means concatenated together)*

3. **Response:** $z = r + (e \times S)$

*Security Rule (The Glass-Box Constraint):* Any wire carrying a value mathematically derived from $S$ must be blinded by a uniformly random mask ($m$) that is **computationally independent** of any other exposed value. If an attacker can solve a system of algebraic equations from your wire logs to isolate $S$, your design fails instantly.

## Part 2: Your Hardware Primitives (The Sandbox)

You must wire together the following primitives. **Crucially, every primitive takes a specific number of Clock Cycles (Latency) to compute its output, and consumes physical space on the chip (Gate Cost).**

| Component | Description | Latency | Gate Cost | 
| ----- | ----- | ----- | ----- | 
| **`VAULT(m)`** | Stores $S$. Outputs $(S + m)$. You must provide mask $m$. | 1 cycle | 100 G | 
| **`TRNG()`** | Outputs a fresh 256-bit random number. | **5 cycles** | **250 G** | 
| **`HASH_256(x, y)`** | Hashes two inputs to create a uniform 256-bit output. | 3 cycles | 150 G | 
| **`MOD_EXP(x)`** | Computes $G^x$. (The bottleneck). | **10 cycles** | **400 G** | 
| **`MOD_MUL(x, y)`** | Computes $x \times y$. | 2 cycles | 100 G | 
| **`MOD_ADD(x, y)`** | Computes $x + y$. | 1 cycle | 20 G | 
| **`MOD_SUB(x, y)`** | Computes $x - y$. | 1 cycle | 20 G | 
| **`DELAY(x, cycles)`** | A FIFO buffer. Holds data $x$ for a set number of cycles so it arrives at an ALU at the correct time. | Variable | 5 G per cycle | 

## Part 3: The Three Engineering Traps

### Trap 1: The Pipeline Desync (Garbage Output)

* **The Error:** You wire the output of `MOD_EXP` (10 cycles) and the incoming $ID$ (available on cycle 1) directly into the `HASH` primitive.

* **The Consequence:** The `HASH` primitive will trigger on cycle 2, hashing the $ID$ with *empty garbage data* because the `MOD_EXP` hasn't finished calculating $C$ yet.

* **The Fix:** You must calculate the critical path of your data and use `DELAY` buffers to hold faster signals so they arrive at ALUs on the exact same clock cycle as the slower signals.

### Trap 2: The Mask Collision (Algebraic Leakage)

* **The Error:** You successfully rewrite the formula to $z = r + e(V - m)$. However, `TRNG`s are expensive (250 G), so to save space, you use the *same* mask $m$ for two different consecutive authentications.

* **The Consequence:** The attacker sees $(S + m)$ on cycle 1, and $(S + m)$ on cycle 15. Because the mask didn't change, they can cross-reference the public challenges ($e_1, e_2$) and the responses ($z_1, z_2$) to factor out $m$ and steal $S$.

* **The Fix:** Every pull from the `VAULT` requires a *fresh* or *securely evolved* mask.

### Trap 3: The "Late Masking" Leak

* **The Error:** You pull $V = S + m$ from the vault. You multiply $V$ by $e$. Then you multiply $m$ by $e$. Then you subtract them.

* **The Consequence:** Look at the wire outputting $(e \times m)$. Both $e$ and $m$ are known to the attacker (since $e$ is public and $m$ must travel on a wire to enter the vault). If the attacker can derive the inputs to your subtraction, your masking is linear and broken. You must structure the order of operations so the random nonce $r$ absorbs the intermediate values *before* the mask is stripped.

## Part 4: Scoring and Leaderboard

Your team will be evaluated based on a strict mathematical formula.

**Prerequisite:** If your circuit fails the Functional Verification (it produces the wrong $z$) or the Security Audit (an automated algebraic solver extracts $S$ from your wire logs), your score is **0**.

If your circuit is secure and functional, you are scored on **Efficiency**:

$$
\text{Score} = \left( \frac{10,000}{\text{Total Gate Cost}} \right) \times \left( \frac{1}{\text{Bottleneck Latency}} \right)
$$

* **Total Gate Cost:** The sum of the Gate Cost of every primitive and delay buffer you placed on the canvas.

* **Bottleneck Latency (Throughput):** The number of clock cycles between valid outputs. A fully pipelined design can output a result every 1 clock cycle (even if the total journey takes 15 cycles), yielding a massive score multiplier. A stalling/blocking design might only output every 10 cycles.

**The Ultimate Question:** How efficiently can you expand a single `TRNG` into multiple secure masks? How perfectly can you interleave your `ADD` and `MUL` paths so no hardware sits idle? Good luck.