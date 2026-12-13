![check](https://img.shields.io/badge/makefun%20check-0-brightgreen)
![rows](https://img.shields.io/badge/board-200%20rows-blue)
![watchlist](https://img.shields.io/badge/watchlist-40%2F40-blueviolet)
![model](https://img.shields.io/badge/model-14%20columns-informational)
![license](https://img.shields.io/badge/license-MIT-lightgrey)

# Token Radar

A pre-token radar for the make.fun token-radar-01 bounty. It ranks 200 protocols with no token on record (40 from the watchlist, 160 early ones) by an implied value, and shows the model's proof and a farm plan for each row.

## Run

```
node main.ts --input token-radar-01-kit/input/snapshot.json
```

The output goes to `out/` (or `$MAKEFUN_OUTPUT_DIR`): `board.json`, `data.js`, `dossier.json`, and the dashboard with its screenshots.

## How it works

- **Model** (`lib/model.ts`): 14 bounded columns fit on 87 priced rows, with an interval bracket around the fitted formula. `zOf` clamps each z so the implied value stays under the gate cap of 1e14.
- **Frozen coefficients**: the shipped numbers are frozen so two runs write identical bytes; the runtime refit is printed beside them.
- **Proof**: each row carries `z_proof`, a recomputation of z from its 14 columns, so board and proof can be checked row by row.
- **Honest numbers**: the dashboard shows the plain ablation, the held-out RMSE, the no-model clean sheet, and the inversion (rank correlation between TVL and implied value).
- **Leap per row**: every row carries its TVL rank and its leap (tvl_rank − rank), so the model's reordering is checkable row by row, not only in the inversion panel.
- **Farm verdict and net per hour**: every row carries its farm economics and a verdict with the net per hour: net = capital × (implied multiple − 1) − gas over the hold, over the hours the plan takes (Farm at $10/h or more, Worth it at $0, Thin at −$15, else Skip). It is a projection from the model, not a promised yield, and the thresholds ship in `data.js`.
- **Farm desk**: pick any row, set the capital and the hold with sliders, and the desk projects the plan day by day (multiple, gain, gas, net) from the model's implied multiple and the row's gas. The plan exports as JSON and CSV, both in the open, with copy and download, and Open row proof takes the same row's proof and plan. `#at=desk&d=<slug>&c=<capital>&h=<hold>` opens the desk alone; its last day equals the row's economics at the same capital and hold, and the board check enforces that.
- **Board view**: `#at=board` holds the whole board (all rows, no cap), then the desk, then a proof strip with the formula and the fit's numbers, so the board, the plans and the proof are on one page.
- **Cover**: the dashboard opens on a 2-second cover: top protocol, its implied value and bracket, watchlist coverage, R², held-out RMSE and rank correlation, the first five board rows with their verdict and net per hour, the model (formula, bracket, best ablation column, RMSE, walk-forward, two-fold held-out, calibration slope) and the top row's farm economics, verdict and plan. The title states the spec and `#at=board` opens the focused board view.

## Notes

- `vendor/makefun-board.ts` stays byte-identical to the kit's copy.
- No submission is made from this repository.
