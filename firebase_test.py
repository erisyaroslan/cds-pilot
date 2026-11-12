from app.firebase_client import get_db

db = get_db()
ref = db.collection("_connection_test").document("hello")
ref.set({"message": "it works"})
print("wrote:", ref.get().to_dict())
ref.delete()
print("deleted:", not ref.get().exists)