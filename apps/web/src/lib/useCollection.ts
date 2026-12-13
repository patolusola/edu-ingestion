import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "./firebase";

// Live list of a Firestore collection; updates instantly and works offline.
export function useCollection<T>(path: string, order: string) {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, path), orderBy(order)),
        (snap) => {
          setItems(snap.docs.map((d) => d.data() as T));
          setError(null);
        },
        (err) => setError(err.message),
      ),
    [path, order],
  );

  return { items, error };
}