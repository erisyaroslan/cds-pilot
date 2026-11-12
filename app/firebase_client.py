import os

import firebase_admin
from firebase_admin import credentials, firestore

KEY_PATH = os.environ.get("FIREBASE_KEY_PATH", "secrets/firebase-key.json")


def init_app():  #connect database
    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(KEY_PATH))


def get_db():
    init_app()
    return firestore.client()