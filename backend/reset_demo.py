"""重置演示数据。

用法：
    python reset_demo.py           # 清空演示数据并按最新规则重新播种
    python reset_demo.py --keep    # 只播种（已有数据时不清理）

不影响：药品字典、关联规则、系统用户。
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.core.logger import setup_logging  # noqa: E402
from app.services.db import init_db  # noqa: E402
from app.services.drugs import seed_builtin_drugs  # noqa: E402
from app.services.seed import seed_demo_data  # noqa: E402
from app.services.trace import seed_default_rules  # noqa: E402


def main() -> int:
    setup_logging()
    init_db()
    seed_builtin_drugs()
    seed_default_rules()
    counts = seed_demo_data(force=True)
    print(
        "演示数据已重置："
        f"检测记录 {counts['records']} 条 / 主体 {counts['subjects']} 家 / "
        f"关联 {counts['links']} 条 / 预警 {counts['alerts']} 条"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
