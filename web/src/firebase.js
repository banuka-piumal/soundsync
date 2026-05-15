import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
} from "firebase/firestore";

// Paste your Firebase config here
const firebaseConfig = {
  apiKey: "AIzaSyADSj3R0rKHWGxSgw0LDjLZO2TjYkfeids",
  authDomain: "soundsync-cd496.firebaseapp.com",
  projectId: "soundsync-cd496",
  storageBucket: "soundsync-cd496.firebasestorage.app",
  messagingSenderId: "706889936",
  appId: "1:706889936:web:835e5743ba27fabd80b6d5",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

// ── Google Sign-In ───────────────────────────────────────────
const googleProvider = new GoogleAuthProvider();

// Works for both login and register
// If user is new → creates Firestore document automatically
// If user exists → just logs them in
export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;

  // Check if this is their first time signing in with Google
  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    // First sign-in — create their profile in Firestore
    await setDoc(userRef, {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      createdAt: serverTimestamp(),
    });
  }

  return user;
}
