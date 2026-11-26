import { useEffect, useState } from "react";

export function App() {
  const [status, setStatus] = useState("проверка…");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: { status: string }) => setStatus(d.status === "ok" ? "работает" : "недоступен"))
      .catch(() => setStatus("недоступен"));
  }, []);

  return (
    <main>
      <h1>BuildCheck</h1>
      <p>Сервер: {status}</p>
    </main>
  );
}
