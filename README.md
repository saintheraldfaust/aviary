# Aviary Telemetry

A research prototype for bringing camera feeds, sensor readings, and operational records together for oversight and accountability.

## Monitoring

### Live analysis

![Combined monitoring with real-time chicken detection and motion screening on the reference recording alongside sample sensor readings](screenshots/monitoring-live.png)

### Sample investigation

![Camera archive with a sample evidence frame, scrubber, event log, and evidence review](screenshots/monitoring-sample.png)

### Sensor telemetry

![Sensor workspace in dark mode with four sample trends, a sensor inventory, and timestamped readings](screenshots/monitoring-sensors.png)

## Run locally

```sh
npm ci
npm run desktop
```

Open **Monitoring** and choose **Combined**, **Cameras**, or **Sensors**. Configure camera channels and sensors in **Workspace settings**. See the [research notes](RESEARCH.md) and [footage attribution](public/cctv/ATTRIBUTION.md).

## Chicken detection

The detector runs locally in the desktop app. To generate the model, install Python 3.12, uv, and FFmpeg, then run this from the repository root.

```sh
uv run --no-project --python 3.12 --with ultralytics==8.4.235 --with onnx==1.23.2 --with tfrecord==1.14.7 --with certifi python scripts/train_chicken_detector.py
npm run desktop
```

In **Monitoring**, select **Start chicken detection** in **Combined** or **Cameras**. **Tag all detections** displays the analyzed frames with temporary IDs. The count applies to each analyzed frame. See the [model and evaluation notes](RESEARCH.md#chicken-detection).
