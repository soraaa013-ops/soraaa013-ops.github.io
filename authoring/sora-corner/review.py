"""Capture Sora's production rendering and check the visual review before release."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RUNTIME = ROOT / "blog/sora-corner"
REVIEW = HERE / "review"
CELS = ("guard", "temple", "cheek", "lift", "collar", "offer", "touch")
EVIDENCE = ("poses.webp", "motion.webp", "widget.webp")
CRITERIA = ("identity", "anatomy", "transitions", "integration")


def fingerprint(files):
    h = sha256()
    for path in sorted(files):
        h.update(path.relative_to(ROOT).as_posix().encode() + b"\0")
        h.update(sha256(path.read_bytes()).digest())
    return h.hexdigest()


def inputs(include_posters=True):
    files = [p for p in RUNTIME.rglob("*") if p.is_file()]
    if not include_posters:
        posters = {"rest.webp", "reach.webp", *(name+".webp" for name in CELS)}
        files = [p for p in files if p.name not in posters]
    files += [HERE / (name + ".png") for name in CELS]
    files += [HERE / name for name in ("SoraModel.kt", "arm-guides.json", "bake_motion.py", "capture.cjs", "review.py")]
    files += [ROOT / name for name in ("blog/sora-corner.html",
                                         ".github/scripts/cubism_runtime.py")]
    return fingerprint(files)


def evidence():
    return fingerprint([REVIEW / name for name in EVIDENCE])


def reference_checks(folder):
    from PIL import Image, ImageChops, ImageStat
    scores = {}
    resting_hand = (103, 333, 165, 391)
    neutral = Image.open(folder / "key-collar.png").crop(resting_hand).convert("RGB")
    for name in CELS:
        actual = Image.open(folder / f"key-{name}.png").convert("RGBA")
        reference = Image.open(HERE / f"{name}.png").resize((260, 460), Image.Resampling.LANCZOS)
        aligned = Image.new("RGBA", actual.size)
        aligned.alpha_composite(reference)
        masks = [im.getchannel("A").point(lambda v: 255 if v >= 128 else 0) for im in (aligned, actual)]
        overlap = ImageStat.Stat(ImageChops.darker(*masks)).sum[0] / ImageStat.Stat(ImageChops.lighter(*masks)).sum[0]
        bg = Image.new("RGBA", actual.size, "#535769")
        surfaces = [Image.alpha_composite(bg, im).convert("RGB") for im in (aligned, actual)]
        error = max(ImageStat.Stat(ImageChops.difference(*surfaces)).mean)
        if overlap < .985 or error > 4:
            raise ValueError(f"{name}: silhouette overlap {overlap:.4f}, channel error {error:.2f}")
        hand = actual.crop(resting_hand).convert("RGB")
        hand_error = max(ImageStat.Stat(ImageChops.difference(neutral, hand)).mean)
        if hand_error > 24:
            raise ValueError(f"{name}: resting hand moved against the skirt ({hand_error:.2f})")
        scores[name] = round(overlap, 4)
    # At 260 px wide, switching cel ownership must not jump the painted hand.
    for cut in range(1, 12):
        pair = [Image.open(folder / f"cut-{cut}{tag}.png").convert("RGBA") for tag in ("a","b")]
        frames = [Image.alpha_composite(Image.new("RGBA", im.size, "#535769"),im).convert("RGB") for im in pair]
        delta = ImageChops.difference(*frames).crop((4,40,152,299))
        channels = delta.split()
        largest = ImageChops.lighter(ImageChops.lighter(channels[0], channels[1]), channels[2])
        if sum(largest.histogram()[26:]) > 32 or max(ImageStat.Stat(delta).mean) > .9:
            raise ValueError(f"Visible jump across pose {cut/2}")
        if cut % 2:
            for key in CELS[cut//2:cut//2+2]:
                image = Image.open(folder / f"key-{key}.png").convert("RGBA")
                reference = Image.alpha_composite(Image.new("RGBA",image.size,"#535769"),image).convert("RGB")
                difference = ImageChops.difference(reference,frames[0]).crop((4,40,152,299))
                if max(ImageStat.Stat(difference).mean) < 2:
                    raise ValueError(f"Missing in-between next to {key}")
    return scores


def write_fallbacks(folder):
    from PIL import Image
    for key in CELS:
        name = {"collar": "rest", "touch": "reach"}.get(key, key)
        Image.open(folder / f"key-{key}.png").save(RUNTIME / f"{name}.webp", quality=92, method=5)


def write_sheets(folder):
    from PIL import Image, ImageDraw
    review_bg = "#282d34"
    groups = {
        "Drawing": [folder / f"key-{n}.png" for n in CELS],
        "Ribbon": [folder / "guard" / f"{i:02}.png" for i in (0, 6, 9, 12, 16, 24, 39)],
        "Touch": [folder / "reach" / f"{i:02}.png" for i in (0, 5, 7, 9, 12, 20, 30)],
        "Interrupt": [folder / "interrupt" / f"{i:02}.png" for i in (9, 12, 13, 16, 19, 24, 40)]
    }
    sheet = Image.new("RGB", (7*150, 4*282), review_bg)
    pen = ImageDraw.Draw(sheet)
    for row, (label, paths) in enumerate(groups.items()):
        for col, path in enumerate(paths):
            frame = Image.open(path).convert("RGBA")
            frame.thumbnail((146, 254), Image.Resampling.LANCZOS)
            x, y = col*150, row*282
            sheet.paste(frame, (x+2, y), frame)
            moment = path.stem.split("-")[-1] if row == 0 else f"{int(path.stem)/24:.2f}s"
            pen.text((x+8, y+258), f"{label} / {moment}", fill="#d6dde2")
    sheet.save(REVIEW / "poses.webp", quality=90, method=5)

    motion = []
    for i in range(50):
        panel = Image.new("RGB", (3*190, 359), review_bg)
        for col, (action, last) in enumerate((("guard",48), ("reach",35), ("interrupt",49))):
            im = Image.open(folder / action / f"{min(i,last):02}.png").convert("RGBA")
            im.thumbnail((190,336), Image.Resampling.LANCZOS)
            panel.paste(im, (col*190, 0), im)
            ImageDraw.Draw(panel).text((col*190+8, 338), action, fill="white")
        motion.append(panel)
    motion[0].save(REVIEW / "motion.webp", save_all=True, append_images=motion[1:], duration=42, loop=0, quality=84)
    sheet = Image.new("RGB", (5*265, 432), review_bg)
    for i, label in enumerate(("desktop","phone","reduced","fallback","static")):
        sheet.paste(Image.open(folder / (label+".png")), (i*265,0))
        ImageDraw.Draw(sheet).text((i*265+8,412),label, fill="white")
    sheet.save(REVIEW / "widget.webp",quality=88)


def capture(url):
    REVIEW.mkdir(exist_ok=True)
    with TemporaryDirectory() as temp:
        folder = Path(temp)
        def browser(mode):
            run(["node", HERE / "capture.cjs", mode, url, folder], check=True)
        source = inputs(include_posters=False)
        browser("model")
        scores = reference_checks(folder)
        write_fallbacks(folder)
        browser("widget")
        if inputs(include_posters=False) != source:
            raise ValueError("Sources changed during capture. Repeat against one build.")
        write_sheets(folder)
        record = {"inputs": inputs(), "evidence": evidence(), "silhouetteIoU": scores,
                  "geometry": json.loads((folder / "geometry.json").read_text())}
        (REVIEW / "capture.json").write_text(json.dumps(record, indent=2) + "\n")
        print("Captured candidate", record["inputs"])


def check():
    capture = json.loads((REVIEW / "capture.json").read_text())
    decision = json.loads((REVIEW / "decision.json").read_text())
    if inputs() != capture["inputs"] or evidence() != capture["evidence"]:
        raise ValueError("Model, presentation or samples changed. Capture fresh evidence.")
    if (decision.get("inputs"), decision.get("evidence")) != (capture["inputs"], capture["evidence"]):
        raise ValueError("The decision covers a different capture. Review the new sheets.")
    if decision.get("decision") != "accept" or not decision.get("reviewer", "").strip():
        raise ValueError("Visual review has not accepted this version.")
    for criterion in CRITERIA:
        if not decision.get("observations", {}).get(criterion, "").strip():
            raise ValueError(f"Missing review observation: {criterion}")
    print("Visual review accepted:", decision["reviewer"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("check")
    commands.add_parser("capture").add_argument("url", help="Local preview URL ending in /blog/")
    args = parser.parse_args()
    if args.command == "capture":
        capture(args.url)
    else:
        check()
