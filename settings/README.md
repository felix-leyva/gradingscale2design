# Settings, chosen grade and rounding

> Status: **approved** by Felix on 2026-12-30. The state of the work is in the tickets.
> Tickets, in this order: gradingscale2 [#396](https://github.com/felix-leyva/gradingscale2/issues/396) (menu), [#397](https://github.com/felix-leyva/gradingscale2/issues/397) (percentage used when a grade is chosen), [#398](https://github.com/felix-leyva/gradingscale2/issues/398) (rounding). The rules and the acceptance criteria are in the tickets.
> Canvas, with a screen to try the settings: https://claude.ai/artifact/9wypteQyzzB2SLYiMRogwr (private to Felix). If a picture and the canvas differ, the canvas is newer.

The pictures are drawings, not captures of the app.

## Screens

| # | Screen | What it settles |
|---|---|---|
| 00 | [calculator](screens/00-phone-calculator.png) | Phone: a gear beside the "?" of both calculators |
| 01 | [settings](screens/01-phone-settings.png) | The window: two settings, privacy policy, version. Changes apply at once |
| 02 | [Grades List menu](screens/02-phone-grade-list-menu.png) | Phone: "Settings" in the "⋮" menu |
| 03 | [title of a list](screens/03-phone-list-title.png) | Phone: a gear in the title of a list, with accounts on too (#446) |
| 04 | [settings, computer](screens/04-desktop-settings.png) | Wide windows: "Settings" at the bottom of the rail, a dialog |
| 05 | [settings, dark](screens/05-dark-phone-settings.png) | Whole numbers chosen |
| 06 | [account sheet](screens/06-later-phone-account-settings.png) | **Replaced by #446** (see below). Accounts on: the account button replaces the gear, "Settings" is a row |
| 07 | [nobody signed in](screens/07-later-phone-signed-out.png) | **Replaced by #446** (see below). Accounts on: "Settings" in the sign-in window |
| 08 | [account panel](screens/08-later-desktop-account-settings.png) | **Replaced by #446** (see below). The same on a computer |

## With accounts: the gear stays (#446)

[gradingscale2#446](https://github.com/felix-leyva/gradingscale2/issues/446) replaces screens 06, 07 and 08; no new picture was drawn, the renders in its pull request are the reference.

- The gear is the only button in the corner of a window, on every platform, with accounts on or off. There is no account button.
- The settings of the app come first. Below them, above "Privacy policy", the row "Account and sync" says the state in words and leads to the account, or to signing in.
- The gear carries a mark when something about the account waits for the teacher: amber to look at, red needs them. Other states have no mark.
- The account and the sign-in window have no "Settings" row any more.
- Without accounts there is neither row nor mark.

## Texts

| English | Spanish | German |
|---|---|---|
| Settings | Configuración | Einstellungen |
| When I choose a grade | Cuando elijo una nota | Wenn ich eine Note wähle |
| The calculators fill in this percentage. Example: a grade from 81 %, when the next one starts at 92 %. | Las calculadoras ponen este porcentaje. Ejemplo: una nota desde el 81 %, si la siguiente empieza en el 92 %. | Diesen Prozentwert setzen die Rechner ein. Beispiel: eine Note ab 81 %, wenn die nächste bei 92 % beginnt. |
| Lowest percentage | Porcentaje más bajo | Niedrigster Prozentwert |
| Middle | Punto medio | Mitte |
| Highest percentage | Porcentaje más alto | Höchster Prozentwert |
| Rounding | Redondeo | Rundung |
| Whole · 1 decimal · 2 decimals | Enteros · 1 decimal · 2 decimales | Ganzzahlig · 1 Dezimale · 2 Dezimalen |
| 17 of 30 points reads 56.67 %. | 17 de 30 puntos se ve como 56,67 %. | 17 von 30 Punkten: 56,67 %. |
| The grade always comes from the exact value: if the next grade starts at 81 %, 80.6 % never reads as 81 %. | La nota sale siempre del valor exacto: si la siguiente empieza en el 81 %, un 80,6 % nunca se ve como 81 %. | Die Note richtet sich immer nach dem genauen Wert: Beginnt die nächste bei 81 %, steht bei 80,6 % nie 81 %. |
| Account and sync | Cuenta y sincronización | Konto und Synchronisierung |
| Not signed in | Sin iniciar sesión | Nicht angemeldet |
| Update the app | Actualiza la app | App aktualisieren |
| Confirm your email | Confirma tu correo | E-Mail bestätigen |
| Sign-in expired | Sesión caducada | Anmeldung abgelaufen |
| Deletion not finished | Eliminación sin terminar | Löschen nicht abgeschlossen |
| Version 2.1.0 | Versión 2.1.0 | Version 2.1.0 |

"Privacy policy" and "Close" already exist in the app, and so do the words of the row for synced, syncing, offline, paused and "To check".

The example numbers are computed by the same rules as the app, never written into the texts.

## Decided

Felix, 2026-12-30:

1. The screens above are approved, with their English texts.
2. Rounding changes only what is shown. The grade always comes from the exact value.
3. Rubrics keep the middle of a grade, whatever the setting says. A choice of their own, stored with each evaluation, would be a new ticket.

Points 2 and 3 were our recommendations; Felix answered "continue" to the proposal as a whole.

Chosen by us, easy to change: the Spanish and German wording; the defaults are "Lowest percentage" and "2 decimals"; the settings stay on the device and are not synced; grades already saved do not change.

Felix, 2026-12-31 (#446):

1. The gear is the only entry in the corner, on every platform. The settings of the app come first, "Account and sync" below them.

Chosen by the project coordinator, 2026-12-31, easy to change: the gear shows warnings only (amber and red), not synced, syncing, offline or paused; the wording of the row in the three languages.
