"use client";

import { useSubmitLock } from "@/hooks/useSubmitLock";

// The recovery token is single-use: a double click used to post it twice and
// the browser showed the second answer ("invalid token") even though the first
// request had already restored the books (UX-04). Only the first submit goes
// through; a back/forward-cache restore gives the button back.
export default function RecoverConfirmForm({
  token,
  label,
}: {
  token: string;
  label: string;
}) {
  const { submitting, acquire } = useSubmitLock();

  return (
    <form
      method="post"
      action="/api/books/recover/redeem"
      onSubmit={(event) => {
        if (!acquire()) {
          event.preventDefault();
          return;
        }
      }}
    >
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        aria-disabled={submitting}
        className="w-full rounded-xl bg-sumi text-washi px-4 py-3 font-semibold aria-disabled:opacity-60"
      >
        {label}
      </button>
    </form>
  );
}
