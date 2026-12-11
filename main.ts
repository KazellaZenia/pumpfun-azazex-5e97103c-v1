// Pump.fun 6h paper sprint — surge-door dip pyramid, v1.
//
// Best-Version Evolution of the dip rider that banked +6.370 SOL dev
// (#22) on the prior same-template, same-dataset competition
// (u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81; this kit
// ships the identical dataset, sha256 b661ceee...). The shape is the
// proven one, re-implemented here: buy only proven runners — early
// inflow or early buyers plus a first peak of at least 2x — on the
// post-peak dip once the price has bounced off its low, then pyramid
// upward in +20% steps while the retest develops, with a trailing stop
// doing the selling. The prior competition's chase falsified 10/10
// alternatives on this dataset, so the shipped numbers are the proven
// ones; a small single-knob sweep on this kit decides whether any
// micro-patch beats them. See STATUS.md for the sweep table.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

// Wire the proven dip-pyramid strategy into the kit runner. The runner
// owns the batch loop and the order plumbing; this file only builds the
// strategy with the tuned parameters and hands it over.
const dipPyramidStrategy = createStrategy(DEFAULT_PARAMS);

await runBot(dipPyramidStrategy);
