// R76: the dots are for the eyes. A screen reader gets words instead of "bullet, bullet, bullet"
export function Masked({ shown, spoken }: { shown: string; spoken: string }) {
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{spoken}</span>
    </>
  );
}
