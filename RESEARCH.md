# Aviary Telemetry research

## Research question

Can timestamped camera evidence, environmental readings, and farm records help a reviewer resolve discrepancies faster, with fewer incorrect links, than footage or operating records alone?

Start with egg collection, hatchery tray transfers, and dispatch loading. Each has a physical action, a place where it can be observed, and a record with its own purpose and granularity. A single dispatch may span several clips, and one tray movement may involve several batches. This makes reconciliation a test of context as well as video recognition.

## Related work

- **Poultry monitoring.** Dawkins et al. field-tested optical flow from commercial broiler houses as a way to assess flock welfare. That work motivates low-cost video screening. Aviary studies discrete operational events such as loading and tray transfers, with transaction links evaluated separately from motion detection. [Oxford Research Archive](https://ora.ox.ac.uk/objects/uuid%3A1358b234-734c-47a0-94c8-8a8515587b04)
- **Video and transaction reconciliation.** IBM researchers combined point-of-sale video and transaction logs to rank events for review. Poultry operations add a different matching problem because activity spans rooms, a record may be entered after the event, and one transaction may aggregate several movements. [IBM Research, WACV 2012](https://research.ibm.com/publications/multimodal-ranking-for-non-compliance-detection-in-retail-surveillance)
- **Evidence retrieval.** Ego4D evaluates whether a natural-language query can retrieve the interval containing its answer. Aviary takes the same interval-first approach as a proposed evaluation method for fixed cameras, with additional checks for location and transaction references. [Ego4D Episodic Memory](https://ego4d-data.org/docs/benchmarks/episodic-memory/)
- **Event data and provenance.** GS1 EPCIS structures records around a physical event and its business context. W3C PROV provides a model for tracing derived records to the source material and activity that produced them. Aviary uses both as references for the proposed evidence record. [GS1 EPCIS](https://ref.gs1.org/standards/epcis/2.0.1/) · [W3C PROV-DM](https://www.w3.org/TR/prov-dm/)

## Proposed evidence model

| Record | What to keep |
| --- | --- |
| Recording segment | Camera and zone, original clip reference, start and end, camera time offset with uncertainty, and missing or unreadable intervals. |
| Sensor reading | Input ID, observed time and location, measurement, value and unit, collection method, and calibration or quality information when available. |
| Observation | Event class, source segment, visible details, quantity only when countable, model or rule version, and processing time. |
| Farm transaction | Reference, business activity, zone, batch or SKU when available, quantity and unit, reported occurrence time, entry time, and sync time. |
| Candidate link | Observation and transaction references, match window, supporting and conflicting fields, and competing candidates. |
| Review | Decision, rationale, reviewer, review time, and any later correction. |

Compare evidence by **site, zone, activity, and a time window** before using batch or quantity. Estimate camera clock offset separately from the delay between work and data entry. Preserve possible one-to-many links and present competing matches for review.

A review queue needs to distinguish an observation awaiting a record, a record without observable footage, and two sources that disagree. An outage or an obstructed view is a coverage gap. An unlinked event remains open to late records and can be revisited after synchronization.

A proposed query response returns the camera, interval, observable claim, and candidate transaction reference. If the interval is unavailable, occluded, or lacks enough detail, the response gives the reason it cannot resolve the query.

## First experiment

Annotate events and source intervals independently of the transaction log, then reconcile them with a second reviewer. Include clean matches, late entries, repeated movements, empty windows, lighting changes, and unavailable footage. Keep contiguous shifts and camera views together when dividing development and test footage to avoid tuning on near-duplicate clips.

| Comparison | Measurement |
| --- | --- |
| Uniform sampling versus motion-screened sampling at the same processing budget | Recall by event type, footage sent to the model, and processing time per hour of recording. |
| Timestamp-only matching versus time, zone, and activity matching | Precision and recall of accepted links, false links per camera-hour, and the fraction of cases the matcher leaves unresolved. |
| Raw footage and logs versus the evidence review workspace | Time to make a correct review decision, incorrect resolutions, and unresolved cases. |
| Query answers with source intervals versus retrieval by event label | Recall at ranks 1 and 5 under a stated temporal overlap threshold, unsupported claims, and accuracy on questions without sufficient evidence. |

Report available footage hours by zone, event counts by class, timestamp error, and the operating conditions for each run. Publish results with the baseline, model or rule version, and the failure cases. Keep identifying footage and private operational records outside public experiment artifacts.

## Current status

- The prototype samples decoded playback frames every 250 ms for recorded and device-camera sources. It compares luminance in an 8 × 6 grid and highlights changing regions. The waveform displays the largest fraction of changed pixels in a grid cell. Inspecting a sample shows its video timestamp, peak cell change, and whole-frame change. The real-time log requires consecutive above-threshold samples. Imported files can also be scanned separately with a whole-frame baseline.
- Monitoring provides camera and sensor views and a combined view. The combined view shows the camera alongside the latest readings for its assigned house. The channel monitor uses credited reference footage. A separate sample investigation uses generated stills and scripted events and answers. The sensor view plots timestamped manual readings and has a separate set of sample readings. Automated sensor ingestion and cross-source event matching remain research work.
- The next evidence-reconciliation milestone is a manually annotated set of fixed-camera clips and corresponding records. Field accuracy, matching performance, and reviewer speed remain unmeasured.

## Chicken detection

The local detector uses a single-class YOLO11n model trained on the Day Old Chicken Dataset, then fine-tuned with boxed chicks and empty background crops from the reference recording. The model and training dataset are generated or downloaded locally. The upstream Kaggle listing identifies CC BY-SA 4.0, and the archive attributes the source images to Roboflow with CC BY 4.0. The reference recording is separately attributed. [Day Old Chicken Dataset](https://www.kaggle.com/datasets/hubertpatrickmouton/day-old-chicken-dataset) · [ChickenCount source](https://universe.roboflow.com/chickenvision-a3w6d/chickencount) · [Reference footage attribution](public/cctv/ATTRIBUTION.md)

ONNX Runtime Web runs in a worker on sampled video frames. It uses WebGPU when the model can run there and falls back to CPU inference. Dense mode scans four overlapping tiles, assigns detections to the tile containing their center, and suppresses overlapping boxes. The view draws the boxes on the exact frame analyzed by the model. IDs associate nearby boxes across scans and can change through occlusion or camera motion. [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/) · [WebGPU execution provider](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html)

The trained checkpoint reached 0.836 mAP at 0.50 box IoU and 0.485 mAP across IoU thresholds 0.50–0.95 on the dataset's 22 held-out images (255 labeled chicks). On one frame of the reference recording, Electron on an Apple M4 reported 91 detections in a 68 ms full-frame scan and 264 in a 144 ms dense scan using WebGPU. The reference recording was used for calibration and had no full-frame ground-truth count.

Evaluate count error against manually annotated frames from different cameras and flocks. Break out precision, recall, count error, ID switches, and scan latency by flock density, lighting, camera height, and bird age. Accuracy on new sites remains unmeasured.
