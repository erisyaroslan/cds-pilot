#copies every folder in folders.json into that department's folder set.
#files documents under their folder, but only documents that belong to that department.
#safe to run it once per department to give each one the starter folders
#check department ids with:  python check_department.py

import json
import os
import sys

from app.categorize import _folder_id, _folders_col
from app.documents_db import get as get_document, update as update_document
from app.firebase_client import get_db
from firebase_admin import firestore


def _load(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


if len(sys.argv) != 2:
    raise SystemExit("Usage: python migrate_folders.py <department-id>")
dept = sys.argv[1].strip()

if not get_db().collection("departments").document(dept).get().exists:
    raise SystemExit(f"No department with id '{dept}'. Run check_department.py to see the ids.")

folders = _load("folders.json", [])
assignments = _load("assignments.json", {})

names = set()
for f in folders:
    name = f["name"].strip()
    _folders_col(dept).document(_folder_id(name)).set({
        "name": name,
        "description": f.get("description", "").strip(),
        "keywords": [k.strip() for k in f.get("keywords", []) if k.strip()],
        "created_at": firestore.SERVER_TIMESTAMP,
    })
    names.add(name)
print(f"Folders copied to '{dept}': {len(names)}")

filed = skipped = 0
for doc_id, folder_name in assignments.items():
    doc = get_document(doc_id)
    if doc is None or doc.get("department_id") != dept:
        skipped += 1
        continue
    canonical = next((n for n in names if _folder_id(n) == _folder_id(folder_name)), None)
    if canonical is None:
        skipped += 1
        continue
    update_document(doc_id, {"folder": canonical})
    filed += 1
print(f"Documents filed: {filed}, skipped (other department, missing, or folder not found): {skipped}")
print("Check the app, then you can delete folders.json and assignments.json.")