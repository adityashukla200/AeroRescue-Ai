"""Run in a separate Ultralytics environment against private source material."""

import os, sys, hashlib, json
from pathlib import Path
from ultralytics import YOLO
import cv2
import numpy as np
from vision import Detector

root = Path(sys.argv[1])
checkpoint = root / "best.pt"
assert (
    hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    == "59d47f7c1fc1c392e417a09f55cbc786ec9a3de1e5bbabb71334535f5b9bd3cc"
)
pt = YOLO(checkpoint)
assert pt.names == {0: "person"}
onnx = root / "best.onnx"
if not onnx.exists():
    pt.export(
        format="onnx", imgsz=416, opset=17, simplify=False, device="cpu", dynamic=False
    )
os.environ["MODEL_SHA256"] = hashlib.sha256(onnx.read_bytes()).hexdigest()
net = Detector(onnx)
errors = []
manifest = json.loads((root / "sample.json").read_text())
images = [root / Path(p).name for p, _ in manifest["pairs"] if p.startswith("test/")]
assert len(images) == 25 and all(p.is_file() for p in images), (
    "Place all 25 manifest test images beside best.pt"
)
for image in images:
    f = cv2.imread(str(image))
    original = pt.predict(
        f,
        device="cpu",
        rect=False,
        imgsz=416,
        conf=0.25,
        iou=0.7,
        max_det=100,
        verbose=False,
    )[0].boxes.data.numpy()
    converted = net.predict(f, 0.25)
    assert len(original) == len(converted), image
    for row, box in zip(original, converted):
        errors.append(abs(row[:5] - [*box["xyxy"], box["confidence"]]))
assert images and errors
err = np.max(errors, axis=0)
print(
    len(images),
    "images",
    len(errors),
    "boxes",
    err,
    "SHA256",
    os.environ["MODEL_SHA256"],
)
assert max(err[:4]) < 0.01 and err[4] < 0.0001
