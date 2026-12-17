#!/usr/bin/env python3
"""Validate a ReqView 2.22 project against the official JSON schemas.

Accepts a single-file project (.reqw) or a project folder (project.json, documents/,
config/, attachments/).

    py tools/validate_reqview.py path/to/project.reqw
    py tools/validate_reqview.py path/to/project-folder

Schemas are read from --schemas (default: tools/schemas/2.22). Pass --fetch to download
any that are missing from https://www.reqview.com/schemas/2.22/. The schema files are
not committed to this repository.

Exit status is 0 when the project passes, 1 otherwise.
"""
import argparse
import json
import os
import sys
import urllib.request

from jsonschema import Draft7Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT7

SCHEMA_NAMES = ("common", "config", "document", "project")
SCHEMA_BASE = "https://reqview.com/schemas/2.22/"
DOWNLOAD_BASE = "https://www.reqview.com/schemas/2.22/"
DEFAULT_SCHEMAS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "schemas", "2.22")


def load_schemas(directory, fetch):
    schemas = {}
    for name in SCHEMA_NAMES:
        path = os.path.join(directory, name + ".json")
        if not os.path.exists(path):
            if not fetch:
                sys.exit("Missing schema %s. Run again with --fetch to download it." % path)
            os.makedirs(directory, exist_ok=True)
            with urllib.request.urlopen(DOWNLOAD_BASE + name + ".json", timeout=30) as response:
                data = response.read()
            with open(path, "wb") as handle:
                handle.write(data)
        with open(path, encoding="utf-8") as handle:
            schemas[name] = json.load(handle)
    resources = [
        (SCHEMA_BASE + name + ".json", Resource.from_contents(schema, default_specification=DRAFT7))
        for name, schema in schemas.items()
    ]
    return schemas, Registry().with_resources(resources)


def errors_for(schema, registry, instance):
    validator = Draft7Validator(schema, registry=registry)
    return sorted(validator.iter_errors(instance), key=lambda error: list(error.path))


def walk(objects):
    for obj in objects or []:
        yield obj
        for child in walk(obj.get("children") if isinstance(obj, dict) else None):
            yield child


def read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def load_project(path):
    if os.path.isdir(path):
        config = read_json(os.path.join(path, "project.json"))
        documents = []
        for name in config.get("documents", []):
            documents.append(read_json(os.path.join(path, "documents", name)))
        dashboard_path = os.path.join(path, "config", "dashboard.json")
        dashboard = read_json(dashboard_path) if os.path.exists(dashboard_path) else None
        attachments_dir = os.path.join(path, "attachments")
        attachment_ids = os.listdir(attachments_dir) if os.path.isdir(attachments_dir) else []
        return {"folder": True, "config": config, "documents": documents,
                "dashboard": dashboard, "attachment_ids": attachment_ids}
    project = read_json(path)
    return {"folder": False, "config": project, "documents": project.get("documents", []),
            "dashboard": project.get("dashboard"), "attachment_ids": list((project.get("attachments") or {}).keys())}


def app_checks(documents, attachment_ids):
    problems = []
    doc_ids = set()
    for doc in documents:
        doc_id = doc.get("id")
        if doc_id in doc_ids:
            problems.append("duplicate document ID " + str(doc_id))
        doc_ids.add(doc_id)

    objects = {}
    links = []
    used_attachments = set()
    for doc in documents:
        for obj in walk(doc.get("data")):
            if not isinstance(obj, dict):
                continue
            full = "%s-%s" % (doc.get("id"), obj.get("id"))
            if full in objects:
                problems.append("duplicate object ID " + full)
            objects[full] = obj
            for attachment in obj.get("attachments") or []:
                used_attachments.add(attachment)
            for link_type, items in (obj.get("links") or {}).items():
                for link in items or []:
                    if isinstance(link, str):
                        target = link
                    elif isinstance(link, dict):
                        target = link.get("target")
                    else:
                        target = None
                    links.append((full, link_type, target))

    dangling = [entry for entry in links if entry[2] not in objects]
    for source, link_type, target in dangling[:20]:
        problems.append("dangling %s link %s -> %s" % (link_type, source, target))
    if len(dangling) > 20:
        problems.append("%d more dangling links" % (len(dangling) - 20))
    for name in sorted(used_attachments - set(attachment_ids)):
        problems.append("attachment " + name + " is referenced but not stored")
    return problems, len(objects), len(links)


def main():
    parser = argparse.ArgumentParser(description="Validate a ReqView 2.22 project file or folder.")
    parser.add_argument("project", help="path to a .reqw file or a project folder")
    parser.add_argument("--schemas", default=DEFAULT_SCHEMAS, help="directory holding the 2.22 schemas")
    parser.add_argument("--fetch", action="store_true", help="download missing schemas from reqview.com")
    args = parser.parse_args()

    schemas, registry = load_schemas(args.schemas, args.fetch)
    project = load_project(args.project)
    failures = 0

    config_name = "config" if project["folder"] else "project"
    config_errors = errors_for(schemas[config_name], registry, project["config"])
    print("%s: %s" % ("project.json" if project["folder"] else "project", "OK" if not config_errors else "%d errors" % len(config_errors)))
    for error in config_errors[:20]:
        print("  - %s: %s" % ("/".join(str(p) for p in error.path), error.message[:200]))
    failures += len(config_errors)

    for doc in project["documents"]:
        errors = errors_for(schemas["document"], registry, doc)
        count = sum(1 for _ in walk(doc.get("data")))
        print("document %s: %s (%d objects)" % (doc.get("id"), "OK" if not errors else "%d errors" % len(errors), count))
        for error in errors[:10]:
            print("  - %s: %s" % ("/".join(str(p) for p in error.path), error.message[:200]))
        failures += len(errors)

    if project["dashboard"] is not None:
        dashboard_schema = {"$ref": SCHEMA_BASE + "config.json#/definitions/dashboard"}
        errors = errors_for(dashboard_schema, registry, project["dashboard"])
        print("dashboard: %s" % ("OK" if not errors else "%d errors" % len(errors)))
        failures += len(errors)

    problems, object_count, link_count = app_checks(project["documents"], project["attachment_ids"])
    print("objects: %d, links: %d, attachments: %d" % (object_count, link_count, len(project["attachment_ids"])))
    for problem in problems[:25]:
        print("  - " + problem)
    failures += len(problems)

    print("RESULT: %s" % ("PASS" if failures == 0 else "FAIL (%d problems)" % failures))
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
