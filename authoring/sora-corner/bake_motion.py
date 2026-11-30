"""Bake registered sleeve and hand contours into a single browser texture."""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SOURCE = Path(__file__).resolve().parent
RUNTIME = SOURCE.parents[1] / "blog/sora-corner"
LAYOUT = json.loads((RUNTIME / "atlas.json").read_text())
GUIDES = json.loads((SOURCE / "arm-guides.json").read_text())
SIZE = tuple(LAYOUT["portrait"])


def isolate_arm(rgba, outline):
    polygon = np.array([tuple(map(int, p.split(","))) for p in outline.split()])
    mask = np.zeros(rgba.shape[:2], np.uint8)
    cv2.fillPoly(mask, [polygon], 255)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    labels = np.where(cv2.dilate(mask, kernel), cv2.GC_PR_BGD, cv2.GC_BGD).astype("uint8")
    labels[mask > 0] = cv2.GC_PR_FGD
    labels[cv2.erode(mask, kernel) > 0] = cv2.GC_FGD
    labels[rgba[:, :, 3] < 16] = cv2.GC_BGD
    cv2.setRNGSeed(4)
    cv2.grabCut(rgba[:, :, :3].copy(), labels, None, np.zeros((1, 65)), np.zeros((1, 65)),
                4, cv2.GC_INIT_WITH_MASK)
    return cv2.GaussianBlur((labels % 2).astype("float32"), (3, 3), .45)


def warp_points(source, target, domain, regularization):
    # Thin-plate spline fit. Scaling coordinates keeps the solve well conditioned.
    pins = source / 100
    def kernel(q):
        squared = np.sum((q[..., None, :] - pins) ** 2, axis=-1)
        return squared * np.log(np.maximum(squared, 1e-9))
    affine = np.c_[np.ones(len(pins)), pins]
    matrix = np.block([[kernel(pins) + regularization * np.eye(len(pins)), affine],
                       [affine.T, np.zeros((3, 3))]])
    weights = np.linalg.solve(matrix, np.vstack([target - source, np.zeros((3, 2))]))
    q = domain / 100
    return domain + kernel(q) @ weights[:-3] + q @ weights[-2:] + weights[-3]


def contour(mask, fingertip):
    paths, _ = cv2.findContours(np.uint8(mask > .5), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    points = max(paths, key=cv2.contourArea)[:, 0].astype("float32")
    start = np.argmin(np.linalg.norm(points - fingertip, axis=1))
    points = np.vstack([np.roll(points, -start, axis=0), points[start]])
    lengths = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    distances = np.linspace(0, lengths[-1], 101)
    return np.stack([np.interp(distances, lengths, axis) for axis in points.T], axis=-1)


def match_contours(first, second, pins_a, pins_b):
    # Match in drawing order around the silhouette, starting from the fingertip.
    middle = (pins_a + pins_b) / 2
    a = warp_points(pins_a, middle, first, .005)
    b = warp_points(pins_b, middle, second, .005)
    size = len(a)
    cost = np.full((size+1, size+1), np.inf)
    cost[0, 0] = 0
    back = {}
    for i in range(1, size+1):
        for j in range(max(1, i-28), min(size, i+28)+1):
            choices = (cost[i-1, j-1], cost[i-1, j]+10, cost[i, j-1]+10)
            direction = int(np.argmin(choices))
            cost[i, j] = choices[direction] + np.sum((a[i-1] - b[j-1]) ** 2)
            back[i, j] = direction
    i = j = size
    matches = []
    while i and j:
        matches.append((i-1, j-1))
        direction = back[i, j]
        i -= direction != 2
        j -= direction != 1
    selected = np.array(matches[::-1])[np.linspace(0, len(matches)-2, 44).astype(int)]
    return (np.vstack([first[selected[:, 0]], pins_a[1:]]),
            np.vstack([second[selected[:, 1]], pins_b[1:]]))


def clean_plates(colors, masks):
    # Reveal hair and dress behind the moving arm using the other six drawings.
    quality = np.full(colors[0].shape[:2], -1, dtype="float32")
    donor = np.zeros_like(colors[0])
    for i in (4, 3, 2, 1, 0, 5, 6):
        distance = cv2.distanceTransform(np.uint8(masks[i] < .12), cv2.DIST_L2, 3)
        score = np.minimum(distance, 12)
        better = score > quality
        donor[better] = colors[i][better]
        quality[better] = score[better]
    for channel in range(4):
        plane = np.uint8(donor[:, :, channel].clip(0, 1) * 255)
        donor[:, :, channel] = cv2.inpaint(plane, np.uint8(quality < 1), 3, cv2.INPAINT_TELEA) / 255
    plates = []
    for color, mask in zip(colors, masks):
        hole = cv2.GaussianBlur(cv2.dilate(mask, np.ones((5, 5), np.uint8)), (3, 3), .6)[:, :, None]
        plates.append(color * (1-hole) + donor * hole)
    return plates


def paint(arm, target, source, grid):
    coarse = grid[::2, ::2]
    displacement = (warp_points(target, source, coarse, .0005) - coarse).astype("float32")
    lookup = ((grid - grid[0, 0]) / 2).astype("float32")
    move = cv2.remap(displacement, lookup, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return cv2.remap(arm, (grid + move).astype("float32"), None, cv2.INTER_LINEAR)


def bake():
    cv2.setNumThreads(1)
    images, colors, masks, pins = [], [], [], []
    for name, guide in GUIDES.items():
        image = Image.open(SOURCE / f"{name}.png").convert("RGBA").resize(SIZE, Image.Resampling.LANCZOS)
        images.append(image)
        colors.append(np.asarray(image.convert("RGBa")).astype("float32") / 255)
        masks.append(isolate_arm(np.asarray(image), guide["outline"]))
        pins.append(np.array(guide["pins"], dtype="float32"))
    plates = clean_plates(colors, masks)
    atlas = Image.new("RGBA", (LAYOUT["size"],) * 2)
    pad, steps, columns = (LAYOUT[key] for key in ("padding", "steps", "columns"))
    x, y, width, height = LAYOUT["patch"]
    yy, xx = np.mgrid[y:y+height, x:x+width]
    grid = np.stack([xx, yy], axis=-1)
    def place_patch(image, index):
        left = pad + (index % columns) * (width + 2*pad)
        top = SIZE[1] + 3*pad + (index // columns) * (height + 2*pad)
        assert left+width <= atlas.width and top+height <= atlas.height
        atlas.paste(image, (left, top))
    for i, image in enumerate(images):
        atlas.paste(image, (pad + i*(SIZE[0]+2*pad), pad))
        place_patch(image.crop((x, y, x+width, y+height)), i*steps)
    for i in range(len(images)-1):
        pa, pb = match_contours(contour(masks[i], pins[i][0]), contour(masks[i+1], pins[i+1][0]), pins[i], pins[i+1])
        arms = [colors[j] * masks[j][:, :, None] for j in (i, i+1)]
        for k in range(1, steps):
            t = k / steps
            mix = t*t*(3-2*t)
            target = pa*(1-t) + pb*t
            arm = paint(arms[0], target, pa, grid)*(1-mix) + paint(arms[1], target, pb, grid)*mix
            plate = plates[i][y:y+height,x:x+width]*(1-mix) + plates[i+1][y:y+height,x:x+width]*mix
            rgba = arm + plate*(1-arm[:, :, 3:])
            image = Image.frombytes("RGBa", (width, height), np.uint8(rgba.clip(0,1)*255+.5).tobytes())
            place_patch(image.convert("RGBA"), i*steps+k)
    atlas.save(RUNTIME / "gestures.webp", quality=92, method=6)


if __name__ == "__main__":
    bake()
