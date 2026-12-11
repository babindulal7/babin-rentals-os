import test from 'node:test';
import assert from 'node:assert/strict';
import { planReconciliation } from './reconciliation-plan.mjs';
const base = {
  "feedHealthy": true,
  "now": 600000,
  "observedAt": 599999,
  "event": {
    "externalId": "e1",
    "revision": 2,
    "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  },
  "mappings": [
    {
      "externalId": "e1",
      "localId": "l1"
    }
  ],
  "receipts": [
    {
      "externalId": "e1",
      "localId": "l1",
      "revision": 1,
      "digest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    }
  ],
  "osChangedSinceBaseline": false
};
const cases = [
  [
    "mapped newer event",
    {},
    "review"
  ],
  [
    "stale feed",
    {
      "observedAt": 300000
    },
    "hold"
  ],
  [
    "future feed",
    {
      "observedAt": 600001
    },
    "hold"
  ],
  [
    "unhealthy",
    {
      "feedHealthy": false
    },
    "hold"
  ],
  [
    "missing mapping",
    {
      "mappings": []
    },
    "hold"
  ],
  [
    "duplicate mapping",
    {
      "mappings": [
        {
          "externalId": "e1",
          "localId": "l1"
        },
        {
          "externalId": "e1",
          "localId": "l1"
        }
      ]
    },
    "hold"
  ],
  [
    "local collision",
    {
      "mappings": [
        {
          "externalId": "e1",
          "localId": "l1"
        },
        {
          "externalId": "e2",
          "localId": "l1"
        }
      ]
    },
    "hold"
  ],
  [
    "exact replay",
    {
      "event": {
        "externalId": "e1",
        "revision": 1,
        "digest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
      }
    },
    "replay"
  ],
  [
    "same version conflict",
    {
      "event": {
        "externalId": "e1",
        "revision": 1,
        "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      }
    },
    "hold"
  ],
  [
    "out of order",
    {
      "event": {
        "externalId": "e1",
        "revision": 0,
        "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      }
    },
    "hold"
  ],
  [
    "OS conflict",
    {
      "osChangedSinceBaseline": true
    },
    "hold"
  ],
  
  [
    "bad digest",
    {
      "event": {
        "externalId": "e1",
        "revision": 2,
        "digest": "bad"
      }
    },
    "hold"
  ],
  [
    "duplicate receipt",
    {
      "receipts": [
        {
          "externalId": "e1",
          "localId": "l1",
          "revision": 1,
          "digest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
        },
        {
          "externalId": "e1",
          "localId": "l1",
          "revision": 1,
          "digest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
        }
      ]
    },
    "hold"
  ],
  [
    "mismatched receipt",
    {
      "receipts": [
        {
          "externalId": "e1",
          "localId": "l2",
          "revision": 1,
          "digest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
        }
      ]
    },
    "hold"
  ]
];
for (const [name, patch, expected] of cases) test(name, () => {
  const result = planReconciliation({...base, ...patch});
  assert.equal(result.state, expected);
  assert.equal(result.mayWrite, false);
});
test('missing OS conflict evidence is denied', () => assert.equal(planReconciliation({...base, osChangedSinceBaseline: undefined}).state, 'hold'));
