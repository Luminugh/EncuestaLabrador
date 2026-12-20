"use client";
import { useState } from "react";

export default function Password() {
  const [visible, show] = useState(false);
  return (
    <div className="password">
      <input
        id="current-password"
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        enterKeyHint="done"
        required
      />
      <button
        type="button"
        aria-pressed={visible}
        onClick={() => show(!visible)}
      >
        {visible ? "Ocultar" : "Mostrar"}
      </button>
    </div>
  );
}
