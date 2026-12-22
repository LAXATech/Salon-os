export function buildUpiPaymentUri(
  upiId: string,
  payeeName: string,
  amount: number,
  note = "Salon payment",
): string | null {
  const cleanUpiId = upiId.trim();
  if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(cleanUpiId)) return null;
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const params = new URLSearchParams({
    pa: cleanUpiId,
    pn: payeeName.trim().slice(0, 80),
    am: amount.toFixed(2),
    cu: "INR",
    tn: note.trim().slice(0, 80),
  });
  return `upi://pay?${params.toString()}`;
}
