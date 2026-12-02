"use client";

import { useActionState, useState } from "react";
import { confirmName } from "./actions";

export default function NameForm({ defaultName, next }: { defaultName: string; next: string }) {
  const [state, action, pending] = useActionState(confirmName, { error: "" });
  const [name, setName] = useState(defaultName);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <input
        name="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        minLength={2}
        maxLength={20}
        autoComplete="name"
        aria-label="이름"
        placeholder="실명을 입력하세요"
        className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-4 text-center text-2xl font-bold outline-none focus:border-gold"
      />
      {state.error && (
        <p role="alert" className="text-center text-sm text-red-300">
          {state.error}
        </p>
      )}
      <button
        disabled={pending || name.trim().length < 2}
        className="w-full rounded-2xl bg-brand py-4 text-lg font-bold transition active:scale-[0.98] disabled:opacity-50"
      >
        {pending ? "저장 중…" : "이 이름으로 확정"}
      </button>
    </form>
  );
}
