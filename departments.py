import re

from app.auth_routes import hash_code
from app.firebase_client import get_db


def make_id(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


name = input("Department name: ").strip()
dept_id = make_id(name)
if not dept_id:
    raise SystemExit("The department needs a name.")

code = input("Join code (at least 8 characters): ").strip()
if len(code) < 8:
    raise SystemExit("The join code must be at least 8 characters.")

ref = get_db().collection("departments").document(dept_id)
if ref.get().exists and input(f"'{name}' already exists. Replace its join code? (y/n): ").lower() != "y":
    raise SystemExit("Nothing changed.")

ref.set({"name": name, "code_hash": hash_code(dept_id, code)})
print(f"Saved department '{name}' (id: {dept_id}). Share the join code only with its members.")