"""Train the local detector and export the runtime ONNX artifact."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import ssl
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
from zipfile import ZipFile

import certifi
from PIL import Image, ImageEnhance, ImageOps
from tfrecord.reader import tfrecord_loader
import torch

ROOT = Path(__file__).resolve().parents[1]
DATASET_URL = 'https://www.kaggle.com/api/v1/datasets/download/hubertpatrickmouton/day-old-chicken-dataset'
DATASET_SHA256 = 'f391da3d205e737a6180e75cee5c4e9a72b23d7bb74fdf844eee885cd7c24413'
SEED_URL = 'https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo11n.pt'
SEED_SHA256 = '0ebbc80d4a7680d14987a577cd21342b65ecfd94632bd9a8da63ae6417644ee1'
MODEL_SIZE = 640


def download(url, path, digest):
    request = Request(url, headers={'User-Agent': 'Aviary-Telemetry'})
    with urlopen(request, context=ssl.create_default_context(cafile=certifi.where()), timeout=90) as response:
        with path.open('wb') as destination:
            shutil.copyfileobj(response, destination)
    with path.open('rb') as artifact:
        if hashlib.file_digest(artifact, 'sha256').hexdigest() != digest:
            raise ValueError(f'Checksum mismatch for {path.name}')


def write_labels(path, boxes):
    with path.open('w') as labels:
        for x0, y0, x1, y1 in boxes:
            if x1 > x0 and y1 > y0:
                labels.write(f'0 {(x0 + x1) / 2:.7f} {(y0 + y1) / 2:.7f} {x1 - x0:.7f} {y1 - y0:.7f}\n')


def convert_dataset(archive, workspace):
    with ZipFile(archive) as dataset:
        for upstream, split in [('train', 'train'), ('valid', 'val'), ('test', 'test')]:
            images = workspace / 'images' / split
            labels = workspace / 'labels' / split
            images.mkdir(parents=True)
            labels.mkdir(parents=True)
            record_file = workspace / f'{split}.tfrecord'
            with dataset.open(f'{upstream}/Chickens.tfrecord') as source, record_file.open('wb') as target:
                shutil.copyfileobj(source, target)
            for index, record in enumerate(tfrecord_loader(str(record_file), None)):
                name = f'chick-{index:04d}'
                (images / f'{name}.jpg').write_bytes(bytes(record['image/encoded']))
                fields = ['xmin', 'ymin', 'xmax', 'ymax']
                boxes = zip(*(record[f'image/object/bbox/{field}'] for field in fields))
                write_labels(labels / f'{name}.txt', boxes)


def add_reference_crops(workspace):
    samples = json.loads((ROOT / 'scripts/chicken-calibration.json').read_text())
    footage = ROOT / 'public/cctv/farm-reference.webm'
    for index, sample in enumerate(samples):
        frame = workspace / 'frame.png'
        subprocess.run([
            'ffmpeg', '-v', 'error', '-y', '-ss', str(sample['time']), '-i', str(footage),
            '-frames:v', '1', str(frame),
        ], check=True)
        x, y, width, height = sample['crop']
        crop = Image.open(frame).crop((x, y, x + width, y + height))
        jpeg = workspace / 'crop.jpg'
        crop.save(jpeg)
        with Image.open(jpeg) as original:
            for variant in range(36 if sample['boxes'] else 18):
                flipped = variant % 2 == 1
                image = ImageOps.mirror(original) if flipped else original
                brightness = .79 + .065 * (variant // 2 % 7)
                color = .75 + .09 * (variant // 2 % 5)
                image = ImageEnhance.Color(ImageEnhance.Brightness(image).enhance(brightness)).enhance(color)
                name = f'aviary-{index}-{variant}'
                image.save(workspace / 'images/train' / f'{name}.jpg')
                boxes = []
                for x0, y0, w, h in sample['boxes']:
                    if flipped:
                        x0 = width - x0 - w
                    boxes.append((x0 / width, y0 / height, (x0 + w) / width, (y0 + h) / height))
                write_labels(workspace / 'labels/train' / f'{name}.txt', boxes)


def train(workspace):
    os.environ.setdefault('YOLO_CONFIG_DIR', str(workspace / 'ultralytics'))
    from ultralytics import YOLO

    seed = workspace / 'yolo11n.pt'
    dataset = workspace / 'day-old-chicks.zip'
    download(SEED_URL, seed, SEED_SHA256)
    download(DATASET_URL, dataset, DATASET_SHA256)
    convert_dataset(dataset, workspace)
    config = workspace / 'dataset.yaml'
    config.write_text(f'path: {json.dumps(str(workspace))}\ntrain: images/train\nval: images/val\ntest: images/test\nnames: {{0: chicken}}\n')
    device = 0 if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu'
    common = dict(data=str(config), epochs=14, imgsz=416, workers=0, cache=True, device=device,
                  project=str(workspace / 'runs'), plots=False, close_mosaic=4, degrees=12, fliplr=.5)

    detector = YOLO(seed)
    detector.train(**common, name='day-old', batch=12, freeze=7, patience=7, mosaic=.65, scale=.45, flipud=.25)

    add_reference_crops(workspace)
    detector = YOLO(detector.trainer.best)
    detector.train(**common, name='calibrated', batch=16, freeze=4, mosaic=.75, scale=.6,
                   flipud=.15, lr0=.001, optimizer='AdamW')
    exported = YOLO(detector.trainer.best).export(
        format='onnx', imgsz=MODEL_SIZE, opset=17, simplify=False, dynamic=False, device='cpu',
    )
    destination = ROOT / 'public/vision/chicken-detector.onnx'
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(exported, destination)
    print(f'Exported {destination}')


if __name__ == '__main__':
    with TemporaryDirectory(prefix='aviary-training-') as temporary:
        train(Path(temporary))
