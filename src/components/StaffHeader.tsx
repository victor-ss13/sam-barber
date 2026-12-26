import Link from "next/link";
import { DemoEntry } from "@/components/DemoEntry";
import { SignOutButton } from "@/components/SignOutButton";
import { site } from "@/config/site";
import { locales, rootLocale } from "@/i18n/locales";
import styles from "./StaffHeader.module.scss";

const { staff: text, demoEntry: demoText } = locales[rootLocale].dict;

const menu = [
  { key: "agenda", href: "/equipe" },
  { key: "services", href: "/equipe/servicos" },
  { key: "barbers", href: "/equipe/barbeiros" },
  { key: "notices", href: "/equipe/avisos" },
] as const;

type Props = {
  role: "admin" | "barber";
  current?: (typeof menu)[number]["key"];
  // With a provisional password, every link would only lead back to the change of it (R54)
  onlySignOut?: boolean;
  // The visitor of the demo: another header (R31, R106)
  demo?: boolean;
};

// Each page renders it with the role that its own check answered. In a layout.tsx, which Next
// does not run again on navigation, it could show the role of before. It protects nothing
export function StaffHeader({ role, current, onlySignOut = false, demo = false }: Props) {
  const other = role === "admin" ? "barber" : "admin";
  return (
    <header className={`container ${styles.header}`}>
      <div className={styles.top}>
        <span className={styles.brand}>{site.name}</span>
        <span className={styles.role}>{text.viewingAs[role]}</span>
        <div className={styles.account}>
          {demo ? (
            <DemoEntry
              buttons={[{ role: other, label: demoText[other] }]}
              failed={demoText.failed}
              buttonClassName="link-tap"
            />
          ) : onlySignOut ? null : (
            <Link href="/equipe/senha" className="link-tap">
              {text.changePassword}
            </Link>
          )}
          <SignOutButton
            label={text.signOut}
            failed={text.signOutFailed}
            className="link-tap"
            to={demo ? "/" : undefined}
          />
        </div>
      </div>
      {demo ? <p className={styles.demoNote}>{text.demoNote}</p> : null}
      {role === "admin" && !onlySignOut ? (
        <nav aria-label={text.menuLabel} className={styles.tabs}>
          {menu.map(({ key, href }) => (
            <Link key={key} href={href} aria-current={key === current ? "true" : undefined}>
              {text.menu[key]}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
