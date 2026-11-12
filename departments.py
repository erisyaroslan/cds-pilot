from app.auth_routes import hash_code
from app.firebase_client import get_db

# id to display name. add or change departments 
DEPARTMENTS = {
    "finance": "Finance",
    "hr": "Human Resources",
    "operations": "Operations",
}

db = get_db()
for dept_id, name in DEPARTMENTS.items():
    code = input(f"Join code for {name} (at least 8 characters, blank to skip): ").strip()
    if not code:
        print("  skipped")
        continue
    db.collection("departments").document(dept_id).set(
        {"name": name, "code_hash": hash_code(dept_id, code)}
    )
    print("  saved", name)