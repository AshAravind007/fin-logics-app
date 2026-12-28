import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDzqB_HoZ2uJv5PxnIrbNLKrVmVIqmCQvo",
  authDomain: "fin-logics.firebaseapp.com",
  projectId: "fin-logics",
  storageBucket: "fin-logics.firebasestorage.app",
  messagingSenderId: "1072726239171",
  appId: "1:1072726239171:web:678a453fed172d3bff7f76"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);