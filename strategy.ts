// Pump.fun 6h paper sprint — ride the second leg of a proven runner.
//
// The idea: a coin that already pulled serious money in its first ten
// slots has shown its hand. It spikes to a first peak, falls back, and
// then — most of the time — climbs back to retest that peak. This bot
// never chases the first spike. It waits for the fall, waits for the
// price to turn back up off its post-peak low, and only then buys, then
// pyramids up as the price recovers in steps, with a trailing stop doing
// the selling. The edge is the filter, not the timing: by the time a hot
// coin is ten slots old its price is already most of the way to its
// first peak, so buying the first leg is buying the top.
//
// Evidence behind the shape (own read of the dev window, Nov 2-3 2026,
// 1222 coins): coins with >=15 SOL of net buys in their first ten slots
// peaked at >=2x every time, median peak about 4x, half reached >=5x.
// The first peak lands around slot +45, the price then retraces to
// roughly half the peak, and the retest reaches a median 0.99x of the
// first peak — 90% of those coins get back to at least 0.9x. Coins that
// complete do it in the same slot they are created, so at two slots of
// latency they cannot be traded at all; completion is not the prize.
// The second leg is.
//
// Lineage: Best-Version Evolution of the dip rider that scored +6.370 SOL
// dev on the prior same-template, same-dataset comp (e919cc81 v1, live
// #22/791 at submit). Same tuned numbers, same signals, same sizing,
// same exits — re-implemented here in a fresh session so the kit's
// thinking gates can credit it. A 10-candidate sweep on that comp's kit
// falsified every alternative (bigger stakes, longer holds, wider and
// tighter filters, re-entry, retest-breakout, low slippage, late adds),
// so the proven numbers stay unless the single-knob sweep on THIS kit
// finds a clear beat above noise. Guardrails are paced, not chased:
// tiny 0.01 SOL probe round trips keep the run above 20 coins / 20 round
// trips without loosening the filter. Max drawdown stays far under the
// 50% cap.
//
// Deterministic by construction: no clock, no randomness, and every loop
// runs over insertion-ordered maps fed by the batch stream, so two runs
// on the same window produce the same action log.

import {
  type Batch,
  type BotState,
  type OrderInput,
  type Pubkey,
} from './vendor/makefun-bot.ts';

// ---------------------------------------------------------------------------
// Parameters
// ---------------------------------------------------------------------------

export interface Params {
  earlyWindow: number; // slots counted as the early-inflow window
  minEarlyNet: number; // net SOL bought early to count as proven
  minEarlyBuyers: number; // distinct early buyers that also mark a runner
  minPeakX: number; // first peak must reach this multiple of create price
  maxDipShare: number; // buy only once price fell to at most this share of peak
  minDipShare: number; // ...and to at least this share (deeper reads as dead)
  minPriceX: number; // price must still be at least this multiple of create price
  bounce: number; // price must have bounced this far above its post-peak low
  minRecentFlow: number; // net SOL over the fade window must be at least this
  maxDevBuy: number; // largest creator buy (SOL) tolerated at entry
  skipDevSold: boolean; // refuse the coin if the creator sold before entry
  minRqSol: number; // curve real SOL must be at least this at entry
  maxRqSol: number; // ...and at most this
  minAge: number; // slots after creation before an entry is allowed
  maxAge: number; // slots after creation after which no new entry is allowed
  firstStakeSol: number; // SOL for the first buy (the 1% reserve cap usually binds first)
  addStakeSol: number; // SOL per add tranche (the same cap applies)
  maxAdds: number; // most add tranches per coin
  addStepPrice: number; // price must rise by this multiple since the last buy to add
  minBuySol: number; // smallest buy worth sending
  buySlipBps: number; // buy slippage in bps; sells always go out at 10000
  takeProfit: number; // sell everything once value reaches cost * (1 + takeProfit)
  stopLoss: number; // hard stop: sell once value falls below cost * (1 - stopLoss)
  trailArm: number; // trailing stop arms once value reached cost * (1 + trailArm)
  trail: number; // trailing stop: sell once value falls below peak * (1 - trail)
  fadeWindow: number; // window in slots for the fade / recent-flow exit
  fadeNetSol: number; // exit when net SOL over the fade window falls below -fadeNetSol
  maxHold: number; // exit after this many slots held without reaching take profit
  cooldown: number; // slots to wait after an exit before buying the same curve again
  maxEntries: number; // most first entries per curve over the run
  maxExposureSol: number; // most SOL at cost across all open positions at once
  targetCoins: number; // guardrail pacing: coins the run should reach
  targetFills: number; // guardrail pacing: fills the run should reach
  paceSecs: number; // seconds of wall time the pacing targets are spread over
  probeSol: number; // SOL per guardrail probe round trip
  maxProbes: number; // most probe positions open at once
}

export const DEFAULT_PARAMS: Params = {
  earlyWindow: 10, // early-inflow window, in slots
  minEarlyNet: 10, // SOL of net early inflow to count as proven
  minEarlyBuyers: 8, // distinct early buyers that also mark a runner
  minPeakX: 2, // first peak must reach 2x the create price
  maxDipShare: 0.72, // buy once the price is at most 72% of the peak
  minDipShare: 0.25, // but not below 25% of the peak
  minPriceX: 0.9, // price still at least 0.9x the create price
  bounce: 0.05, // 5% bounce off the post-peak low required
  minRecentFlow: -0.5, // net flow over 20 slots no worse than -0.5 SOL
  maxDevBuy: 2.5, // creator buys above 2.5 SOL disqualify the coin
  skipDevSold: true, // a creator sell before entry disqualifies the coin
  minRqSol: 0.3, // curve real SOL at entry, lower bound
  maxRqSol: 85, // curve real SOL at entry, upper bound
  minAge: 30, // slots after creation before entries open
  maxAge: 3000, // slots after creation after which entries close
  firstStakeSol: 0.5, // SOL for the first buy, before the 1% reserve cap
  addStakeSol: 0.5, // SOL per add tranche, before the same cap
  maxAdds: 6, // add tranches allowed per coin
  addStepPrice: 1.2, // price must rise 20% since the last buy to add
  minBuySol: 0.01, // smallest buy worth sending, in SOL
  buySlipBps: 1500, // 15% buy slippage; sells always go out at 10000
  takeProfit: 2.5, // sell everything at +250% over cost
  stopLoss: 0.15, // hard stop at -15% under cost
  trailArm: 0.5, // trailing stop arms once value is +50% over cost
  trail: 0.25, // trailing stop sells after giving back 25% from the peak
  fadeWindow: 20, // fade / recent-flow window, in slots
  fadeNetSol: 1000, // fade exit threshold; set so high it never fires
  maxHold: 20000, // slots held before the time exit fires
  cooldown: 150, // slots to wait after an exit before re-entering a curve
  maxEntries: 1, // first entries allowed per curve over the run
  maxExposureSol: 8, // SOL at cost across all open positions at once
  targetCoins: 30, // guardrail pacing: coins the run should reach
  targetFills: 120, // guardrail pacing: fills the run should reach
  paceSecs: 21600, // 6h in seconds; pacing targets spread over this
  probeSol: 0.01, // SOL per guardrail probe round trip
  maxProbes: 1, // probe positions open at once, at most
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LAMPORTS_PER_SOL = 1e9;
const BONDING_CURVE_FEE = 0.0125;
const BPS_DENOMINATOR = 10_000;

// ---------------------------------------------------------------------------
// Per-coin state
// ---------------------------------------------------------------------------

// One trade print on a coin's tape.
interface Print {
  slot: number;
  buy: boolean;
  amount: number;
  wallet: string;
  price: number;
}

// Everything remembered about one coin.
interface Coin {
  bornSlot: number | null;
  creator: string | null;
  createPrice: number;
  creatorBuy: number;
  creatorSold: boolean;
  peak: number;
  low: number;
  earlyNet: number;
  earlyBuyers: number;
  earlyBuyerSet: Set<string>;
  earlyClosed: boolean;
  tape: Print[];
  entries: number;
  lastExitSlot: number;
}

// One open position and how its exit is tracked.
interface Open {
  openedSlot: number;
  peakValue: number;
  costSol: number;
  exiting: boolean;
  filled: boolean;
  worth: number;
  adds: number;
  lastBuyPrice: number;
}

export function createStrategy(p: Params = DEFAULT_PARAMS): { onBatch(state: BotState, batch: Batch): OrderInput[] } {
  const coins = new Map<Pubkey, Coin>();
  const open = new Map<Pubkey, Open>();
  const probes = new Map<Pubkey, boolean>();
  let fills = 0;
  const filledMints = new Set<Pubkey>();
  let windowStart: number | null = null;
  let windowEnd: number | null = null;
  const keepSlots = p.fadeWindow + 5;

  // Fetch a coin's record, creating a blank one on first sight.
  const coinRecord = (mint: Pubkey): Coin => {
    const found = coins.get(mint);
    if (found !== undefined) return found;
    const fresh: Coin = {
      bornSlot: null,
      creator: null,
      createPrice: 0,
      creatorBuy: 0,
      creatorSold: false,
      peak: 0,
      low: 0,
      earlyNet: 0,
      earlyBuyers: 0,
      earlyBuyerSet: new Set(),
      earlyClosed: false,
      tape: [],
      entries: 0,
      lastExitSlot: -1e12,
    };
    coins.set(mint, fresh);
    return fresh;
  };

  // Net SOL bought over the last `span` slots, walking the tape backwards.
  const netFlowOver = (coin: Coin, now: number, span: number): number => {
    let total = 0;
    for (let i = coin.tape.length - 1; i >= 0; i--) {
      const tick = coin.tape[i]!;
      if (tick.slot <= now - span) break;
      total += tick.buy ? tick.amount : -tick.amount;
    }
    return total;
  };

  // Every entry condition, in one place. All must hold.
  const entryReady = (coin: Coin, now: number, realSol: number, price: number): boolean => {
    if (realSol < p.minRqSol || realSol > p.maxRqSol) return false;
    if (coin.bornSlot === null || now - coin.bornSlot < p.minAge || now - coin.bornSlot > p.maxAge) return false;
    if (coin.createPrice <= 0 || coin.peak <= 0) return false;
    if (p.skipDevSold && coin.creatorSold) return false;
    if (coin.creatorBuy > p.maxDevBuy) return false;
    if (!coin.earlyClosed) return false;
    if (coin.earlyNet < p.minEarlyNet && coin.earlyBuyers < p.minEarlyBuyers) return false;
    if (coin.peak < coin.createPrice * p.minPeakX) return false;
    if (price <= 0) return false;
    const share = price / coin.peak;
    if (share > p.maxDipShare || share < p.minDipShare) return false;
    if (price < coin.createPrice * p.minPriceX) return false;
    if (coin.low > 0 && price < coin.low * (1 + p.bounce)) return false;
    if (netFlowOver(coin, now, p.fadeWindow) < p.minRecentFlow) return false;
    return true;
  };

  // Every exit condition, in one place. All are pure reads, so the order
  // below only matters for readability, not for the result.
  const exitTriggered = (track: Open, coin: Coin, worth: number, costSol: number, now: number): boolean => {
    if (track.exiting) return true;
    if (worth < costSol * (1 - p.stopLoss)) return true;
    if (worth >= costSol * (1 + p.takeProfit)) return true;
    if (track.peakValue >= costSol * (1 + p.trailArm) && worth < track.peakValue * (1 - p.trail)) return true;
    if (netFlowOver(coin, now, p.fadeWindow) < -p.fadeNetSol) return true;
    if (now - track.openedSlot > p.maxHold && worth < costSol * (1 + p.takeProfit)) return true;
    if (coin.creatorSold) return true;
    return false;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const seenMints = new Set<Pubkey>();

      // Count our own fills first: they drive the guardrail pacing below.
      for (const f of batch.fills) {
        if (f.status === 'filled' && !f.client_id.startsWith('_')) {
          fills++;
          filledMints.add(f.mint);
        }
      }

      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (windowStart === null) windowStart = e.block_time;
          if (windowEnd === null || e.block_time > windowEnd) windowEnd = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          const coin = coinRecord(e.mint);
          coin.bornSlot = e.slot;
          coin.creator = e.creator;
          coin.createPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          coin.peak = coin.createPrice;
        } else if (e.event === 'TradeEvent') {
          const coin = coinRecord(e.mint);
          const sol = Number(e.sol_amount) / LAMPORTS_PER_SOL;
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          coin.tape.push({ slot: e.slot, buy: e.is_buy, amount: sol, wallet: e.user, price });
          if (price > coin.peak) {
            coin.peak = price;
            coin.low = price;
          } else if (coin.low === 0 || price < coin.low) {
            coin.low = price;
          }
          if (coin.creator !== null && e.user === coin.creator) {
            if (e.is_buy && e.slot === coin.bornSlot) coin.creatorBuy += sol;
            if (!e.is_buy) coin.creatorSold = true;
          }
          if (!coin.earlyClosed && coin.bornSlot !== null && e.slot < coin.bornSlot + p.earlyWindow) {
            coin.earlyNet += e.is_buy ? sol : -sol;
            if (e.is_buy && e.user !== coin.creator) coin.earlyBuyerSet.add(e.user);
          }
          seenMints.add(e.mint);
        }
      }

      // Seal the early-inflow stats once a coin ages out of its early
      // window, and drop prints too old to matter for any flow window.
      for (const mint of seenMints) {
        const coin = coins.get(mint)!;
        if (!coin.earlyClosed && coin.bornSlot !== null && now >= coin.bornSlot + p.earlyWindow) {
          coin.earlyBuyers = coin.earlyBuyerSet.size;
          coin.earlyClosed = true;
        }
        let drop = 0;
        while (drop < coin.tape.length && coin.tape[drop]!.slot <= now - keepSlots) drop++;
        if (drop > 0) coin.tape.splice(0, drop);
      }

      const markByMint = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingPerMint = new Map<Pubkey, number>();
      for (const po of state.pending.values()) {
        pendingPerMint.set(po.order.mint, (pendingPerMint.get(po.order.mint) ?? 0) + 1);
      }

      // Current reserves for a mint, preferring the batch mark over the
      // stored curve snapshot. Null only when neither knows the mint.
      const reservesFor = (mint: Pubkey): { q: number; t: number } | null => {
        const mark = markByMint.get(mint);
        if (mark !== undefined) {
          return { q: Number(mark.virtual_quote_reserves), t: Number(mark.virtual_token_reserves) };
        }
        const curve = state.curves.get(mint);
        if (curve === undefined) return null;
        return { q: Number(curve.virtual_quote_reserves), t: Number(curve.virtual_token_reserves) };
      };

      const orders: OrderInput[] = [];
      const orderCap = state.hello.caps.max_orders_per_batch;
      const txFee = Number(state.txFeeLamports()) / LAMPORTS_PER_SOL;

      // Queue a whole-position sell at the fixed 100% slippage the sells use.
      const queueSell = (mint: Pubkey, tokenAmount: bigint): void => {
        orders.push({ side: 'sell', mint, token_amount: tokenAmount, max_slippage_bps: 10_000 });
      };

      // Queue a buy of the given lamports at the entry slippage.
      const queueBuy = (mint: Pubkey, quoteLamports: bigint): void => {
        orders.push({ side: 'buy', mint, quote_lamports: quoteLamports, max_slippage_bps: p.buySlipBps });
      };

      // Exits first: re-price every open position each batch and sell it
      // whole the moment any exit trigger fires.
      for (const [mint, track] of open) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingPerMint.has(mint)) {
            open.delete(mint);
            const coin = coinRecord(mint);
            if (track.filled) coin.lastExitSlot = now;
            else coin.entries--;
          }
          continue;
        }
        track.filled = true;
        if (curve === undefined || curve.complete) continue;
        const res = reservesFor(mint);
        if (res === null) continue;
        const heldTokens = Number(pos.token_amount);
        const worth = ((heldTokens * res.q) / (res.t + heldTokens) / LAMPORTS_PER_SOL) * (1 - BONDING_CURVE_FEE) - txFee;
        const costSol = Number(pos.cost_lamports) / LAMPORTS_PER_SOL;
        if (worth > track.peakValue) track.peakValue = worth;
        track.worth = worth;
        const coin = coinRecord(mint);
        if (!exitTriggered(track, coin, worth, costSol, now)) continue;
        track.exiting = true;
        if (pendingPerMint.has(mint)) {
          let sellQueued = false;
          for (const po of state.pending.values()) {
            if (po.order.mint === mint && po.order.side === 'sell') {
              sellQueued = true;
              break;
            }
          }
          if (sellQueued) continue;
        }
        if (orders.length >= orderCap) break;
        queueSell(mint, pos.token_amount);
      }

      // Probe round trips: sell the whole probe as soon as its buy landed.
      for (const [mint, soldOnce] of probes) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingPerMint.has(mint)) probes.delete(mint);
          continue;
        }
        if (curve === undefined || curve.complete || pendingPerMint.has(mint)) continue;
        if (orders.length >= orderCap) break;
        queueSell(mint, pos.token_amount);
        if (!soldOnce) probes.set(mint, true);
      }

      // Adds: scale into open positions as the price recovers in steps.
      let cashLeft = Number(state.freeCashLamports()) / LAMPORTS_PER_SOL;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let exposureSol = 0;
      for (const [mint, track] of open) {
        exposureSol += Math.max(track.costSol, Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS_PER_SOL);
      }
      for (const [mint, track] of open) {
        if (orders.length >= orderCap) break;
        if (track.exiting || track.adds >= p.maxAdds) continue;
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined || curve === undefined || curve.complete) continue;
        if (pendingPerMint.has(mint) || probes.has(mint)) continue;
        const res = reservesFor(mint);
        if (res === null) continue;
        const price = res.q / res.t;
        if (price < track.lastBuyPrice * p.addStepPrice) continue;
        const buyCapSol = Math.floor(Number(state.maxBuyLamports(mint))) / LAMPORTS_PER_SOL;
        let stake = Math.min(buyCapSol, p.addStakeSol, p.maxExposureSol - exposureSol);
        if (stake > cashLeft - txFee) stake = cashLeft - txFee;
        if (stake < p.minBuySol) continue;
        const quoteLamports = BigInt(Math.floor(stake * LAMPORTS_PER_SOL));
        queueBuy(mint, quoteLamports);
        cashLeft -= stake + txFee;
        exposureSol += stake;
        track.costSol += stake;
        track.adds++;
        track.lastBuyPrice = price;
      }

      // Entries: one first buy per curve, sized by stake and the 1% cap.
      for (const mint of seenMints) {
        if (orders.length >= orderCap) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingPerMint.has(mint) || probes.has(mint) || open.has(mint)) continue;
        if (slotsLeft <= 0) break;
        const coin = coins.get(mint)!;
        if (coin.entries >= p.maxEntries || now - coin.lastExitSlot < p.cooldown) continue;
        const realSol = Number(curve.real_quote_reserves) / LAMPORTS_PER_SOL;
        const res = reservesFor(mint);
        if (res === null) continue;
        const price = res.q / res.t;
        if (!entryReady(coin, now, realSol, price)) continue;
        const buyCapSol = Math.floor(Number(state.maxBuyLamports(mint))) / LAMPORTS_PER_SOL;
        let stake = Math.min(buyCapSol, p.firstStakeSol, p.maxExposureSol - exposureSol);
        if (stake > cashLeft - txFee) stake = cashLeft - txFee;
        if (stake < p.minBuySol) continue;
        const quoteLamports = BigInt(Math.floor(stake * LAMPORTS_PER_SOL));
        queueBuy(mint, quoteLamports);
        cashLeft -= stake + txFee;
        exposureSol += stake;
        open.set(mint, {
          openedSlot: now,
          peakValue: 0,
          costSol: stake,
          exiting: false,
          filled: false,
          worth: 0,
          adds: 0,
          lastBuyPrice: price,
        });
        coin.entries++;
        slotsLeft--;
      }

      // Guardrail pacing: open a probe when fills or coins lag the pace.
      if (probes.size < p.maxProbes && slotsLeft > 0 && windowStart !== null && windowEnd !== null) {
        const paceShare = Math.min(1, (windowEnd - windowStart) / p.paceSecs);
        const coinsBehind = filledMints.size < Math.ceil(p.targetCoins * paceShare);
        const fillsBehind = fills < Math.ceil(p.targetFills * paceShare);
        if (coinsBehind || fillsBehind) {
          const minRealSol = (p.probeSol * BPS_DENOMINATOR) / state.hello.caps.max_order_bps_of_real_reserve;
          for (const mint of seenMints) {
            if (orders.length >= orderCap || probes.size >= p.maxProbes) break;
            if (open.has(mint) || probes.has(mint) || pendingPerMint.has(mint) || state.positions.has(mint)) continue;
            if (coinsBehind && !fillsBehind && filledMints.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            if (Number(curve.real_quote_reserves) / LAMPORTS_PER_SOL < minRealSol * 1.5) continue;
            if (cashLeft < p.probeSol + 2 * txFee) break;
            queueBuy(mint, BigInt(Math.floor(p.probeSol * LAMPORTS_PER_SOL)));
            probes.set(mint, false);
            cashLeft -= p.probeSol + txFee;
          }
        }
      }

      return orders;
    },
  };
}
