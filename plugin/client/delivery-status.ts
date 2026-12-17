import { useRef, useState } from "react";

// The ref closes the gap before React paints the disabled button. Only a successful
// delivery consumes the key, so failures retain both the input and the retry action.
export function useDeliveryStatus(ko: boolean, kind: "single" | "batch") {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const locked = useRef(false), completed = useRef("");

  async function deliver(key: string, send: () => Promise<boolean>) {
    if (locked.current || completed.current === key) return false;
    locked.current = true;
    setSending(true);
    setError("");
    try {
      const ok = await send();
      if (ok) {
        completed.current = key;
        setSent(key);
      } else {
        const retained = kind === "batch" ? "Your selections are kept." : "Your selection is kept.";
        setError(ko
          ? "전달이 완료되지 않았습니다. 선택은 유지됩니다. 전달 여부가 불확실하면 대화를 확인한 뒤 다시 시도하세요."
          : "Delivery did not complete. " + retained + " Check the conversation before retrying if delivery is uncertain.");
      }
      return ok;
    } catch {
      setError(ko
        ? "전달 여부를 확인할 수 없습니다. 다시 시도하기 전에 대화를 확인하세요."
        : "Delivery could not be confirmed. Check the conversation before retrying.");
      return false;
    } finally {
      locked.current = false;
      setSending(false);
    }
  }

  return { sending, sent, error, clearError: () => setError(""), deliver };
}
