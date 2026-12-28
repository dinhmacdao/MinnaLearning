interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[#3a4763] bg-[#262f42] px-4 py-2.5 text-sm text-ink shadow-lg"
    >
      {message}
    </div>
  );
}
