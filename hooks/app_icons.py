"""发布统一站标。旧版图标仍可通过原地址访问。"""

from pathlib import Path
import subprocess

from mkdocs.exceptions import PluginError
from mkdocs.structure.files import File


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".cache" / "app-icons"


def on_files(files, config, **kwargs):
    logo = files.get_file_from_path(config.theme["logo"])
    if not logo or not logo.abs_src_path:
        raise PluginError("找不到 theme.logo 指向的站标原图")
    try:
        subprocess.run(["node", "scripts/images/app-icons.mjs", logo.abs_src_path, str(OUTPUT)],
                       cwd=ROOT, check=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        raise PluginError("站标生成失败，请确认 npm ci 已完成并检查原图。") from exc
    names = [f"app-ujn-{size}.png" for size in (64, 128, 180, 192, 512, "maskable")]
    for filename in [*names, "app-ujn-128.webp"]:
        files.append(File.generated(config, "assets/images/" + filename, abs_src_path=str(OUTPUT / filename)))
    return files
