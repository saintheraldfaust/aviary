# Aviary Telemetry

Aviary is a research prototype for reconciling poultry operations with camera evidence. It asks whether a reviewer can trace a recorded collection, hatchery transfer, or dispatch back to the relevant camera and time window, then see where the footage and records agree or require follow-up.

For example, a camera may show crates approaching a van. The footage can locate the loading activity in time, while the dispatch record supplies the product, quantity, and destination. The reviewer needs both sources and enough context to tell whether they refer to the same event.

![CCTV review workspace showing moving sample footage, real-time motion screening, and evidence review](screenshots/cctv-review.png)

The local build screens frames as the sample clips, an imported recording, or a local camera plays. It highlights regions where motion is detected and logs the intervals. The bundled clips are synthetic. Archive labels, record links, and query answers use sample data. See the [ongoing research notes](RESEARCH.md) for the proposed reconciliation method and evaluation.

## Run locally

```sh
npm ci
npm run desktop
```

Open **CCTV intelligence** to watch motion screening on the sample replay. Select **Import recording** to screen a file during playback or **Use local camera** to screen a device camera.
