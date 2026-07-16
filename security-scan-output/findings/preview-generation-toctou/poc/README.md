# Preview generation race PoC

This provider-free harness models the route's state transition. The vulnerable
mode lets five requests observe a null marker before the simulated Gemini await;
the fixed mode claims the marker first.

Run:

    node race-poc.mjs

Expected output:

    vulnerable: requests=5 providerCalls=5 persistedWinners=1
    fixed:      requests=5 providerCalls=1 persistedWinners=1

The script is self-contained and performs no network or database operations.
