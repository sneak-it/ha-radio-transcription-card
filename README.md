# Radio Transcription Card

A Home Assistant dashboard card for
[RTL-FM Transcriber](https://github.com/sneak-it/ha-rtl-fm-transcriber): recent
radio transcriptions, newest first, with each recording playable in place.
Recordings play through links Home Assistant signs when you press play, so they
stay behind its login. Times, dates and numbers follow the language and formats
in each person's Home Assistant profile. The card's messages use Home Assistant's
own translations where it has them; "Show frequency" and "Couldn't load this
recording" are English.

![The card in light and dark themes, with one recording playing](https://raw.githubusercontent.com/sneak-it/ha-radio-transcription-card/main/images/preview.png)

## Install

[![Open this repository in the Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=sneak-it&repository=ha-radio-transcription-card&category=plugin)

Or go to **Settings → Marketplace**, choose **Add from link**, and enter
`https://github.com/sneak-it/ha-radio-transcription-card`. Before Home Assistant
2026.11, add it to HACS as a custom repository of type Dashboard. The resource
is registered for you; reload the browser afterwards.

## Use

Add the card from the dashboard's card picker and set it up in the visual
editor, or in YAML.

It shows the history of the app's **Radio Transcription** sensor, which the app
creates through MQTT discovery on its "RTL-FM Scanner" device. Keep that sensor
in the recorder; it is by default. The recorder decides how far back history
goes: 10 days, unless you change its `purge_keep_days`. The card also needs the
history integration, which `default_config` includes.

Playback needs `audio_recording: true` in the app. Transmissions older than the
app's `audio_retention_days` still show their text, but can't be played.

| Option              | Default    | Meaning                               |
| ------------------- | ---------- | ------------------------------------- |
| `entity`            | required   | The app's Radio Transcription sensor. |
| `title`             | none       | Card title.                           |
| `hours_to_show`     | `24`       | How many hours back to show.          |
| `max_transmissions` | no maximum | The most transmissions to list.       |
| `show_frequency`    | `true`     | Show the frequency badge.             |

```yaml
type: custom:radio-transcriptions-card
entity: sensor.rtl_fm_scanner_155_1075mhz_radio_transcription
title: Radio transcriptions
hours_to_show: 24
max_transmissions: 50
show_frequency: true
```

## Development

The checks in `test/test.js` run in headless Chrome: `npm test`. Set `CHROME`
to a Chrome or chrome-headless-shell binary if `google-chrome` isn't on your
PATH.

After `npm install`, `npm run lint` runs ESLint and checks formatting, and
`npm run format` applies Prettier.

## Support

Report bugs in [GitHub issues](https://github.com/sneak-it/ha-radio-transcription-card/issues).

## License

[AGPL-3.0](LICENSE)
