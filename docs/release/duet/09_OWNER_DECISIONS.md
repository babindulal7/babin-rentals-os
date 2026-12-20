# Owner decisions for the Duet release

Each row: the question, the options, Agent A's suggestion, and the answer when Babin gives it. Work that does not depend on a row continues meanwhile.

| # | Question | Options | Suggestion | Answer |
|---|---|---|---|---|
| D-1 | Which line is the internal-trial candidate: `main` or `release/v1-internal-trial`? | (a) main, then re-cut the trial branch from it; (b) keep the trial branch and back-port to it | (a): main has #681's merged chain and CI; the trial branch holds the same SQL under other numbers | open |
