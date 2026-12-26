// The request of the form. An answer that never arrived is "unknown": it may or may not be booked.
import { unstable_rethrow } from "next/navigation";

export async function sendBooking<Answer>(
  action: (formData: FormData) => Promise<Answer>,
  formData: FormData,
): Promise<Answer | { status: "unknown" }> {
  try {
    return await action(formData);
  } catch (failure) {
    // The login page or the 403, when the session of the staff ended: an answer, not a lost one
    unstable_rethrow(failure);
    return { status: "unknown" };
  }
}
