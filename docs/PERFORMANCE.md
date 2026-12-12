# Performance

## Frozen benchmark

Committed alone as `8069f5d0341d1cd5477f5ea89019c3bf64ecea42`, before any optimization. SHA-256 of every file:

```
685473f950ae86a188a1cd8c679e545fd0e2472e49f7372e4a40dd30c300bcb1  bench/README.md
cc2edd64e6ae89f745b202b3fcf1636b147682092686655df98982c5501df835  bench/app-server.mjs
c2f05f59d8afe59ebc4ae47bd446e20b78a4973bf277b2b5ef97731aad690774  bench/config.mjs
e5a78a00ef833ebd1abff88620527d462e58957182e04674fab2e819f1fc8099  bench/edge.mjs
0d748beb9507e3a6f0bbad72cad92c5b3d488077842a04492ab72a0fcae2e5c3  bench/floor.mjs
44de3705e8af4eefe6e23bf48b19ac59a2a2c98fa51e8fb66ec5858c6e64b8e6  bench/measure.mjs
210188824ea61f9ce5c8dff3764414cffec5604eef41f40a244036d5a1cf3adc  bench/network.mjs
71618e16f65b1e49374db4e8287e8f325d3b8ecb1a210808162d08f43fa049ca  bench/report.mjs
c0f682ce1d42716ce00b5ef0b248b7e3f281c100176afcc4ab6af939fddc3ba4  bench/run.mjs
9218c8dfcfef7a7b2ac2d74ad12f1f46b109c57b591ba6062de315cc62217219  bench/seed.mjs
6c897e26f939473c9a22702804728a0f12787000cb6ba323205186809bfb352d  bench/stubs.mjs
483009e80759cf86ca022d3e66e2217e2daf5c2c57d81a11731a8110542b4250  bench/targets.mjs
```

Check: `shasum -a 256 bench/*`, or `git diff 8069f5d HEAD -- bench` (must be empty).

## Version 2, for the new interface

The site's interface changed while this work was going on (4ca780d), so that is now the version to
compare with. `bench/` stays frozen and unchanged; its commit here is a copy of 8069f5d with the same
hashes. Its page loads and "create an event" work on the new interface, its editing steps do not: Escape
now asks before discarding picked times, and a person is created when they save, not when they enter
their name. `bench-v2/` (see its README) replaces only those steps. Committed alone as
`e93f752f10131f96cbf045f234960e62e1b844a0`, before any optimization on top of the new interface:

```
1de1f544f89bb9086649a857edccc36bf6a875714c6accc8ecc05ff5d9ab7909  bench-v2/README.md
c9a99c765c7e13f6e1deca544197944715fef6f66c889ad3e4b150cb552cbf59  bench-v2/interactions.mjs
0886d178ccfb91a6f82702c46e3078dabc2b09e28d4d8f59fc49af300240915b  bench-v2/run.mjs
```

On the old interface both versions agree (phone, medians, before any optimization): start editing 381 / 376 ms, stop
editing 634 / 632 ms, name form to grid 574 / 575 ms. Raw: `bench-results/v2-validation.json`.
