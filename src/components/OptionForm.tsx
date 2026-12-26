import type { ReactNode } from "react";
import { CheckIcon } from "@/components/CheckIcon";
import { ChoiceForm } from "@/components/ChoiceForm";
import styles from "./Booking.module.scss";

type OptionFormProps = {
  path: string;
  name: string;
  options: { value: string; content: ReactNode }[];
  chosen?: string; // before "Voltar"
  previous?: Record<string, string>;
  problem?: string;
  labels: { legend: string; missing: string; submit: string };
};

export function OptionForm({
  path,
  name,
  options,
  chosen,
  previous = {},
  problem,
  labels,
}: OptionFormProps) {
  return (
    <ChoiceForm path={path} previous={previous} problem={problem} labels={labels}>
      <fieldset className={styles.options}>
        <legend className="sr-only">{labels.legend}</legend>
        {options.map(({ value, content }) => (
          <label key={value} className={styles.option}>
            <input
              type="radio"
              name={name}
              value={value}
              required
              defaultChecked={value === chosen}
            />
            <span className={styles.marker}>
              <CheckIcon />
            </span>
            {content}
          </label>
        ))}
      </fieldset>
    </ChoiceForm>
  );
}
