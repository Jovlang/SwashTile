# SwashTile

SwashTile er en GJS-utvidelse for GNOME Shell 46. Tiling slås på per arbeidsområde. Mastervinduet starter med 60 % av arbeidsbredden til venstre, og resten av vinduene stables til høyre. Med monocle fyller hvert flislagte vindu arbeidsområdet på skjermen sin.

| Hurtigtast | Handling |
| --- | --- |
| Super+T | Slå tiling av eller på for aktivt arbeidsområde |
| Super+J eller Super+N | Fokuser neste flislagte vindu |
| Super+K | Fokuser forrige flislagte vindu |
| Super+H / Super+L | Reduser eller øk masterbredden med fem prosentpoeng |
| Super+Enter | Gjør fokusert flislagt vindu til master |
| Super+M | Bytt mellom master–stack og monocle |
| Super+G | Slå 2 px mellomrom mellom flislagte vinduer av eller på for aktivt arbeidsområde |
| Super+Shift+Space | Slå flytende modus av eller på for fokusert vindu |

Dra et vindu til en annen flis for å bytte plass med vinduet der. Layouten oppdateres når vinduer åpnes, lukkes, minimeres eller flyttes mellom arbeidsområder og skjermer. Vinduer som vises på alle arbeidsområder, dialoger og fullskjermvinduer håndteres av GNOME. Når tiling slås av, får flislagte vinduer tilbake geometrien de hadde før tiling. Et vindu som fremdeles er i fullskjerm, får den tilbake når det går ut av fullskjerm.

Flislagte vinduer åpnes og lukkes uten animasjon. Flytende vinduer og dialoger følger GNOMEs vanlige animasjonsinnstillinger.

I master–stack er 2 px mellomrom mellom flislagte vinduer slått på som standard. Et enkelt vindu fyller hele arbeidsområdet på skjermen sin.

På arbeidsområder med tiling får det fokuserte vinduet en 2 px ramme i GNOME-temaets aksentfarge. Rammen tegnes innenfor vinduskanten.

Med Ubuntu sin Mutter-versjon får flislagte Wayland-vinduer beskjed om hvilke kanter som er flislagt. GNOME Terminal bruker dette til å fylle flisen uten å runde vindusmålene til hele tegnceller.

På et aktivt arbeidsområde med tiling brukes Super+L til masterbredden. Skjermlås er tilgjengelig fra GNOMEs systemmeny. SwashTile gjenoppretter de berørte GNOME-hurtigtastene når du går til et arbeidsområde uten tiling eller deaktiverer utvidelsen.

## Installer

Kjør fra prosjektmappen.

```sh
gnome-extensions pack --force --extra-source=layout.js --extra-source=workspace.js --extra-source=focusBorder.js
gnome-extensions install --force swashtile@local.shell-extension.zip
```

Logg ut og inn igjen så GNOME Shell oppdager utvidelsen, og kjør deretter `gnome-extensions enable swashtile@local`.

## Test

```sh
gjs -m tests/layout.test.js
glib-compile-schemas --strict --dry-run schemas
```
