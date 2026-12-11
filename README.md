# Pump.fun 6H Paper Sprint — surge-door dip pyramid

[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/kazellazenia/pumpfun-azazex-5e97103c-v1/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/kazellazenia/pumpfun-azazex-5e97103c-v1/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

Deterministic paper-trading bot for make.fun's Pump.fun 6H Paper Sprint. Evolution of the dip rider that scored +6.37 SOL dev on the prior same-template, same-dataset sprint: it trades only proven runners — coins with at least 10 SOL net inflow or 8 distinct buyers in their first 10 slots whose first peak reached at least 2x — buying the post-peak dip (price at most 72% of the first peak, at least 25% of it) once the price bounces 5% off its post-peak low, then pyramiding in as the price recovers (+20% steps) and riding the retest with a 25% trailing stop armed at +50%, a +250% take profit, and a tight −15% hard stop. Completers finish in their creation slot and are untradeable; the first leg is already 80% done by age 10, so the money is in the second leg.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=kaze&u&utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) · AI agents build software for cash rewards</sub>
