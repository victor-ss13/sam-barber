---
# Source of src/styles/_tokens.scss. Keep both in step.
name: "SAM Barber"
description: "Online booking for a fictional neighborhood barbershop in Brazil: warm, plain and direct"
colors:
  bg: "#EEECE9"
  surface: "#E0DDD8"
  text: "#241C17"
  muted: "#5F554D"
  accent: "#4A3225"
  accent-hover: "#33211A"
  on-accent: "#F6F4F1"
  line: "rgba(36, 28, 23, 0.16)"
  line-strong: "#7C7168"
  focus: "#241C17"
  error: "#96400B"
  success: "#45592B"
  pole-red: "#C4202B"
  pole-white: "#FFFFFF"
  pole-blue: "#1F4C9A"
typography:
  wordmark:
    fontFamily: "Barlow Condensed"
    fontSize: "clamp(min(5.25rem, 21.5vw), 16vw, 15rem)"
    fontWeight: "600"
    lineHeight: "0.9"
  h1:
    fontFamily: "Barlow Condensed"
    fontSize: "clamp(min(3.25rem, 13vw), 5.4vw, 4.75rem)"
    fontWeight: "600"
    lineHeight: "1"
  h2:
    fontFamily: "Barlow Condensed"
    fontSize: "clamp(min(2.25rem, 11vw), 3.4vw, 3rem)"
    fontWeight: "600"
    lineHeight: "1.1"
  h3:
    fontFamily: "Barlow Condensed"
    fontSize: "clamp(min(1.5rem, 9vw), 2vw, 1.75rem)"
    fontWeight: "600"
    lineHeight: "1.2"
  price:
    fontFamily: "Barlow Condensed"
    fontSize: "clamp(min(1.625rem, 9vw), 2.5vw, 2.25rem)"
    fontWeight: "600"
    lineHeight: "1.1"
  body:
    fontFamily: "Barlow"
    fontSize: "1.125rem"
    fontWeight: "400"
    lineHeight: "1.5"
  label:
    fontFamily: "Barlow"
    fontSize: "1rem"
    fontWeight: "400"
    lineHeight: "1.4"
spacing:
  "4": "4px"
  "8": "8px"
  "12": "12px"
  "16": "16px"
  "24": "24px"
  "32": "32px"
  "48": "48px"
  "64": "64px"
  "96": "96px"
  "128": "128px"
rounded:
  sm: "3px"
  md: "3px"
---

# SAM Barber: DESIGN.md

## Overview

Status: source of truth for the visual direction, approved on 2026-12-17. The mockups in `design/` (`home-v2`, `agendar-v2`, `cliente-v2` and `interna-v2`) are references; where they differ, this file wins.

**Creative North Star: "The price list on the wall"**

A neighborhood barbershop that tells you what it does and what it costs before you sit down. Type and thin lines carry the page; there are no photos, cards or shadows. The barber pole is the one thing with color, and the one thing that moves.

**Key characteristics:**

- Warm gray and dark brown everywhere, so the pole stands out.
- Tall condensed headings and prices, plain body text.
- Rows divided by lines, like a printed price list.

### Principles (testable)

1. The price list is visible next to the title on desktop and right below the button on a phone.
2. With the barber pole hidden, no red, blue or pure white is left on the page.
3. Every screen has one filled button.
4. Booking can be started from any point of the home page.

## Colors

| Token        | Value                    | Use                                                        |
| ------------ | ------------------------ | ---------------------------------------------------------- |
| bg           | #EEECE9                  | Page background                                            |
| surface      | #E0DDD8                  | Demo band, closing section, selected rows                  |
| text         | #241C17                  | Primary text, pole caps, heavy rules                       |
| muted        | #5F554D                  | Secondary text on bg and surface                           |
| accent       | #4A3225                  | Filled buttons and the selected time. Never decoration     |
| accent-hover | #33211A                  | Hover of filled buttons                                    |
| on-accent    | #F6F4F1                  | Text on accent                                             |
| line         | rgba(36, 28, 23, 0.16)   | Decorative dividers only                                   |
| line-strong  | #7C7168                  | Borders of controls                                        |
| focus        | #241C17                  | Focus outline                                              |
| error        | #96400B                  | Errors and deletion links only. Never a status             |
| success      | #45592B                  | Success text and icon                                      |
| pole-red     | #C4202B                  | Barber pole only                                           |
| pole-white   | #FFFFFF                  | Barber pole only                                           |
| pole-blue    | #1F4C9A                  | Barber pole only                                           |

Tokens beyond the standard list: `on-accent`, `error` and `success`, because the site has forms; `pole-*`, because components may not write color values.

## Contrast (WCAG 2.x)

| Foreground  | Background   | Ratio | Allowed for    |
| ----------- | ------------ | ----- | -------------- |
| text        | bg           | 14.21 | Text           |
| text        | surface      | 12.37 | Text           |
| muted       | bg           | 6.16  | Text           |
| muted       | surface      | 5.36  | Text           |
| on-accent   | accent       | 10.78 | Text           |
| on-accent   | accent-hover | 13.93 | Text           |
| accent      | bg           | 10.04 | Text, fill     |
| error       | bg           | 5.87  | Text           |
| error       | surface      | 5.11  | Text           |
| success     | bg           | 6.56  | Text           |
| success     | surface      | 5.71  | Text           |
| line-strong | bg           | 4.03  | Control border |
| line-strong | surface      | 3.51  | Control border |

**Forbidden pairs:**

| Foreground  | Background | Ratio | Why                                |
| ----------- | ---------- | ----- | ---------------------------------- |
| text        | accent     | 1.42  | Unreadable                         |
| muted       | accent     | 1.63  | Unreadable                         |
| line-strong | accent     | 2.49  | Border disappears                  |
| line-strong | bg         | 4.03  | Forbidden as text: below 4.5       |

## Typography

Barlow Condensed SemiBold for headings, names and prices: narrow letters stay large on a phone. Barlow for everything else, with 500 for service names, menu links, times, field labels and group titles, and 600 for buttons. Both come from Google Fonts through `next/font`.

| Role     | Size / line height          | Used for                                   |
| -------- | --------------------------- | ------------------------------------------ |
| wordmark | 69 to 240px / 0.9           | Name in the closing section only           |
| h1       | 42 to 76px / 1              | One per page                               |
| h2       | 35 to 48px / 1.1            | Section titles                             |
| h3       | 24 to 28px / 1.2            | Barbers, steps, booking summary            |
| price    | 26 to 36px / 1.1            | Prices and day numbers                     |
| brand    | 28px / 1                    | Name in the header, Barlow Condensed       |
| body     | 18px / 1.5                  | Text, buttons, fields                      |
| label    | 16px / 1.4                  | Durations, notices, hints. Nothing smaller |

Sizes are capped by `vw`, so a 320px phone gets smaller headings. Measured in Chromium with these fonts: no sideways scroll for h1, h2 and wordmark at 320px with a 32px browser font.

The home title has two sentences, each in its own block: "Escolha o horário." and "O resto é na cadeira."

## Layout

- Container: 1200px. Gutter: 24px.
- Section padding: 48px on phones, 96px from the large breakpoint.
- Home hero on desktop: text column up to 32.5rem, 64px gap, price list in the rest.
- Other home sections on desktop: title on the left, content aligned with the price list.
- Booking page: one column, up to 640px, on every screen. Its header uses the same 1200px container as the home page.
- Customer area: one column, up to 640px, like the booking page.
- Internal area: same tokens, denser rows. Page titles use the h2 size. The agenda uses the full container.
- Agenda time scale: 192px per hour, so 15 minutes are 48px. Heights are always proportional: two appointments in a row never overlap. It opens scrolled to the current time.
- Margin, padding and gap come from the spacing scale only.

## Elevation and depth

No shadows or gradients. Depth comes from `surface`, lines and spacing. Dialogs sit on a backdrop of `text` at 60%.

## Shapes

3px on buttons, fields, options and times. Selection markers are 24px circles. Lines and sections are square. The caps of the large pole use 3px on the outer corners.

## Components

- **Button, filled:** accent, on-accent text, at least 52px high. Full width on phones.
- **Button, outlined:** line-strong border, text color, same height. For secondary actions.
- **Price row:** name, duration, price and arrow, at least 64px high. The whole row is a link that opens booking with the service chosen. Hover and focus: surface background.
- **Option (service, barber):** native radio shown as a row, at least 64px high, with a round marker. Selected: surface background, 2px border in text color and a check in the marker.
- **Day option:** native radio with the weekday above the number, at least 48px wide and 96px high. Selected: same as above, with a check below the number. "Semana anterior" and "Próxima semana" sit next to the month.
- **Time option:** native radio shown as a box, at least 48px high. Selected: accent fill, on-accent text and a check. Only free times are listed, in groups: morning, afternoon, evening. Two digits for the hour.
- **Continue button:** always enabled. Pressed without a choice, it shows an error above the options and moves focus to it. On phones, it stays fixed at the bottom of the time step.
- **Booking progress:** "Passo 3 de 4" in text, plus four bars, 4px high: text color for done and current, line-strong for the rest.
- **Field:** label above, line-strong border, 18px text. The error goes below, with an icon, and the field points to it.
- **Error message (whole step):** error color, icon, and a 4px vertical line on the left. Announced to screen readers.
- **Simulated message:** surface block, always labeled as simulated. The booking message shows the link and a "Copiar link" button; the code message shows only the code.
- **Link:** underlined, in text color, except in menus and buttons.
- **Tabs (internal menu, "Meus horários" filter):** plain text; the current one is in weight 600 with a 3px line below. They wrap instead of shrinking.
- **Status:** icon and word. "Concluído" in success; "Agendado", "Falta" and "Cancelado" in muted text.
- **"Aguardando resultado":** a reminder, not a status. Text color, icon, surface background and a 4px line on the left, in text color.
- **Appointment block (agenda):** line-strong border, time, service, customer and status. A 15-minute block fits in one line.
- **Agenda on phones:** a list in time order. The admin chooses the barber above it.
- **Current time:** a 2px line in text color with the label "Agora" and the time.
- **Dialog:** bg background, h3 title, one filled and one outlined button.
- **Internal header:** shows who is viewing. On phones, that text has its own line below the name.
- **Fixed booking button (phones, home only):** appears when the hero button leaves the screen and hides when the closing button enters. The page keeps room for it, so it never covers the footer.
- **Demo band:** first element of every page. Always visible on load.

### Barber pole

- Flat drawing: caps in text color, diagonal stripes in red, white and blue. Inline SVG, hidden from screen readers.
- One component, with the same proportions on every screen.
- Header: 44px high, with fewer and wider stripes than the large one.
- Closing section: 260px high on phones, 360px on desktop.
- Confirm button: 24px high, next to "Confirmando horário".

## Imagery

No photos. Barbers are shown by their initial. Icons are simple outlines in text color, used for status, errors, navigation and phone numbers, never as decoration. Origin and license in `CREDITS.md`.

## Motion

| What                       | Effect                          | Duration             | Curve    |
| -------------------------- | ------------------------------- | -------------------- | -------- |
| Pole in the header, load   | Stripes move up, like a turn    | 3s, then stops       | linear, ease-out at the end |
| Pole in the header, hover on a booking button | Same effect  | While hovered, 4s at most | linear |
| Pole in the closing section | Same effect, once, when it enters the screen | 4s, then stops | linear, ease-out at the end |
| Pole in the confirm button | Same effect                     | Until the answer     | linear   |
| Buttons and rows, hover    | Background color                | 200ms                | ease-out |

**Never animated:** the demo band, the title, the price list and error messages.

**Reduced motion:** the pole stays still everywhere. "Confirmando horário" already tells what is happening.

**Library:** none. CSS `transform` on the stripes.

## Named rules

**The One Color Rule.** Red, pure white and blue exist only inside the barber pole. Errors, links and statuses use other tokens.

**The Five Second Rule.** The pole never turns on its own for 5 seconds or more, so no pause button is needed (WCAG 2.2.2). The exception is the confirm button, which shows real waiting.

**The Word First Rule.** No state depends on color alone: there is always a word.

## Do's and don'ts

### Do

- **Do** let a service row start the booking.
- **Do** keep one filled button per screen. On the home page, repeats of "Agendar horário" count as the same one.
- **Do** say what happened and what to do next in every error.

### Don't

- **Don't** spread stripes over the page: no striped borders, backgrounds or progress bars.
- **Don't** use mustaches, crossed razors, wood or leather textures, or gold.
- **Don't** add reviews, badges, years in business or photos: the shop is fictional.
