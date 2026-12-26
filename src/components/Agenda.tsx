// The agenda of one day. One markup for every screen: a section per barber with an ordered list.
// On a computer the CSS places the same items on the time scale. All of it runs on the server
import Link from "next/link";
import type { CSSProperties } from "react";
import {
  agendaHref,
  agendaScale,
  detailsHref,
  isAllDay,
  nowOn,
  placeOf,
  placeOfTimeOff,
} from "@/app/(default)/equipe/agenda-view";
import { AppointmentStatus } from "@/components/AppointmentStatus";
import { locales, rootLocale } from "@/i18n/locales";
import type { AgendaBarber, AgendaItem } from "@/server/booking/agenda";
import { wallClock } from "@/server/booking/calendar";
import styles from "./Agenda.module.scss";
import headerStyles from "./StaffHeader.module.scss";

const { appointment, agenda: text } = locales[rootLocale].dict;

// The agenda gets its own scroll when the columns do not fit: never up to 3, always from 5 on, and
// with 4 it depends on the space
const scrollOf = (columns: number) =>
  columns > 4 ? styles.scroller : columns === 4 ? styles.scrollerIfNarrow : undefined;

const vars = (values: Record<`--${string}`, number>) => values as CSSProperties;
const offText = (off: AgendaBarber["timeOff"][number]) =>
  isAllDay(off) ? text.timeOffAllDay : text.timeOffPart(off.start, off.end);

// "Agora, 16:08" would cut "16:00" in half: the hour is written right below its own line
const coveredByNow = (hour: number, now: number) => now > hour - 5 && now < hour + 12;
const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

type Props = {
  role: "admin" | "barber";
  barbers: AgendaBarber[];
  chosen?: string; // only on phones: the barber whose list the admin sees
  date: string;
  now: Date;
};

export function Agenda({ role, barbers, chosen, date, now }: Props) {
  if (!barbers.length) return <p>{text.noBarbers}</p>;

  const isAdmin = role === "admin";
  const scale = agendaScale(barbers);
  const today = nowOn(date, now);
  const onScale =
    scale && today && today.minute >= scale.firstHour * 60 && today.minute <= scale.lastHour * 60
      ? today
      : null;
  const hours = scale
    ? Array.from({ length: scale.lastHour - scale.firstHour + 1 }, (_, n) => scale.firstHour + n)
    : [];
  const canceled = barbers
    .flatMap((barber) => barber.canceled.map((item) => ({ item, barberName: barber.name })))
    .sort((a, b) => a.item.startsAt.getTime() - b.item.startsAt.getTime());

  return (
    <div className={styles.frame}>
      {isAdmin ? (
        <nav aria-label={text.barbersLabel} className={`${headerStyles.tabs} ${styles.choice}`}>
          {barbers.map(({ id, name }) => (
            <Link
              key={id}
              href={agendaHref(date, id)}
              prefetch={false}
              scroll={false}
              aria-current={id === chosen ? "true" : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className={scrollOf(barbers.length)}>
        <div
          className={`${styles.board} ${isAdmin ? styles.named : ""}`}
          style={vars({
            "--columns": barbers.length,
            "--first": (scale?.firstHour ?? 0) * 60,
            "--hours": hours.length ? hours.length - 1 : 0,
          })}
        >
          {/* Drawings of the scale. The lists below already say every time in words */}
          {scale ? (
            <div aria-hidden="true" className={styles.lines}>
              {hours.map((hour) => (
                <span key={hour} style={vars({ "--from": hour * 60 })} />
              ))}
              {onScale ? (
                <span
                  data-now
                  className={styles.nowLine}
                  style={vars({ "--from": onScale.minute })}
                />
              ) : null}
            </div>
          ) : null}
          <div aria-hidden="true" className={styles.scale}>
            {hours
              .filter((hour) => !onScale || !coveredByNow(hour * 60, onScale.minute))
              .map((hour) => (
                <span key={hour} style={vars({ "--from": hour * 60 })}>
                  {clock(hour)}
                </span>
              ))}
            {onScale ? (
              <span className={styles.nowLabel} style={vars({ "--from": onScale.minute })}>
                {text.now(onScale.time)}
              </span>
            ) : null}
          </div>

          {barbers.map((barber) => (
            <section
              key={barber.id}
              className={isAdmin && barber.id !== chosen ? styles.notChosen : undefined}
              aria-labelledby={isAdmin ? `barber-${barber.id}` : undefined}
            >
              {isAdmin ? <h3 id={`barber-${barber.id}`}>{barber.name}</h3> : null}
              {barber.appointments.length || barber.timeOff.some((off) => !isAllDay(off)) ? (
                <DayList
                  barber={barber}
                  scale={scale}
                  chosen={chosen}
                  now={now}
                  today={today?.time}
                />
              ) : (
                // A whole day off takes the place of the message of an empty day
                <p className={styles.empty}>
                  {barber.timeOff.length
                    ? text.timeOffAllDay
                    : barber.periods.length
                      ? text.empty
                      : text.notWorking}
                </p>
              )}
            </section>
          ))}
        </div>
      </div>

      {canceled.length ? (
        <section className={styles.canceled} aria-labelledby="canceled">
          <h2 id="canceled">{text.canceledTitle}</h2>
          <ol>
            {canceled.map(({ item, barberName }) => (
              <li key={item.id}>
                <Block item={item} chosen={chosen} barberName={isAdmin ? barberName : undefined} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

function DayList({
  barber,
  scale,
  chosen,
  now,
  today,
}: {
  barber: AgendaBarber;
  scale: ReturnType<typeof agendaScale>;
  chosen?: string;
  now: Date;
  today?: string;
}) {
  const { appointments, timeOff } = barber;
  // "Now" goes after the last one that already started
  const started = appointments.filter((item) => item.startsAt.getTime() <= now.getTime()).length;
  const nowItem = today ? (
    <li key="now" data-now className={styles.nowItem}>
      {text.now(today)}
    </li>
  ) : null;

  // The time off and the appointments in the order of the clock
  const entries = [
    ...timeOff.map((off) => {
      const { from, size } = placeOfTimeOff(off, scale);
      const content = <p className={styles.timeOff}>{offText(off)}</p>;
      return { key: off.start, from, size, content };
    }),
    ...appointments.map((item) => {
      const { from, size } = placeOf(item);
      const content = <Block item={item} chosen={chosen} oneLine={size < 30} />;
      return { key: item.id, from, size, content };
    }),
  ].sort((a, b) => a.from - b.from);
  const lastStarted = started ? appointments[started - 1].id : null;

  return (
    <ol>
      {started === 0 ? nowItem : null}
      {entries.map(({ key, from, size, content }) => [
        <li key={key} style={vars({ "--from": from, "--size": size })}>
          {content}
        </li>,
        key === lastStarted ? nowItem : null,
      ])}
    </ol>
  );
}

function Block({
  item,
  chosen,
  oneLine = false,
  barberName,
}: {
  item: AgendaItem;
  chosen?: string;
  oneLine?: boolean;
  barberName?: string;
}) {
  const start = wallClock(item.startsAt).time;
  const status = item.awaitingResult ? text.awaiting : appointment.statuses[item.status];
  const { firstWord, lastInitial, masked } = item.customer;
  const name = `${firstWord} ${lastInitial}`; // the mask without its dots
  return (
    <Link
      href={detailsHref(item.id, chosen)}
      prefetch={false}
      className={[
        styles.block,
        oneLine ? styles.oneLine : "",
        item.awaitingResult ? styles.awaiting : "",
      ].join(" ")}
    >
      {/* The accessible name is this content, in this order: what is seen, plus the hidden texts.
          The spaces keep the words apart in it */}
      <span className={styles.time}>
        {start}
        <span className="sr-only"> {text.until(wallClock(item.endsAt).time)}</span>
      </span>{" "}
      <span className={styles.service}>{item.serviceName}</span>{" "}
      {barberName ? <span className={styles.customer}>{barberName}</span> : null}{" "}
      <span className={styles.customer}>
        {name}
        <span aria-hidden="true">{masked.slice(name.length)}</span>
        <span className="sr-only"> {text.hiddenLastName}</span>
      </span>{" "}
      <span className={styles.status}>
        <AppointmentStatus status={item.awaitingResult ? "awaiting" : item.status} label={status} />
      </span>
    </Link>
  );
}
