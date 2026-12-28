#!/usr/bin/env python3
"""Local TEST_ONLY protocol authoring CLI. No network, SQL, PIAC, or publication.

Usage from repository root. Workspace is a new directory under
tests/kdb/demo-artifacts. Outputs stay LOCAL_DRAFT / NOT_ADMITTED.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from offline_protocol_authoring import (  # noqa: E402
    AuthoringError,
    _load_json,
    _safe_repo_file,
    add_feedback,
    capture_source,
    create_draft,
    deny_receipt,
    edit_draft,
    load_revision,
    write_report,
)

EXIT_OK = 0
EXIT_INTERNAL = 1
EXIT_INPUT = 2


def _load_draft(path: str) -> dict:
    location = _safe_repo_file(path)
    return _load_json(location.read_text(encoding="utf-8"))


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Local offline protocol authoring. Never admits review or publication.")
    sub = parser.add_subparsers(dest="command", required=True)
    capture = sub.add_parser("capture")
    capture.add_argument("--workspace", required=True)
    capture.add_argument("--source", required=True)
    capture.add_argument("--source-id", required=True)
    capture.add_argument("--attribution", required=True)
    capture.add_argument("--init", action="store_true", help="Create a new workspace under demo-artifacts.")
    create = sub.add_parser("create")
    create.add_argument("--workspace", required=True)
    create.add_argument("--source-id", required=True)
    create.add_argument("--draft-json", required=True)
    edit = sub.add_parser("edit")
    edit.add_argument("--workspace", required=True)
    edit.add_argument("--draft-id", required=True)
    edit.add_argument("--expected-parent", required=True, type=int)
    edit.add_argument("--draft-json", required=True)
    feedback = sub.add_parser("feedback")
    feedback.add_argument("--workspace", required=True)
    feedback.add_argument("--draft-id", required=True)
    feedback.add_argument("--revision", required=True, type=int)
    feedback.add_argument("--request", required=True)
    render = sub.add_parser("render")
    render.add_argument("--workspace", required=True)
    render.add_argument("--draft-id", required=True)
    render.add_argument("--revision", type=int, default=None)
    render.add_argument("--output", required=True)
    show = sub.add_parser("show")
    show.add_argument("--workspace", required=True)
    show.add_argument("--draft-id", required=True)
    show.add_argument("--revision", type=int, default=None)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        if args.command == "capture":
            result = capture_source(
                args.workspace, args.source, args.source_id, args.attribution,
                create_workspace=args.init,
            )
        elif args.command == "create":
            result = create_draft(args.workspace, args.source_id, _load_draft(args.draft_json))
        elif args.command == "edit":
            result = edit_draft(args.workspace, args.draft_id, args.expected_parent, _load_draft(args.draft_json))
        elif args.command == "feedback":
            result = add_feedback(args.workspace, args.draft_id, args.revision, args.request)
        elif args.command == "render":
            result = write_report(args.workspace, args.draft_id, args.revision, args.output)
        else:
            result = load_revision(args.workspace, args.draft_id, args.revision)
            result.pop("content", None)
        json.dump(result, sys.stdout, indent=2, sort_keys=True)
        sys.stdout.write("\n")
        return EXIT_OK
    except AuthoringError as exc:
        json.dump(deny_receipt(exc.code), sys.stdout, indent=2, sort_keys=True)
        sys.stdout.write("\n")
        return EXIT_INPUT
    except Exception:
        json.dump(deny_receipt("INTERNAL_FAIL_CLOSED"), sys.stdout, indent=2, sort_keys=True)
        sys.stdout.write("\n")
        return EXIT_INTERNAL


if __name__ == "__main__":
    raise SystemExit(main())
