import os

import firebase_admin
from firebase_admin import credentials, firestore

KEY_PATH = os.environ.get("FIREBASE_KEY_PATH", "secrets/firebase-key.json")


def get_db():
    """Connect to Firestore (the first call sets up the connection)."""
    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(KEY_PATH))
    return firestore.client()