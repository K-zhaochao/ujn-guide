"""检查 pip-audit JSON 报告的完整性与每个依赖的漏洞列表。

退出码 0 表示通过，1 表示有漏洞，2 表示报告无效或审计未完成。
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys


def find_vulnerabilities(report: object) -> list[str]:
    """从报告里挑出所有非空 vulns，返回人类可读的行。"""
    if not isinstance(report, dict):
        raise ValueError("报告顶层不是对象")
    dependencies = report.get("dependencies")
    if not isinstance(dependencies, list) or not dependencies:
        raise ValueError("报告缺少依赖列表或依赖列表为空")

    findings: list[str] = []
    for index, item in enumerate(dependencies, start=1):
        if not isinstance(item, dict) or not isinstance(item.get("name"), str) or not item["name"].strip():
            raise ValueError(f"第 {index} 项依赖缺少包名")
        name = item["name"]
        if "skip_reason" in item:
            raise ValueError(f"{name} 未完成审计：{item['skip_reason']}")
        version = item.get("version")
        vulns = item.get("vulns")
        if not isinstance(version, str) or not version.strip() or not isinstance(vulns, list):
            raise ValueError(f"{name} 的版本或 vulns 列表无效")
        for vuln in vulns:
            if isinstance(vuln, dict):
                identifier = vuln.get("id") or vuln.get("alias") or "?"
                fixes = ", ".join(vuln.get("fix_versions") or []) or "暂无"
                findings.append(f"{name} {version} — {identifier}（修复版本：{fixes}）")
            else:
                findings.append(f"{name} {version} — {vuln}")
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description="检查 pip-audit JSON 报告")
    parser.add_argument("report", type=pathlib.Path)
    parser.add_argument("--quiet", action="store_true", help="通过时不打印摘要")
    args = parser.parse_args()

    try:
        report = json.loads(args.report.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as error:
        print(f"[audit] 读不懂审计报告 {args.report}：{error}", file=sys.stderr)
        return 2

    try:
        findings = find_vulnerabilities(report)
    except ValueError as error:
        print(f"[audit] 无法完成审计：{error}", file=sys.stderr)
        return 2

    if findings:
        print(f"[audit] 发现 {len(findings)} 条 Python 依赖漏洞：", file=sys.stderr)
        for line in findings:
            print("  - " + line, file=sys.stderr)
        return 1

    if not args.quiet:
        count = len(report.get("dependencies") or [])
        print(f"[audit] Python 依赖审计通过：{count} 个包，无已知漏洞")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
