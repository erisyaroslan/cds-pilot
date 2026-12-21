import os
import threading

import firebase_admin
from firebase_admin import credentials, firestore

KEY_PATH = os.environ.get("FIREBASE_KEY_PATH", "secrets/firebase-key.json")
_init_lock = threading.Lock()   #background jobs and requests may connect at the same time


def init_app():  #connect database
    with _init_lock:
        if not firebase_admin._apps:
            firebase_admin.initialize_app(credentials.Certificate(KEY_PATH))


def get_db():
    init_app()
    return firestore.client()
