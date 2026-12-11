// Surge-door dip pyramid v1 for u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.
//
// Best-Version Evolution from the Best Version So Far — the big-inflow dip
// rider that scored +6.370 SOL dev (#22) on the prior same-template,
// same-dataset comp u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81
// (this comp's kit carries the identical dataset sha256 b661ceee...).
// Same proven shape, re-implemented in this session: only proven runners
// (early inflow or early buyers + a >=2x first peak) are bought, on the
// post-peak dip after a bounce, then pyramided up in +20% steps while the
// retest develops, with a trailing stop doing the selling. The prior comp's
// chase falsified 10/10 alternatives on this dataset (bigger stakes, longer
// holds, wider/tighter filters, re-entry, retest-breakout, low slippage,
// late adds), so the shipped numbers are the proven ones; a small
// single-knob sweep on this kit decides whether any micro-patch beats them.
// See STATUS.md for the sweep table.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
