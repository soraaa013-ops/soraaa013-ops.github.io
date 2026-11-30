"""Install the redistributable browser runtime in the published app, cached by digest."""
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
import subprocess

URL = "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js"
DIGEST = "25ae938cb4fe282ce189b357bcc97e603d1e1f7ec78bf04150d401c23cdc792f"


@lru_cache(maxsize=1)
def cubism_core():
    cache = Path.home() / ".cache" / "sora-blog" / DIGEST
    if cache.is_file():
        data = cache.read_bytes()
        if sha256(data).hexdigest() == DIGEST:
            return data
    data = subprocess.check_output(["curl", "--fail", "--silent", "--show-error", "--location",
                                    "--retry", "2", "--max-time", "60", URL])
    if sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected Cubism Core checksum")
    cache.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=cache.parent, delete=False) as tmp:
        tmp.write(data)
    Path(tmp.name).replace(cache)
    return data
