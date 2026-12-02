# Radio Transcription Card

A Home Assistant dashboard card for
[RTL-FM Transcriber](https://github.com/sneak-it/ha-rtl-fm-transcriber): the last
24 hours of radio transcriptions, newest first, with each recording playable in
place. Recordings play through links Home Assistant signs when you press play,
so they stay behind its login.

![The card in light and dark themes, with one recording playing](https://raw.githubusercontent.com/sneak-it/ha-radio-transcription-card/main/images/preview.png)

## Install

[![Open this repository in the Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=sneak-it&repository=ha-radio-transcription-card&category=plugin)

Or go to **Settings → Marketplace**, choose **Add from link**, and enter
`https://github.com/sneak-it/ha-radio-transcription-card`. Before Home Assistant
2026.11, add it to HACS as a custom repository of type Dashboard. The resource
is registered for you; reload the browser afterwards.

## Use

It reads the `sensor.radio_transcription_history` template sensor from the app's
[configuration.yaml](https://github.com/sneak-it/ha-rtl-fm-transcriber/blob/main/home-assistant/configuration.yaml).
Playback needs `audio_recording: true` in the app.

```yaml
type: custom:radio-transcriptions-card
entity: sensor.radio_transcription_history # optional; this is the default
```

## Support

Report bugs in [GitHub issues](https://github.com/sneak-it/ha-radio-transcription-card/issues).

## License

[AGPL-3.0](LICENSE)
