from app.auth_routes import hash_code
from app.firebase_client import get_db

db = get_db()
docs = list(db.collection("departments").stream())
if not docs:
    raise SystemExit("There are no departments yet. Run: python departments.py")

print("Departments in Firestore (use the ID when registering):")
for d in docs:
    print(f"  id: {d.id:20} name: {d.to_dict().get('name')}")

dept_id = input("\nDepartment id to check: ").strip()
code = input("Join code to check: ")
snap = db.collection("departments").document(dept_id).get()
if not snap.exists:
    raise SystemExit(f"No department with id '{dept_id}'. Copy the id exactly from the list above.")

if snap.to_dict().get("code_hash") == hash_code(dept_id, code):
    print("MATCH: this id and code work.")
else:
    print("NO MATCH: the code is different from the one saved for this department.")