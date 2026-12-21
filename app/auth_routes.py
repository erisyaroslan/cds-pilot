import hashlib
import hmac
import os

import requests
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from firebase_admin import auth as fb_auth
from firebase_admin import firestore
from pydantic import BaseModel

from app.firebase_client import get_db

router = APIRouter(tags=["auth"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")

SIGN_IN_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword"


def hash_code(department_id: str, code: str) -> str:
    return hashlib.sha256(f"{department_id}:{code.strip()}".encode()).hexdigest()


#departments new user can joins
@router.get("/departments")
def departments():
    docs = get_db().collection("departments").stream()
    items = [{"id": d.id, "name": d.to_dict().get("name", d.id)} for d in docs]
    return sorted(items, key=lambda d: d["name"])


#register
class RegisterRequest(BaseModel):
    email: str
    password: str
    name: str
    department: str          #department id, from GET/departments
    department_code: str


@router.post("/auth/register")
def register(req: RegisterRequest):
    db = get_db()
    dept = db.collection("departments").document(req.department).get()
    expected = dept.to_dict().get("code_hash", "") if dept.exists else ""
    if not expected or not hmac.compare_digest(
        expected, hash_code(req.department, req.department_code)
    ):
        raise HTTPException(403, "Invalid department or department code.")
    if len(req.password) < 8:
        raise HTTPException(400, "Password must be at least 8 characters.")
    if not req.name.strip():
        raise HTTPException(400, "Please enter your name.")

    try:
        user = fb_auth.create_user(
            email=req.email.strip(),
            password=req.password,
            display_name=req.name.strip(),
        )
    except fb_auth.EmailAlreadyExistsError:
        raise HTTPException(409, "An account with this email already exists.")
    except ValueError as e:
        raise HTTPException(400, str(e))

    db.collection("users").document(user.uid).set({
        "email": req.email.strip(),
        "name": req.name.strip(),
        "department_id": req.department,
        "created_at": firestore.SERVER_TIMESTAMP,
    })
    return {"uid": user.uid, "email": req.email.strip(), "department": req.department}


#login
@router.post("/auth/login")
def login(form: OAuth2PasswordRequestForm = Depends()): #return token every time requests
    api_key = os.environ.get("FIREBASE_WEB_API_KEY")
    if not api_key:
        raise HTTPException(500, "FIREBASE_WEB_API_KEY is not set in the .env file.")
    try:
        r = requests.post(
            f"{SIGN_IN_URL}?key={api_key}",
            json={"email": form.username, "password": form.password, "returnSecureToken": True},
            timeout=15,
        )
    except requests.RequestException:
        raise HTTPException(503, "Could not reach the login service. Check your internet.")

    if r.status_code != 200:
        try:
            message = r.json().get("error", {}).get("message", "")
        except ValueError:
            message = ""
        if message.startswith(("INVALID_LOGIN_CREDENTIALS", "EMAIL_NOT_FOUND", "INVALID_PASSWORD")):
            raise HTTPException(401, "Incorrect email or password.")
        if message.startswith("USER_DISABLED"):
            raise HTTPException(403, "This account is disabled.")
        raise HTTPException(502, f"Login service error: {message or r.status_code}")

    data = r.json()
    return {
        "access_token": data["idToken"],
        "token_type": "bearer",
        "expires_in": int(data.get("expiresIn", 3600)),
    }


def get_current_user(token: str = Depends(oauth2_scheme)) -> dict:
    return user_from_token(token)


def user_from_token(token: str) -> dict:
    """The signed-in user for an ID token. Also used by WebSocket routes, which
    cannot send an Authorization header from the browser."""
    get_db()   # makes sure Firebase is connected
    try:
        decoded = fb_auth.verify_id_token(token, clock_skew_seconds=10)
    except Exception:
        raise HTTPException(
            401, "Invalid or expired token. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    snap = get_db().collection("users").document(decoded["uid"]).get()
    if not snap.exists:
        raise HTTPException(403, "This account has no profile. Register through the system.")
    profile = snap.to_dict()
    return {
        "uid": decoded["uid"],
        "email": decoded.get("email"),
        "name": profile.get("name"),
        "department_id": profile["department_id"],
    }


@router.get("/auth/me")
def me(user: dict = Depends(get_current_user)):
    return user